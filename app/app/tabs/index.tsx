import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, ScrollView } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Colors, Fonts, Spacing, Type } from '../../src/constants/theme';
import { useJournal } from '../../src/hooks/useJournal';
import { useRiffPlayer } from '../../src/hooks/useRiffPlayer';
import { syncPendingUploads } from '../../src/services/offlineQueue';
import { describeUploadStatus, type UploadStatus } from '../../src/state/uploadStatus';
import { formatCount, formatTotalTime, plural } from '../../src/utils/format';
import { pickThenAndNow } from '../../../shared/compare';
import { weekProgress } from '../../../shared/calendar';
import { todaysSession, suggestTempo, type Slot } from '../../../shared/practicePlan';
import { usePracticeLog } from '../../src/services/practiceLog';
import { usePracticeSettings } from '../../src/services/practiceSettings';
import { subscribeToCelebrations, takeCelebration } from '../../src/services/celebrationStore';
import type { Celebration } from '../../src/utils/celebration';
import Button from '../../src/components/Button';
import WeekGoal from '../../src/components/WeekGoal';
import TodayPractice from '../../src/components/TodayPractice';
import CelebrationBanner from '../../src/components/CelebrationBanner';
import PracticeCalendar from '../../src/components/PracticeCalendar';
import ThenVsNow from '../../src/components/ThenVsNow';

// Home answers three questions, in order: am I keeping it up (streak, this week), what do I play
// today (the hero), and am I getting better (then and now, the calendar). One main action, pinned:
// Practice. Recording anything else is the smaller button next to it.

const SCREEN_PADDING = Spacing.lg;
const FADE = 28;

function retryUploads(status: UploadStatus) {
  if (status.kind === 'rejected') {
    Alert.alert("Couldn't upload", status.reason, [
      { text: 'Close', style: 'cancel' },
      { text: 'Retry', onPress: () => syncPendingUploads().catch(() => undefined) },
    ]);
    return;
  }
  syncPendingUploads().catch(() => undefined);
}

