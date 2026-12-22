import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
  Alert,
  AppState,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useAudioRecorder,
  useAudioRecorderState,
  useAudioPlayer,
  useAudioPlayerStatus,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { Colors, Fonts, FontSize, Spacing, TAGS, Type } from '../src/constants/theme';
import { MAX_RECORDING_SECONDS, MIN_RECORDING_SECONDS, S3_RIFFS_PREFIX } from '../src/constants/config';
import { RECORDING_OPTIONS, enterRecordingMode, enterPlaybackMode } from '../src/services/audio';
import { Riff } from '../src/services/metadata';
import { queueRiff, syncPendingUploads } from '../src/services/offlineQueue';
import { loadJournal } from '../src/services/journal';
import { getPracticeSettings } from '../src/services/practiceSettings';
import { announce } from '../src/services/celebrationStore';
import { celebrationFor } from '../src/utils/celebration';
import { SLOT_INFO, findPrompt, nextTempo, suggestTempo } from '../../shared/practicePlan';
import { logPractice } from '../src/services/practiceLog';
import ExerciseShapes, { CueStage } from '../src/components/ExerciseShapes';
import { useMetronome, BEATS_PER_BAR } from '../src/hooks/useMetronome';
import { refreshReminders } from '../src/services/notifications';
import { getJournalToday } from '../src/utils/streaks';
import { deleteFileQuietly } from '../src/utils/files';
import { formatDuration } from '../src/utils/format';
import { useMachine } from '../src/state/useMachine';
import {
  MAX_RECORDING_MS,
  initialRecordState,
  readyRecordState,
  isCapturing,
  recordReducer,
  type RecordNotice,
} from '../src/state/recordMachine';
import Button from '../src/components/Button';

function generateId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const WAVE_BARS = 30;

const MIN_BPM = 40;
const MAX_BPM = 200;
const BPM_STEP = 2;
/** Playing along this long counts as having practised the exercise */
const PRACTISED_MS = 30_000;

const TITLES = {
  starting: 'Getting ready',
  countIn: 'Count-in',
  recording: 'Recording',
  stopping: 'Recording',
  idle: 'Record a riff',
  practising: 'Play along',
  review: 'Your take',
  saving: 'Saving…',
} as const;

function noticeText(notice: RecordNotice | null, countIn: boolean): string {
  if (!notice) {
    return countIn
      ? `${BEATS_PER_BAR} clicks count you in, then up to ${MAX_RECORDING_SECONDS} seconds of recording.`
      : `Up to ${MAX_RECORDING_SECONDS} seconds. Recording starts as soon as you tap.`;
  }
  switch (notice.kind) {
    case 'tooShort':
      return `That was ${notice.seconds}s. Riffs need at least ${MIN_RECORDING_SECONDS} seconds.`;
    case 'permissionDenied':
      return 'Riff Journal needs the microphone to record. Allow it in Android settings.';
    case 'micUnavailable':
      return 'The microphone is busy. Close any app using it and try again.';
  }
}

