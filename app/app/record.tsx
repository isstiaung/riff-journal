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
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
function generateId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
import { format } from 'date-fns';
import { Audio } from 'expo-av';
import { Colors, FontSize, Spacing, TAGS } from '../src/constants/theme';
import {
  MAX_RECORDING_SECONDS,
  MIN_RECORDING_SECONDS,
  S3_RIFFS_PREFIX,
} from '../src/constants/config';
import {
  requestPermissions,
  startRecording,
  stopRecording,
  setMeteringCallback,
} from '../src/services/audio';
import {
  fetchMetadata,
  saveMetadata,
  addRiffToMetadata,
  Riff,
} from '../src/services/metadata';
import { uploadRiff } from '../src/services/api';
import { updateStreaks, getTodayIST } from '../src/utils/streaks';
import {
  saveRiffLocally,
  getLocalMetadataCopy,
} from '../src/services/offlineQueue';

type Phase = 'ready' | 'recording' | 'review' | 'saving';

export default function RecordScreen() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('ready');
  const [elapsed, setElapsed] = useState(0);
  const [meteringLevels, setMeteringLevels] = useState<number[]>([]);
  const [recordedUri, setRecordedUri] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState('');
  const [note, setNote] = useState('');
  const [playbackSound, setPlaybackSound] = useState<Audio.Sound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);

  // Setup metering callback
  useEffect(() => {
    setMeteringCallback((metering: number) => {
      setMeteringLevels((prev) => {
        const next = [...prev, metering];
        if (next.length > 60) return next.slice(-60);
        return next;
      });
    });
    return () => setMeteringCallback(null);
  }, []);

  // Auto-stop at max duration
  useEffect(() => {
    if (phase === 'recording' && elapsed >= MAX_RECORDING_SECONDS) {
      handleStop();
    }
  }, [elapsed, phase]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (playbackSound) {
        playbackSound.unloadAsync();
      }
    };
  }, [playbackSound]);

  const handleStart = async () => {
    const granted = await requestPermissions();
    if (!granted) {
      Alert.alert('Permission needed', 'Microphone access is required to record riffs.');
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setMeteringLevels([]);
    setElapsed(0);
    startTimeRef.current = Date.now();

    await startRecording();
    setPhase('recording');

    timerRef.current = setInterval(() => {
      const secs = Math.floor((Date.now() - startTimeRef.current) / 1000);
      setElapsed(secs);
    }, 200);
  };

  const handleStop = async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    const result = await stopRecording();
    if (!result) {
      Alert.alert('Error', 'Recording failed. Please try again.');
      setPhase('ready');
      return;
    }

    const durationSecs = result.durationMs / 1000;
    if (durationSecs < MIN_RECORDING_SECONDS) {
      Alert.alert(
        'Too short',
        `Recording must be at least ${MIN_RECORDING_SECONDS} seconds. You recorded ${Math.round(durationSecs)}s. Try again!`
      );
      setPhase('ready');
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setRecordedUri(result.uri);
    setDurationMs(result.durationMs);
    setPhase('review');
  };

  const handlePlayback = async () => {
    if (!recordedUri) return;

    if (isPlaying && playbackSound) {
      await playbackSound.stopAsync();
      await playbackSound.unloadAsync();
      setPlaybackSound(null);
      setIsPlaying(false);
      return;
    }

    const { sound } = await Audio.Sound.createAsync({ uri: recordedUri });
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.isLoaded && status.didJustFinish) {
        sound.unloadAsync();
        setPlaybackSound(null);
        setIsPlaying(false);
      }
    });
    setPlaybackSound(sound);
    setIsPlaying(true);
    await sound.playAsync();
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
    if (!recordedUri) return;
    setPhase('saving');

    const now = new Date();
    const today = getTodayIST();
    const timestamp = Math.floor(now.getTime() / 1000);
    const filename = `${today}_${timestamp}.m4a`;
    const s3Key = `${S3_RIFFS_PREFIX}${filename}`;

    const riff: Riff = {
      id: generateId(),
      filename,
      s3Key,
      recordedAt: now.toISOString(),
      durationSeconds: Math.round(durationMs / 1000),
      tags: selectedTags,
      note: note.trim(),
    };

    try {
      // Upload through the API
      console.log('[Save] Uploading riff:', filename);
      await uploadRiff(recordedUri, filename);
      console.log('[Save] Upload success, updating metadata');

      // Update metadata
      let metadata = await fetchMetadata();
      metadata = addRiffToMetadata(metadata, riff);
      metadata.streaks = updateStreaks(metadata.streaks);
      await saveMetadata(metadata);
      console.log('[Save] Metadata updated');
    } catch (err: any) {
      console.error('[Save] Upload failed, saving locally:', err.message);
      // Offline — save locally for later sync
      await saveRiffLocally(recordedUri, s3Key, riff);
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  const handleDiscard = () => {
    if (playbackSound) {
      playbackSound.unloadAsync();
    }
    router.back();
  };

  const remaining = MAX_RECORDING_SECONDS - elapsed;
  const progress = elapsed / MAX_RECORDING_SECONDS;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={handleDiscard} style={styles.closeButton}>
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
          {/* Timer Circle */}
          <View style={styles.timerContainer}>
            <View
              style={[
                styles.timerCircle,
                phase === 'recording' && styles.timerCircleActive,
              ]}
            >
              <Text style={styles.timerText}>
                {phase === 'recording' ? remaining : MAX_RECORDING_SECONDS}
              </Text>
              <Text style={styles.timerUnit}>sec</Text>
            </View>
          </View>

          {/* Waveform */}
          {phase === 'recording' && (
            <View style={styles.waveform}>
              {meteringLevels.slice(-30).map((level, i) => {
                const normalized = Math.max(0, (level + 60) / 60);
                const height = Math.max(4, normalized * 60);
                return (
                  <View
                    key={i}
                    style={[
                      styles.waveBar,
                      { height, backgroundColor: Colors.accent },
                    ]}
                  />
                );
              })}
            </View>
          )}

          {/* Record/Stop Button */}
          <Pressable
            style={({ pressed }) => [
              styles.actionButton,
              phase === 'recording'
                ? styles.stopButton
                : styles.startButton,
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
                {isPlaying ? '⏹' : '▶️'} {Math.round(durationMs / 1000)}s
              </Text>
            </Pressable>
          </View>

          {/* Tags */}
          <Text style={styles.sectionLabel}>Tags</Text>
          <View style={styles.tagGrid}>
            {TAGS.map((tag) => (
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
              onPress={handleDiscard}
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
  timerCircle: {
    width: 180,
    height: 180,
    borderRadius: 90,
    borderWidth: 4,
    borderColor: Colors.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  timerCircleActive: {
    borderColor: Colors.recording,
    borderWidth: 6,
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