export default function HomeScreen() {
  const router = useRouter();
  const view = useJournal({ syncOnFocus: true });
  const journal = view.status === 'ready' ? view.journal : null;
  const player = useRiffPlayer(journal?.pendingLocalUris);
  const pair = useMemo(() => (journal ? pickThenAndNow(journal.riffs) : null), [journal]);

  const streaks = journal?.streaks;
  const { weeklyGoal, levelChoice } = usePracticeSettings();
  const log = usePracticeLog();
  const week = useMemo(() => (journal ? weekProgress(journal.riffs) : null), [journal]);
  const [skips, setSkips] = useState<Partial<Record<Slot, number>>>({});
  const [picked, setPicked] = useState<number | null>(null); // a step tapped by hand
  const session = useMemo(() => (journal ? todaysSession(journal.riffs, { log, choice: levelChoice, skips }) : null), [journal, log, levelChoice, skips]);
  const selected = picked ?? session?.current ?? 0;
  const practice = session?.steps[selected] ?? null;
  const tempo = useMemo(() => (journal && practice ? suggestTempo(practice.prompt, journal.riffs) : null), [journal, practice]);

  // The moment after a save, handed over by the Record screen
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  useFocusEffect(
    useCallback(() => {
      const show = () => {
        const c = takeCelebration();
        if (c) setCelebration(c);
      };
      show();
      return subscribeToCelebrations(show);
    }, [])
  );
  // A new day or a new level resets "Something else"
  useEffect(() => {
    setSkips({});
    setPicked(null);
  }, [week?.days.find((d) => d.isToday)?.day, session?.level]);
  // Finishing a step moves on to the next one
  useEffect(() => setPicked(null), [session?.steps.filter((s) => s.doneToday).length]);

  const startPractice = () => {
    if (!practice) return;
    const params: Record<string, string> = { promptId: practice.prompt.id };
    if (tempo?.bpm) params.bpm = String(tempo.bpm);
    router.push({ pathname: '/record', params });
  };
  // The tempo is already in the hero above, so the button stays short enough never to truncate.
  const practiceLabel = practice?.doneToday ? 'Practice again' : 'Practice';

  const totalSeconds = useMemo(() => (journal?.riffs ?? []).reduce((s, r) => s + (Number(r.durationSeconds) || 0), 0), [journal]);
  const upload: UploadStatus = view.status === 'ready' ? view.upload : { kind: 'synced' };
  const uploadText = describeUploadStatus(upload);
  const uploadTappable = upload.kind === 'waiting' || upload.kind === 'rejected';
  const current = streaks?.currentStreak ?? 0;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Am I keeping it up? Dash placeholders until the cached journal loads (one frame). */}
          <View style={styles.streak} accessible accessibilityLabel={`${current} day streak. Best ${streaks?.longestStreak ?? 0} days.`}>
            <Ionicons name="flame" size={44} color={current > 0 ? Colors.streakFire : Colors.surfaceLight} style={styles.flame} />
            <Text style={styles.streakNumber} numberOfLines={1} adjustsFontSizeToFit>
              {streaks ? formatCount(current) : '–'}
            </Text>
            <View style={styles.streakText}>
              <Text style={styles.streakLabel}>{current === 0 && streaks ? 'Start a streak today' : current === 1 ? 'day in a row' : 'days in a row'}</Text>
              {(!streaks || streaks.longestStreak > 0) && (
                <Text style={styles.streakBest}>Best {streaks ? plural(streaks.longestStreak, 'day', 'days') : '–'}</Text>
              )}
            </View>
          </View>

          <WeekGoal week={week} goal={weeklyGoal} />

          <View style={styles.rule} />

          {/* What do I play today? */}
          {session && practice && tempo && (
            <TodayPractice
              session={session}
              selected={selected}
              tempo={tempo}
              onSelect={setPicked}
              onAnother={() => {
                setPicked(selected);
                setSkips((s) => ({ ...s, [practice.slot]: (s[practice.slot] ?? 0) + 1 }));
              }}
            />
          )}

          <View style={styles.rule} />

          {/* Am I getting better? */}
          {pair ? (
            <ThenVsNow
              pair={pair}
              statusOf={player.statusOf}
              onPlay={player.toggle}
              bothActive={player.groupActive('pair')}
              onPlayBoth={() => player.playInOrder([pair.then, pair.now], 'pair')}
            />
          ) : journal && journal.riffs.length > 0 ? (
            <View style={styles.hint}>
              <Text style={styles.hintTitle}>Then and now</Text>
              <Text style={styles.hintText}>After a week of recording, your first riff plays here next to your latest.</Text>
            </View>
          ) : null}

          <PracticeCalendar riffs={journal?.riffs ?? []} horizontalInset={SCREEN_PADDING * 2} />

          <Text style={styles.totals}>
            {journal
              ? `${formatCount(journal.riffs.length)} ${journal.riffs.length === 1 ? 'riff' : 'riffs'}, ${formatTotalTime(totalSeconds)} of playing in all`
              : ' '}
          </Text>
        </ScrollView>

        {/* Content fades into the footer instead of being sliced by it */}
        <Svg style={styles.fade} pointerEvents="none" width="100%" height={FADE}>
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={Colors.background} stopOpacity={0} />
              <Stop offset="1" stopColor={Colors.background} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height={FADE} fill="url(#fade)" />
        </Svg>
      </View>

      {celebration && <CelebrationBanner celebration={celebration} onDone={() => setCelebration(null)} />}

      <View style={styles.footer}>
        <View style={styles.actions}>
          <Button
            label="Record"
            icon={<Ionicons name="mic" size={20} color={Colors.text} />}
            onPress={() => router.push('/record')}
            variant="secondary"
            size="hero"
            accessibilityHint="Records anything, straight away, up to 30 seconds"
          />
          <Button
            label={practiceLabel}
            icon={<Ionicons name="play" size={20} color={Colors.onAccent} />}
            onPress={startPractice}
            variant="primary"
            size="hero"
            disabled={!practice}
            style={styles.primary}
            accessibilityHint="Opens the exercise, to play along to or record"
          />
        </View>
        {/* Fixed-height slot, so upload progress never moves the buttons. */}
        <Pressable
          style={styles.uploadSlot}
          onPress={() => retryUploads(upload)}
          disabled={!uploadTappable}
          accessibilityRole={uploadTappable ? 'button' : 'text'}
          accessibilityLiveRegion="polite"
        >
          <Text
            style={[styles.uploadText, upload.kind === 'rejected' && styles.uploadTextError, upload.kind === 'offline' && styles.uploadTextMuted]}
            numberOfLines={1}
          >
            {uploadText}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  flame: {
    marginBottom: 4,
  },
  streakNumber: {
    ...Type.display,
    color: Colors.streakFire,
    flexShrink: 1,
    marginBottom: -6,
  },
  streakText: {
    marginLeft: Spacing.xs,
    flexShrink: 0,
  },
  streakLabel: {
    ...Type.bodyBold,
  },
  streakBest: {
    ...Type.small,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.line,
  },
  hint: {
    gap: Spacing.xs,
  },
  hintTitle: {
    ...Type.heading,
    color: Colors.textSecondary,
  },
  hintText: {
    ...Type.small,
  },
  totals: {
    ...Type.small,
    marginTop: -Spacing.sm,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  footer: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: Spacing.sm,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  primary: {
    flex: 1,
  },
  uploadSlot: {
    minHeight: 36,
    justifyContent: 'center',
  },
  uploadText: {
    fontFamily: Fonts.bodyBold,
    fontSize: 14,
    color: Colors.accent,
    textAlign: 'center',
  },
  uploadTextError: {
    color: Colors.error,
  },
  uploadTextMuted: {
    fontFamily: Fonts.body,
    color: Colors.textMuted,
  },
});
