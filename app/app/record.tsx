import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
  Alert,
  ActivityIndicator,
  BackHandler,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useAudioRecorder,
  useAudioRecorderState,
  useAudioPlayer,
  useAudioPlayerStatus,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { Colors, FontSize, Spacing, TAGS } from '../src/constants/theme';
import {
  MAX_RECORDING_SECONDS,
  MIN_RECORDING_SECONDS,
  S3_RIFFS_PREFIX,
} from '../src/constants/config';
import { RECORDING_OPTIONS, enterRecordingMode, enterPlaybackMode } from '../src/services/audio';
import { Riff } from '../src/services/metadata';
import { queueRiff, syncPendingUploads, getPendingUploads } from '../src/services/offlineQueue';
import { getTodayIST } from '../src/utils/streaks';
import { deleteFileQuietly } from '../src/utils/files';
import ProgressRing from '../src/components/ProgressRing';

function generateId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

type Phase = 'ready' | 'recording' | 'review' | 'saving';

const MAX_MS = MAX_RECORDING_SECONDS * 1000;
const MIN_MS = MIN_RECORDING_SECONDS * 1000;
const WAVE_BARS = 30;

export default function RecordScreen() {
  const router = useRouter();
  // The hook releases the native recorder on unmount, which also turns the mic off
  // if the screen is closed mid-recording.
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, 100);

  const [phase, setPhase] = useState<Phase>('ready');
  const [levels, setLevels] = useState<number[]>([]);
  const [recordedUri, setRecordedUri] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState('');
  const [note, setNote] = useState('');

  const player = useAudioPlayer(recordedUri ? { uri: recordedUri } : null);
  const playerStatus = useAudioPlayerStatus(player);

  const busyRef = useRef(false); // a start or stop is in progress
  const fileUriRef = useRef<string | null>(null); // temp file being recorded or reviewed
  const lastDurationRef = useRef(0);

  // The temp recording is always removed on exit. Saved riffs were already copied into the upload queue.
  useEffect(() => () => deleteFileQuietly(fileUriRef.current), []);

  const handleStart = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        Alert.alert('Permission needed', 'Microphone access is required to record riffs.');
        return;
      }
      await enterRecordingMode();
      await recorder.prepareToRecordAsync();
      recorder.record();
      fileUriRef.current = recorder.uri || null;
      lastDurationRef.current = 0;
      setLevels([]);
      setPhase('recording');
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } catch (err) {
      console.warn('[record] start failed', err);
      Alert.alert('Could not start recording', 'The microphone is not available right now. Please try again.');
    } finally {
      busyRef.current = false;
    }
  };

  const handleStop = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    // Read the duration first: the native recorder resets it to 0 when stopped.
    const measured = Math.min(
      Math.max(recorder.getStatus().durationMillis, lastDurationRef.current),
      MAX_MS
    );
    const uri = fileUriRef.current;
    try {
      await recorder.stop();
    } catch (err) {
      // Android throws if stopped before any audio was captured.
      console.warn('[record] stop failed', err);
    }
    busyRef.current = false;
    enterPlaybackMode().catch(() => undefined);

    if (!uri || measured < MIN_MS) {
      deleteFileQuietly(uri);
      fileUriRef.current = null;
      setPhase('ready');
      Alert.alert(
        'Too short',
        `Recording must be at least ${MIN_RECORDING_SECONDS} seconds. You recorded ${Math.round(measured / 1000)}s. Try again!`
      );
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setDurationMs(measured);
    setRecordedUri(uri);
    setPhase('review');
  }, [recorder]);

  // Collect levels for the waveform while recording
  useEffect(() => {
    if (phase !== 'recording' || !recorderState.isRecording) return;
    lastDurationRef.current = recorderState.durationMillis;
    const level = recorderState.metering;
    if (level !== undefined) {
      setLevels((prev) => [...prev, level].slice(-WAVE_BARS));
    }
  }, [recorderState, phase]);

  // Hard stop at 30 seconds
  useEffect(() => {
    if (phase === 'recording' && recorderState.durationMillis >= MAX_MS) {
      handleStop();
    }
  }, [phase, recorderState.durationMillis, handleStop]);

  const handleClose = useCallback(async () => {
    if (phase === 'saving') return;
    if (phase === 'recording') {
      try {
        await recorder.stop();
      } catch {
        // Nothing usable was recorded; the file is deleted on unmount anyway.
      }
    }
    if (playerStatus.playing) player.pause();
    router.back();
  }, [phase, recorder, player, playerStatus.playing, router]);

  // Android back button: stop cleanly, and never leave mid-save
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleClose();
      return true;
    });
    return () => sub.remove();
  }, [handleClose]);

  const handlePlayback = async () => {
    if (!recordedUri) return;
    if (playerStatus.playing) {
      player.pause();
      await player.seekTo(0);
      return;
    }
    await player.seekTo(0);
    player.play();
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addCustomTag = () => {
    const trimmed = customTag.trim().toLowerCase();
    if (trimmed && !selectedTags.includes(trimmed)) {
      setSelectedTags((prev) => [...prev, trimmed]);
    }
    setCustomTag('');
  };

  const handleSave = async () => {
    if (!recordedUri || phase !== 'review') return;
    if (playerStatus.playing) player.pause();
    setPhase('saving');

    // Include a custom tag that was typed but not yet submitted
    const typed = customTag.trim().toLowerCase();
    const tags = typed && !selectedTags.includes(typed) ? [...selectedTags, typed] : selectedTags;

    const now = new Date();
    const timestamp = Math.floor(now.getTime() / 1000);
    const filename = `${getTodayIST()}_${timestamp}.m4a`;
    const riff: Riff = {
      id: generateId(),
      filename,
      s3Key: `${S3_RIFFS_PREFIX}${filename}`,
      recordedAt: now.toISOString(),
      durationSeconds: Math.round(durationMs / 1000),
      tags,
      note: note.trim(),
    };

    // Keep a durable copy first, so the riff survives no matter what the network does.
    try {
      await queueRiff(recordedUri, riff);
    } catch (err) {
      console.warn('[save] could not queue riff', err);
      setPhase('review');
      Alert.alert('Could not save', 'This riff could not be saved on your phone. Please try again.');
      return;
    }

    await syncPendingUploads().catch(() => undefined);
    const stillQueued = (await getPendingUploads()).some((p) => p.riff.id === riff.id);

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (stillQueued) {
      Alert.alert(
        'Saved on your phone',
        "Couldn't upload right now. Your riff will upload automatically when you're back online.",
        [{ text: 'OK', onPress: () => router.back() }],
        { cancelable: false }
      );
    } else {
      router.back();
    }
  };

  const remainingSecs = Math.max(0, Math.ceil((MAX_MS - recorderState.durationMillis) / 1000));
  const progress = phase === 'recording' ? recorderState.durationMillis / MAX_MS : 0;
  const customSelected = selectedTags.filter((t) => !(TAGS as readonly string[]).includes(t));

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={handleClose}
          style={[styles.closeButton, phase === 'saving' && styles.hidden]}
          disabled={phase === 'saving'}
        >
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
        <Text style={styles.headerTitle}>
          {phase === 'ready'
            ? 'Ready to Record'
            : phase === 'recording'
              ? 'Recording...'
              : phase === 'review'
                ? 'Review Riff'
                : 'Saving...'}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Recording Phase */}
      {(phase === 'ready' || phase === 'recording') && (
        <View style={styles.recordingArea}>
          {/* Countdown ring */}
          <View style={styles.timerContainer}>
            <ProgressRing
              size={190}
              strokeWidth={8}
              progress={progress}
              color={Colors.recording}
              trackColor={Colors.surfaceLight}
            >
              <Text style={styles.timerText}>
                {phase === 'recording' ? remainingSecs : MAX_RECORDING_SECONDS}
              </Text>
              <Text style={styles.timerUnit}>sec</Text>
            </ProgressRing>
          </View>

          {/* Waveform */}
          <View style={styles.waveform}>
            {phase === 'recording' &&
              levels.map((level, i) => {
                // Metering is in dB: about -60 (quiet) to 0 (loudest)
                const normalized = Math.min(1, Math.max(0, (level + 60) / 60));
                const height = Math.max(4, normalized * 60);
                return (
                  <View
                    key={i}
                    style={[styles.waveBar, { height, backgroundColor: Colors.accent }]}
                  />
                );
              })}
          </View>

          {/* Record/Stop Button */}
          <Pressable
            style={({ pressed }) => [
              styles.actionButton,
              phase === 'recording' ? styles.stopButton : styles.startButton,
              pressed && { opacity: 0.8, transform: [{ scale: 0.95 }] },
            ]}
            onPress={phase === 'recording' ? handleStop : handleStart}
          >
            <Text style={styles.actionButtonText}>
              {phase === 'recording' ? '⬛ STOP' : '⏺ RECORD'}
            </Text>
          </Pressable>
        </View>
      )}

      {/* Review Phase */}
      {phase === 'review' && (
        <ScrollView
          style={styles.reviewArea}
          contentContainerStyle={styles.reviewContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Playback */}
          <View style={styles.playbackRow}>
            <Pressable style={styles.playButton} onPress={handlePlayback}>
              <Text style={styles.playButtonText}>
                {playerStatus.playing ? '⏹' : '▶️'} {Math.round(durationMs / 1000)}s
              </Text>
            </Pressable>
          </View>

          {/* Tags */}
          <Text style={styles.sectionLabel}>Tags</Text>
          <View style={styles.tagGrid}>
            {[...TAGS, ...customSelected].map((tag) => (
              <Pressable
                key={tag}
                style={[
                  styles.tagChip,
                  selectedTags.includes(tag) && styles.tagChipSelected,
                ]}
                onPress={() => toggleTag(tag)}
              >
                <Text
                  style={[
                    styles.tagChipText,
                    selectedTags.includes(tag) && styles.tagChipTextSelected,
                  ]}
                >
                  {tag}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Custom Tag */}
          <View style={styles.customTagRow}>
            <TextInput
              style={styles.customTagInput}
              placeholder="Custom tag..."
              placeholderTextColor={Colors.textMuted}
              value={customTag}
              onChangeText={setCustomTag}
              onSubmitEditing={addCustomTag}
              returnKeyType="done"
              maxLength={40}
            />
          </View>

          {/* Note */}
          <Text style={styles.sectionLabel}>Note (optional)</Text>
          <TextInput
            style={styles.noteInput}
            placeholder="e.g., Working on Em to C transition"
            placeholderTextColor={Colors.textMuted}
            value={note}
            onChangeText={setNote}
            maxLength={200}
          />

          {/* Action Buttons */}
          <View style={styles.reviewActions}>
            <Pressable
              style={[styles.reviewButton, styles.saveButton]}
              onPress={handleSave}
            >
              <Text style={styles.saveButtonText}>Save Riff</Text>
            </Pressable>
            <Pressable
              style={[styles.reviewButton, styles.discardButton]}
              onPress={handleClose}
            >
              <Text style={styles.discardButtonText}>Discard</Text>
            </Pressable>
          </View>
        </ScrollView>
      )}

      {/* Saving Phase */}
      {phase === 'saving' && (
        <View style={styles.savingArea}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={styles.savingText}>Uploading riff...</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hidden: {
    opacity: 0,
  },
  closeText: {
    fontSize: FontSize.lg,
    color: Colors.text,
  },
  headerTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  recordingArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  timerContainer: {
    marginBottom: Spacing.xl,
  },
  timerText: {
    fontSize: FontSize.giant,
    fontWeight: '800',
    color: Colors.text,
  },
  timerUnit: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    marginTop: -4,
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 70,
    gap: 3,
    marginBottom: Spacing.xl,
  },
  waveBar: {
    width: 6,
    borderRadius: 3,
    minHeight: 4,
  },
  actionButton: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderRadius: 30,
    minWidth: 180,
    alignItems: 'center',
  },
  startButton: {
    backgroundColor: Colors.accent,
  },
  stopButton: {
    backgroundColor: Colors.recording,
  },
  actionButtonText: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    color: Colors.white,
    letterSpacing: 1,
  },
  reviewArea: {
    flex: 1,
  },
  reviewContent: {
    padding: Spacing.lg,
  },
  playbackRow: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  playButton: {
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.accent,
  },
  playButtonText: {
    fontSize: FontSize.lg,
    color: Colors.accent,
    fontWeight: '600',
  },
  sectionLabel: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: Spacing.sm,
    marginTop: Spacing.md,
  },
  tagGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  tagChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: 20,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  tagChipSelected: {
    backgroundColor: Colors.accentDim,
    borderColor: Colors.accent,
  },
  tagChipText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
  },
  tagChipTextSelected: {
    color: Colors.white,
    fontWeight: '600',
  },
  customTagRow: {
    marginTop: Spacing.sm,
  },
  customTagInput: {
    backgroundColor: Colors.surface,
    color: Colors.text,
    fontSize: FontSize.md,
    padding: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  noteInput: {
    backgroundColor: Colors.surface,
    color: Colors.text,
    fontSize: FontSize.md,
    padding: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  reviewActions: {
    marginTop: Spacing.xl,
    gap: Spacing.md,
  },
  reviewButton: {
    paddingVertical: Spacing.md,
    borderRadius: 16,
    alignItems: 'center',
  },
  saveButton: {
    backgroundColor: Colors.accent,
  },
  saveButtonText: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.white,
  },
  discardButton: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  discardButtonText: {
    fontSize: FontSize.lg,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  savingArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.md,
  },
  savingText: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
  },
});