export default function RecordScreen() {
  const router = useRouter();
  // The hook releases the native recorder on unmount, which also turns the mic off
  // if the screen is closed mid-recording.
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, 100);
  // Opened from Today's practice: show the exercise and its tempo first, start on tap.
  const params = useLocalSearchParams<{ promptId?: string; bpm?: string }>();
  const prompt = findPrompt(params.promptId);
  const [state, send, stateRef] = useMachine(recordReducer, prompt ? readyRecordState : initialRecordState);
  const [bpm, setBpm] = useState<number | null>(() => {
    if (!prompt || prompt.bpm === null) return null;
    const asked = Number(params.bpm);
    return Number.isInteger(asked) && asked >= MIN_BPM && asked <= MAX_BPM ? asked : prompt.bpm;
  });
  const [lastTempo, setLastTempo] = useState<string | null>(null);
  const [beat, setBeat] = useState(-1); // beats since the first click, count-in included; -1 when stopped
  const pulse = beat < 0 ? -1 : beat % BEATS_PER_BAR;
  const cueBeat = beat - BEATS_PER_BAR; // 0 on the first beat after the count-in
  const [practisedMs, setPractisedMs] = useState(0); // the last play-along, 0 before the first
  const [clean, setClean] = useState<boolean | null>(null);
  const metronome = useMetronome();
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  const [levels, setLevels] = useState<number[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>(prompt ? [prompt.tag] : []);
  const [customTag, setCustomTag] = useState('');
  const [note, setNote] = useState('');

  const reviewUri = state.kind === 'review' || state.kind === 'saving' ? state.uri : null;
  const player = useAudioPlayer(reviewUri ? { uri: reviewUri } : null);
  const playerStatus = useAudioPlayerStatus(player);

  const aliveRef = useRef(true);
  const fileUriRef = useRef<string | null>(null); // temp file being recorded or reviewed
  const lastDurationRef = useRef(0);

  // The temp recording is always removed on exit. Saved riffs were already copied into the upload queue.
  useEffect(
    () => () => {
      aliveRef.current = false;
      deleteFileQuietly(fileUriRef.current);
    },
    []
  );

  // "Last time 64 bpm · 3 days ago", from the cached journal
  useEffect(() => {
    if (!prompt || prompt.bpm === null) return;
    loadJournal({ network: false })
      .then((j) => {
        const last = suggestTempo(prompt, j.riffs).last;
        if (!aliveRef.current || !last) return;
        const when = last.daysAgo <= 0 ? 'today' : last.daysAgo === 1 ? 'yesterday' : `${last.daysAgo} days ago`;
        setLastTempo(`Last time ${last.bpm} bpm · ${when}`);
      })
      .catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startCapture = useCallback(() => {
    recorder.record();
    deleteFileQuietly(fileUriRef.current);
    fileUriRef.current = recorder.uri || null;
    lastDurationRef.current = 0;
    setLevels([]);
    send({ type: 'STARTED' });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
  }, [recorder, send]);

  /** Runs while the machine is in `starting`: mic permission, then (count-in and) record. */
  const beginRecording = useCallback(async () => {
    // Only from `starting`: a re-run effect (e.g. Fast Refresh during review) must not start the mic again.
    if (stateRef.current.kind !== 'starting') return;
    try {
      let { granted, canAskAgain } = await getRecordingPermissionsAsync();
      if (!granted && canAskAgain) ({ granted } = await requestRecordingPermissionsAsync());
      if (!aliveRef.current) return;
      if (!granted) {
        send({ type: 'START_FAILED', reason: 'permissionDenied' });
        return;
      }
      await enterRecordingMode();
      await recorder.prepareToRecordAsync();
      if (!aliveRef.current) return;
      const tempo = bpmRef.current;
      if (!tempo) {
        startCapture();
        return;
      }
      // Count-in: one bar of clicks, and recording starts on the next beat 1.
      const { clickWhileRecording } = await getPracticeSettings();
      if (!aliveRef.current || !send({ type: 'COUNT_IN' })) return;
      metronome.start({
        bpm: tempo,
        onBeat: (beat) => {
          const kind = stateRef.current.kind;
          if (kind !== 'countIn' && kind !== 'recording') {
            metronome.stop();
            setBeat(-1);
            return;
          }
          setBeat(beat);
          if (beat > 0 && beat < BEATS_PER_BAR) send({ type: 'BEAT' });
          if (beat === BEATS_PER_BAR) {
            if (!clickWhileRecording) metronome.setAudible(false);
            try {
              startCapture();
            } catch (err) {
              console.warn('[record] start after count-in failed', err);
              metronome.stop();
              send({ type: 'START_FAILED', reason: 'micUnavailable' });
            }
          }
        },
      });
    } catch (err) {
      console.warn('[record] start failed', err);
      if (aliveRef.current) send({ type: 'START_FAILED', reason: 'micUnavailable' });
    }
  }, [recorder, send, stateRef, startCapture, metronome]);

  // One tap from Home: the screen opens in `starting` and goes straight to recording.
  // (From Today's practice it opens in `idle`, so this does nothing until Start.)
  useEffect(() => {
    beginRecording();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const retry = () => {
    if (send({ type: 'START' })) beginRecording();
  };

  /** Play along: the click and the cues, for as long as you like, with the microphone off. */
  const startPlayAlong = () => {
    if (!bpm || !send({ type: 'PRACTISE' })) return;
    enterPlaybackMode().catch(() => undefined);
    metronome.start({
      bpm,
      onBeat: (b) => {
        if (stateRef.current.kind === 'practising') setBeat(b);
        else metronome.stop();
      },
    });
  };

  const beatRef = useRef(beat);
  beatRef.current = beat;
  const stopPlayAlong = useCallback(() => {
    if (!send({ type: 'PRACTISE_DONE' })) return;
    metronome.stop();
    const playedMs = Math.max(0, beatRef.current - BEATS_PER_BAR + 1) * (60_000 / (bpmRef.current || 60));
    setBeat(-1);
    setPractisedMs(playedMs);
    if (prompt && playedMs >= PRACTISED_MS) logPractice(prompt.id);
  }, [metronome, prompt, send]);

  /** Free-time exercises have no click to play along to: you say when you've done them. */
  const leavingRef = useRef(false); // a second tap must not also close Home
  const markDone = async () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    if (prompt) await logPractice(prompt.id);
    router.back();
  };

  // Switching to another app ends the play-along, so time away never counts as practice
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') stopPlayAlong();
    });
    return () => sub.remove();
  }, [stopPlayAlong]);

  // Both hands are on the guitar, so the screen has to stay on by itself.
  const awake = state.kind === 'practising' || isCapturing(state);
  useEffect(() => {
    if (!awake) return;
    activateKeepAwakeAsync('practice').catch(() => undefined);
    return () => {
      deactivateKeepAwake('practice').catch(() => undefined);
    };
  }, [awake]);

  const stopRecording = useCallback(async () => {
    if (!send({ type: 'STOP' })) return;
    metronome.stop();
    setBeat(-1);
    // Read the duration first: the native recorder resets it to 0 when stopped.
    const durationMs = Math.max(recorder.getStatus().durationMillis, lastDurationRef.current);
    const uri = fileUriRef.current;
    try {
      await recorder.stop();
    } catch (err) {
      // Android throws if stopped before any audio was captured.
      console.warn('[record] stop failed', err);
    }
    enterPlaybackMode().catch(() => undefined);
    if (!aliveRef.current) return;

    send({ type: 'STOPPED', uri, durationMs });
    if (stateRef.current.kind === 'review') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      deleteFileQuietly(uri);
      fileUriRef.current = null;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  }, [recorder, send, stateRef, metronome]);

  // Collect levels for the waveform while recording
  useEffect(() => {
    if (state.kind !== 'recording' || !recorderState.isRecording) return;
    lastDurationRef.current = recorderState.durationMillis;
    const level = recorderState.metering;
    if (level !== undefined) setLevels((prev) => [...prev, level].slice(-WAVE_BARS));
  }, [recorderState, state.kind]);

  // Hard stop at 30 seconds
  useEffect(() => {
    if (state.kind === 'recording' && recorderState.durationMillis >= MAX_RECORDING_MS) stopRecording();
  }, [state.kind, recorderState.durationMillis, stopRecording]);

  const leave = useCallback(async () => {
    metronome.stop();
    if (isCapturing(stateRef.current)) {
      try {
        await recorder.stop();
      } catch {
        // Nothing usable was recorded; the file is deleted on unmount anyway.
      }
    }
    if (player.playing) player.pause();
    router.back();
  }, [recorder, player, router, stateRef, metronome]);

  /** ✕, Discard and the Android back button. A finished take is only thrown away after a confirm. */
  const handleClose = useCallback(() => {
    const kind = stateRef.current.kind;
    if (kind === 'saving') return;
    if (kind === 'practising') {
      stopPlayAlong();
      return;
    }
    if (kind !== 'review') {
      leave();
      return;
    }
    Alert.alert('Discard this take?', "It won't be saved.", [
      { text: 'Keep', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: leave },
    ]);
  }, [leave, stateRef, stopPlayAlong]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleClose();
      return true;
    });
    return () => sub.remove();
  }, [handleClose]);

  const handlePlayback = async () => {
    if (playerStatus.playing) {
      player.pause();
      await player.seekTo(0);
      return;
    }
    await player.seekTo(0);
    player.play();
  };

  const toggleTag = (tag: string) => {
    Haptics.selectionAsync();
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const addCustomTag = () => {
    const trimmed = customTag.trim().toLowerCase();
    if (trimmed && !selectedTags.includes(trimmed)) setSelectedTags((prev) => [...prev, trimmed]);
    setCustomTag('');
  };

  const handleSave = async () => {
    const current = stateRef.current;
    if (current.kind !== 'review' || !send({ type: 'SAVE' })) return;
    if (player.playing) player.pause();

    // Include a custom tag that was typed but not yet submitted
    const typed = customTag.trim().toLowerCase();
    const tags = typed && !selectedTags.includes(typed) ? [...selectedTags, typed] : selectedTags;

    const now = new Date();
    const filename = `${getJournalToday()}_${Math.floor(now.getTime() / 1000)}.m4a`;
    const riff: Riff = {
      id: generateId(),
      filename,
      s3Key: `${S3_RIFFS_PREFIX}${filename}`,
      recordedAt: now.toISOString(),
      durationSeconds: Math.round(current.durationMs / 1000),
      tags,
      note: note.trim(),
      ...(prompt ? { promptId: prompt.id } : {}),
      ...(bpm ? { bpm } : {}),
      ...(prompt && clean !== null ? { clean } : {}),
    };

    // What to say on Home afterwards, from the journal as it was before this riff
    const celebration = await Promise.all([loadJournal({ network: false }), getPracticeSettings()])
      .then(([journal, settings]) =>
        celebrationFor({ before: journal.riffs, riff, storedLongest: journal.streaks.longestStreak, weeklyGoal: settings.weeklyGoal, levelChoice: settings.levelChoice })
      )
      .catch(() => null);

    // Keep a durable copy first, so the riff survives no matter what the network does.
    try {
      await queueRiff(current.uri, riff);
    } catch (err) {
      console.warn('[save] could not queue riff', err);
      send({ type: 'SAVE_FAILED' });
      Alert.alert('Could not save', 'This riff could not be saved on your phone. Please try again.');
      return;
    }

    // The riff is safe on the phone now. Upload in the background (Home shows progress and keeps
    // retrying) and drop today's reminder, since today is done.
    syncPendingUploads().catch(() => undefined);
    refreshReminders();
    if (celebration) announce(celebration);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  const changeBpm = (delta: number) => {
    if (bpm === null) return;
    Haptics.selectionAsync();
    setBpm(Math.min(MAX_BPM, Math.max(MIN_BPM, bpm + delta)));
  };

  const capturing = isCapturing(state);
  const ready = state.kind === 'idle' && !state.notice;
  const elapsed = state.kind === 'recording' ? recorderState.durationMillis : 0;
  const remainingSecs = Math.max(0, Math.ceil((MAX_RECORDING_MS - elapsed) / 1000));
  const customSelected = selectedTags.filter((t) => !(TAGS as readonly string[]).includes(t));
  const practising = state.kind === 'practising';
  const playing = capturing || practising;
  const hasCues = !!prompt?.steps && bpm !== null;
  const startLabel = state.kind === 'idle' && state.notice ? 'Try again' : prompt ? 'Record a take' : 'Record';
  const playedText = formatDuration(Math.round((Math.max(0, cueBeat) * 60) / (bpm || 60)));
  const minutes = prompt ? SLOT_INFO[prompt.slot].minutes : 0;
  const readyHint =
    practisedMs >= PRACTISED_MS
      ? `Played for ${formatDuration(Math.round(practisedMs / 1000))}. Record a take when it feels right.`
      : (lastTempo ?? 'Slow and clean beats fast and messy.');

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          onPress={handleClose}
          style={[styles.closeButton, state.kind === 'saving' && styles.hidden]}
          disabled={state.kind === 'saving'}
          hitSlop={8}
          android_ripple={{ color: Colors.ripple, borderless: true }}
          accessibilityRole="button"
          accessibilityLabel={state.kind === 'review' ? 'Discard take' : practising ? 'Stop playing along' : 'Close'}
        >
          <Ionicons name="close" size={26} color={Colors.text} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {prompt && ready ? SLOT_INFO[prompt.slot].label : TITLES[state.kind]}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {(playing || state.kind === 'idle') && (
        <>
          <ScrollView style={styles.flex} contentContainerStyle={styles.stage} bounces={false}>
            {prompt && (
              <View style={styles.exercise}>
                <Text style={playing && hasCues ? styles.exerciseTitleSmall : styles.exerciseTitle}>{prompt.title}</Text>
                {!(playing && hasCues) && (
                  <Text style={styles.exerciseHow} numberOfLines={playing ? 3 : undefined}>
                    {prompt.how}
                  </Text>
                )}
                {!playing && <ExerciseShapes prompt={prompt} />}
                {playing && !hasCues && <ExerciseShapes prompt={prompt} />}
              </View>
            )}
            {prompt && playing && hasCues && <CueStage prompt={prompt} beat={cueBeat} />}

            <View style={[styles.centre, playing && hasCues && styles.centreCompact]}>
              {ready && bpm !== null ? (
                // Tempo, set before starting
                <View style={styles.tempo}>
                  <View style={styles.stepper}>
                    <StepButton icon="remove" label="Slower" onPress={() => changeBpm(-BPM_STEP)} />
                    <View style={styles.tempoNumber} accessible accessibilityLabel={`${bpm} beats per minute`}>
                      <Text style={styles.giant}>{bpm}</Text>
                      <Text style={styles.unit}>bpm</Text>
                    </View>
                    <StepButton icon="add" label="Faster" onPress={() => changeBpm(BPM_STEP)} />
                  </View>
                  <Text style={styles.tempoHint}>{readyHint}</Text>
                </View>
              ) : state.kind === 'idle' ? (
                <View style={styles.noticeBox}>
                  <Text style={[styles.notice, state.notice && styles.noticeProblem]}>{noticeText(state.notice, bpm !== null)}</Text>
                  {state.notice?.kind === 'permissionDenied' && (
                    <Button label="Open Android settings" onPress={() => Linking.openSettings()} variant="ghost" />
                  )}
                </View>
              ) : hasCues ? (
                // The cues are the big thing here; the beat and the time sit under them
                <View style={styles.beatBlock}>
                  <Inlays pulse={pulse} />
                  <Text style={styles.unit}>
                    {cueBeat < 0 ? 'Get ready' : practising ? `${playedText} of about ${minutes} min, ${bpm} bpm` : `${remainingSecs}s left, ${bpm} bpm`}
                  </Text>
                </View>
              ) : bpm !== null ? (
                // Count-in and a metronome take: the beat, big enough to see from the music stand
                <View style={styles.beatBlock}>
                  {state.kind === 'countIn' ? (
                    <Text style={[styles.giant, styles.countNumber]}>{state.beat}</Text>
                  ) : (
                    <Text style={styles.bigSeconds}>{remainingSecs}s</Text>
                  )}
                  <Inlays pulse={pulse} />
                  <Text style={styles.unit}>{state.kind === 'countIn' ? 'Get ready' : `${bpm} bpm`}</Text>
                </View>
              ) : (
                // A free take: time is what matters
                <View style={styles.beatBlock}>
                  <Text style={styles.giant}>{state.kind === 'recording' ? remainingSecs : MAX_RECORDING_SECONDS}</Text>
                  <Text style={styles.unit}>seconds left</Text>
                </View>
              )}
            </View>

            {capturing && (
              <View style={styles.meter}>
                <View style={styles.waveform}>
                  {Array.from({ length: WAVE_BARS }, (_, i) => {
                    const level = levels[i - (WAVE_BARS - levels.length)];
                    // Metering is in dB: about -60 (quiet) to 0 (loudest)
                    const normalized = level === undefined ? 0 : Math.min(1, Math.max(0, (level + 60) / 60));
                    return <View key={i} style={[styles.waveBar, { height: Math.max(4, normalized * 48) }, level === undefined && styles.waveBarEmpty]} />;
                  })}
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.min(100, (elapsed / MAX_RECORDING_MS) * 100)}%` }]} />
                </View>
              </View>
            )}
          </ScrollView>

          <View style={styles.footerSingle}>
            {state.kind === 'idle' ? (
              prompt && ready ? (
                <View style={styles.actions}>
                  <Button label={startLabel} onPress={retry} variant="secondary" size="hero" accessibilityHint="Counts in, then records up to 30 seconds" />
                  {hasCues ? (
                    <Button label="Play along" onPress={startPlayAlong} variant="primary" size="hero" style={styles.save} accessibilityHint="Click and cues, without recording" />
                  ) : (
                    <Button label="Done" onPress={markDone} variant="primary" size="hero" style={styles.save} accessibilityHint="Ticks this step for today without recording" />
                  )}
                </View>
              ) : (
                <Button label={startLabel} onPress={retry} variant="primary" size="hero" />
              )
            ) : practising ? (
              <Button label="Stop" icon={<Ionicons name="stop" size={20} color={Colors.text} />} onPress={stopPlayAlong} variant="secondary" size="hero" />
            ) : (
              <Button
                label="Stop"
                icon={<Ionicons name="stop" size={20} color={Colors.white} />}
                onPress={stopRecording}
                variant="danger"
                size="hero"
                disabled={state.kind !== 'recording'}
                accessibilityHint="Stops recording and lets you review the take"
              />
            )}
          </View>
        </>
      )}

      {reviewUri && (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView style={styles.flex} contentContainerStyle={styles.reviewContent} keyboardShouldPersistTaps="handled">
            {prompt && <Text style={styles.reviewExercise}>{bpm ? `${prompt.title}, ${bpm} bpm` : prompt.title}</Text>}
            <Button
              label={`${playerStatus.playing ? 'Stop' : 'Play take'}, ${formatDuration(Math.round((state.kind === 'review' || state.kind === 'saving' ? state.durationMs : 0) / 1000))}`}
              icon={<Ionicons name={playerStatus.playing ? 'stop' : 'play'} size={20} color={Colors.accent} />}
              onPress={handlePlayback}
              variant="outline"
              size="large"
            />

            {prompt && (
              <>
                <Text style={styles.sectionLabel}>Was that clean?</Text>
                <View style={styles.verdict}>
                  {[true, false].map((value) => {
                    const on = clean === value;
                    return (
                      <Pressable
                        key={String(value)}
                        style={styles.verdictOption}
                        onPress={() => {
                          Haptics.selectionAsync();
                          setClean(on ? null : value);
                        }}
                        android_ripple={{ color: Colors.ripple, foreground: true }}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                      >
                        {/* The colour is on an inner view: Android doesn't repaint a rippling Pressable whose size stays the same */}
                        <View style={[styles.verdictFill, on && styles.tagChipSelected]}>
                          <Text style={[styles.verdictText, on && styles.verdictTextOn]}>{value ? 'Clean' : 'Not yet'}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.verdictHint}>
                  {clean === null
                    ? 'No buzzing, no stopping, and on the click.'
                    : !clean
                      ? bpm
                        ? `Same tempo next time, ${bpm} bpm.`
                        : 'It comes round again.'
                      : bpm && prompt.target && bpm < prompt.target
                        ? `Next time ${nextTempo(prompt, bpm)} bpm. Done at ${prompt.target}.`
                        : 'That finishes this exercise.'}
                </Text>
              </>
            )}

            <Text style={styles.sectionLabel}>Tags, if you like</Text>
            <View style={styles.tagGrid}>
              {[...TAGS, ...customSelected].map((tag) => {
                const selected = selectedTags.includes(tag);
                return (
                  <Pressable
                    key={tag}
                    style={[styles.tagChip, selected && styles.tagChipSelected]}
                    onPress={() => toggleTag(tag)}
                    android_ripple={{ color: Colors.ripple }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                  >
                    <Text style={[styles.tagChipText, selected && styles.tagChipTextSelected]} numberOfLines={1}>
                      {tag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Add your own tag"
              placeholderTextColor={Colors.textMuted}
              value={customTag}
              onChangeText={setCustomTag}
              onSubmitEditing={addCustomTag}
              submitBehavior="submit"
              returnKeyType="done"
              autoCapitalize="none"
              maxLength={40}
            />

            <Text style={styles.sectionLabel}>A note to future you</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. The C to G change still buzzes"
              placeholderTextColor={Colors.textMuted}
              value={note}
              onChangeText={setNote}
              returnKeyType="done"
              maxLength={200}
            />
          </ScrollView>

          <View style={styles.footer}>
            <Button label="Discard" onPress={handleClose} variant="secondary" size="hero" style={styles.discard} disabled={state.kind === 'saving'} />
            <Button label="Save riff" onPress={handleSave} variant="primary" size="hero" style={styles.save} loading={state.kind === 'saving'} />
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

function StepButton({ icon, label, onPress }: { icon: 'add' | 'remove'; label: string; onPress: () => void }) {
  return (
    <Pressable
      style={styles.stepButton}
      onPress={onPress}
      android_ripple={{ color: Colors.ripple, borderless: true }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
    >
      <Ionicons name={icon} size={32} color={Colors.text} />
    </Pressable>
  );
}

/** The beat as four fret inlays. Beat 1 is the larger one; the current beat lights up. */
function Inlays({ pulse }: { pulse: number }) {
  return (
    <View style={styles.inlays} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: BEATS_PER_BAR }, (_, i) => (
        <View key={i} style={[styles.inlay, i === 0 && styles.inlayOne, pulse === i && styles.inlayOn]} />
      ))}
    </View>
  );
}

const INLAY = 44;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  closeButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerSpacer: {
    width: 48,
  },
  hidden: {
    opacity: 0,
  },
  headerTitle: {
    ...Type.bodyBold,
    flex: 1,
    textAlign: 'center',
    color: Colors.textSecondary,
  },
  stage: {
    flexGrow: 1,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    gap: Spacing.lg,
  },
  exercise: {
    gap: Spacing.sm,
  },
  exerciseTitle: {
    ...Type.title,
    fontSize: 44,
    lineHeight: 54,
  },
  exerciseTitleSmall: {
    ...Type.heading,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  exerciseHow: {
    ...Type.body,
    fontSize: 20,
    lineHeight: 29,
    color: Colors.textSecondary,
  },
  centre: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 220,
  },
  centreCompact: {
    minHeight: 110,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  verdict: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  verdictOption: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  verdictFill: {
    minHeight: 56,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verdictTextOn: {
    color: Colors.onAccent,
  },
  verdictText: {
    ...Type.bodyBold,
  },
  verdictHint: {
    ...Type.small,
    marginTop: Spacing.sm,
  },
  tempo: {
    alignItems: 'center',
    gap: Spacing.sm,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
  },
  stepButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tempoNumber: {
    alignItems: 'center',
    minWidth: 150,
  },
  giant: {
    ...Type.giant,
    textAlign: 'center',
  },
  countNumber: {
    color: Colors.accent,
    fontSize: 160,
    lineHeight: 160,
  },
  bigSeconds: {
    ...Type.display,
  },
  unit: {
    ...Type.bodyBold,
    color: Colors.textSecondary,
  },
  tempoHint: {
    ...Type.small,
    textAlign: 'center',
  },
  beatBlock: {
    alignItems: 'center',
    gap: Spacing.md,
  },
  inlays: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    height: INLAY + 16,
  },
  inlay: {
    width: INLAY,
    height: INLAY,
    borderRadius: INLAY / 2,
    backgroundColor: Colors.surfaceLight,
  },
  inlayOne: {
    width: INLAY + 16,
    height: INLAY + 16,
    borderRadius: (INLAY + 16) / 2,
  },
  inlayOn: {
    backgroundColor: Colors.accent,
  },
  noticeBox: {
    alignItems: 'center',
    gap: Spacing.sm,
  },
  notice: {
    ...Type.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  noticeProblem: {
    color: Colors.text,
  },
  meter: {
    gap: Spacing.md,
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    gap: 3,
  },
  waveBar: {
    width: 6,
    borderRadius: 3,
    backgroundColor: Colors.accent,
  },
  waveBarEmpty: {
    backgroundColor: Colors.surfaceLight,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.surface,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    backgroundColor: Colors.recording,
  },
  footerSingle: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  reviewContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  reviewExercise: {
    ...Type.heading,
    marginBottom: Spacing.md,
  },
  sectionLabel: {
    ...Type.bodyBold,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
    marginTop: Spacing.lg,
  },
  tagGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  tagChip: {
    paddingHorizontal: Spacing.md,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: Colors.surface,
    overflow: 'hidden',
    maxWidth: '100%',
  },
  tagChipSelected: {
    backgroundColor: Colors.accent,
  },
  tagChipText: {
    fontFamily: Fonts.body,
    fontSize: 15,
    color: Colors.textSecondary,
  },
  tagChipTextSelected: {
    fontFamily: Fonts.bodyBold,
    color: Colors.onAccent,
  },
  input: {
    fontFamily: Fonts.body,
    backgroundColor: Colors.surface,
    color: Colors.text,
    fontSize: FontSize.md,
    padding: Spacing.md,
    borderRadius: 14,
  },
  footer: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.line,
    backgroundColor: Colors.background,
  },
  // Discard keeps its natural width (never truncated); Save takes the rest.
  discard: {
    flexShrink: 0,
  },
  save: {
    flex: 1,
  },
});
