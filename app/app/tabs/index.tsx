import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, ScrollView } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { Colors, FontSize, Motion, Spacing } from '../../src/constants/theme';
import { useJournal } from '../../src/hooks/useJournal';
import { useRiffPlayer } from '../../src/hooks/useRiffPlayer';
import { syncPendingUploads } from '../../src/services/offlineQueue';
import { describeUploadStatus, type UploadStatus } from '../../src/state/uploadStatus';
import { formatCount, formatTotalTime } from '../../src/utils/format';
import { pickThenAndNow } from '../../../shared/compare';
import { weekProgress } from '../../../shared/calendar';
import { todaysPractice, suggestTempo } from '../../../shared/practicePlan';
import { usePracticeSettings } from '../../src/services/practiceSettings';
import { subscribeToCelebrations, takeCelebration } from '../../src/services/celebrationStore';
import type { Celebration } from '../../src/utils/celebration';
import WeekGoal from '../../src/components/WeekGoal';
import TodayPractice from '../../src/components/TodayPractice';
import CelebrationBanner from '../../src/components/CelebrationBanner';
import PracticeCalendar from '../../src/components/PracticeCalendar';
import ThenVsNow from '../../src/components/ThenVsNow';

const SCREEN_PADDING = Spacing.lg;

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

function RecordButton({ onPress }: { onPress: () => void }) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const ease = Easing.bezier(...Motion.easeOut);
  return (
    <Animated.View style={[styles.recordButton, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          // Feels like a physical button: haptic and press on touch-down, not on release.
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
          if (!reduceMotion) scale.value = withTiming(0.95, { duration: Motion.pressMs, easing: ease });
        }}
        onPressOut={() => (scale.value = withTiming(1, { duration: Motion.releaseMs, easing: ease }))}
        android_ripple={{ color: Colors.ripple, borderless: false }}
        style={styles.recordPressable}
        accessibilityRole="button"
        accessibilityLabel="Record a riff"
        accessibilityHint="Starts recording straight away, up to 30 seconds"
      >
        <Ionicons name="mic" size={44} color={Colors.onAccent} />
        <Text style={styles.recordButtonText}>RECORD</Text>
      </Pressable>
    </Animated.View>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const view = useJournal({ syncOnFocus: true });
  const journal = view.status === 'ready' ? view.journal : null;
  const player = useRiffPlayer(journal?.pendingLocalUris);
  const pair = useMemo(() => (journal ? pickThenAndNow(journal.riffs) : null), [journal]);

  const streaks = journal?.streaks;
  const { weeklyGoal } = usePracticeSettings();
  const week = useMemo(() => (journal ? weekProgress(journal.riffs) : null), [journal]);
  const [skip, setSkip] = useState(0);
  const practice = useMemo(() => (journal ? todaysPractice(journal.riffs, { skip }) : null), [journal, skip]);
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
  // A new day resets "Another"
  useEffect(() => setSkip(0), [week?.days.find((d) => d.isToday)?.day]);

  const startPractice = () => {
    if (!practice) return;
    const params: Record<string, string> = { promptId: practice.prompt.id };
    if (tempo?.bpm) params.bpm = String(tempo.bpm);
    router.push({ pathname: '/record', params });
  };
  const totalSeconds = useMemo(() => (journal?.riffs ?? []).reduce((s, r) => s + (Number(r.durationSeconds) || 0), 0), [journal]);
  const upload: UploadStatus = view.status === 'ready' ? view.upload : { kind: 'synced' };
  const uploadText = describeUploadStatus(upload);
  const uploadTappable = upload.kind === 'waiting' || upload.kind === 'rejected';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Riff Journal</Text>

        {/* Streak: the first thing you see. Placeholder dashes until the cached journal loads (one frame). */}
        <View style={styles.streakContainer} accessible accessibilityLabel={`${streaks?.currentStreak ?? 0} day streak`}>
          <View style={styles.streakRow}>
            <Text style={styles.streakEmoji}>🔥</Text>
            <Text style={styles.streakCount} numberOfLines={1} adjustsFontSizeToFit>
              {streaks ? formatCount(streaks.currentStreak) : '–'}
            </Text>
          </View>
          <Text style={styles.streakLabel}>{streaks && streaks.currentStreak === 0 ? 'day streak · start one today' : 'day streak'}</Text>
        </View>

        <WeekGoal week={week} goal={weeklyGoal} />

        {practice && tempo && (
          <TodayPractice today={practice} tempo={tempo} onStart={startPractice} onAnother={() => setSkip((n) => n + 1)} />
        )}

        <View style={styles.statsRow}>
          <Stat value={streaks ? formatCount(streaks.longestStreak) : '–'} label="best streak" />
          <Stat value={journal ? formatCount(journal.riffs.length) : '–'} label="riffs" />
          <Stat value={journal ? formatTotalTime(totalSeconds) : '–'} label="played" />
        </View>

        {/* Then vs now: the part of Home that pays you back. */}
        {pair ? (
          <ThenVsNow
            pair={pair}
            statusOf={player.statusOf}
            onPlay={player.toggle}
            bothActive={player.groupActive('pair')}
            onPlayBoth={() => player.playInOrder([pair.then, pair.now], 'pair')}
          />
        ) : journal && journal.riffs.length > 0 ? (
          <View style={styles.hintCard}>
            <Text style={styles.hintTitle}>Then vs now</Text>
            <Text style={styles.hintText}>Keep recording. After a week you can play your first riff next to your latest.</Text>
          </View>
        ) : null}

        <PracticeCalendar riffs={journal?.riffs ?? []} horizontalInset={SCREEN_PADDING * 2} />
      </ScrollView>

      {celebration && <CelebrationBanner celebration={celebration} onDone={() => setCelebration(null)} />}

      <View style={styles.footer}>
        <RecordButton onPress={() => router.push('/record')} />
        {/* Fixed-height slot, so upload progress never moves the Record button. */}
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

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: SCREEN_PADDING,
    paddingBottom: Spacing.lg,
    gap: Spacing.lg,
  },
  title: {
    marginTop: Spacing.md,
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 1,
  },
  streakContainer: {
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    maxWidth: '100%',
  },
  streakEmoji: {
    fontSize: 40,
  },
  streakCount: {
    flexShrink: 1,
    fontSize: FontSize.giant,
    fontWeight: '800',
    color: Colors.streakFire,
    lineHeight: FontSize.giant * 1.15,
    fontVariant: ['tabular-nums'],
  },
  streakLabel: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
  },
  statsRow: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    justifyContent: 'space-around',
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
  },
  statValue: {
    fontSize: FontSize.xl,
    fontWeight: '700',
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
  },
  hintCard: {
    alignSelf: 'stretch',
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.cardBorder,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  hintTitle: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  hintText: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    lineHeight: 20,
  },
  footer: {
    alignItems: 'center',
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
  },
  recordButton: {
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: Colors.accent,
    overflow: 'hidden',
    elevation: 8,
  },
  recordPressable: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordButtonText: {
    fontSize: FontSize.sm,
    fontWeight: '800',
    color: Colors.onAccent,
    marginTop: Spacing.xs,
    letterSpacing: 2,
  },
  uploadSlot: {
    minHeight: 40,
    alignSelf: 'stretch',
    justifyContent: 'center',
    paddingHorizontal: SCREEN_PADDING,
  },
  uploadText: {
    fontSize: FontSize.sm,
    color: Colors.accent,
    fontWeight: '600',
    textAlign: 'center',
  },
  uploadTextError: {
    color: Colors.error,
  },
  uploadTextMuted: {
    color: Colors.textMuted,
    fontWeight: '400',
  },
});
