import { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, FontSize, Spacing } from '../../src/constants/theme';
import { loadJournal, Journal } from '../../src/services/journal';
import { syncPendingUploads } from '../../src/services/offlineQueue';
import { hasRecordedToday } from '../../src/utils/streaks';

export default function HomeScreen() {
  const router = useRouter();
  const [journal, setJournal] = useState<Journal | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(async (): Promise<Journal | null> => {
    try {
      const data = await loadJournal();
      setJournal(data);
      return data;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await syncPendingUploads();
      if (result.synced > 0) await refresh();
    } catch {
      // Stays queued; retried on next focus or app open.
    } finally {
      setSyncing(false);
    }
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      refresh().then((data) => {
        if (data && data.pendingCount > 0) sync();
      });
    }, [refresh, sync])
  );

  const handleRecord = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    router.push('/record');
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color={Colors.accent} />
      </SafeAreaView>
    );
  }

  const streaks = journal?.streaks;
  const recordedToday = streaks ? hasRecordedToday(streaks) : false;
  const totalRiffs = journal?.riffs.length ?? 0;
  const pendingCount = journal?.pendingCount ?? 0;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Riff Journal</Text>
      </View>

      {/* Streak Display */}
      <View style={styles.streakContainer}>
        <Text style={styles.streakEmoji}>🔥</Text>
        <Text style={styles.streakCount}>{streaks?.currentStreak ?? 0}</Text>
        <Text style={styles.streakLabel}>day streak</Text>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{streaks?.longestStreak ?? 0}</Text>
          <Text style={styles.statLabel}>longest streak</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{totalRiffs}</Text>
          <Text style={styles.statLabel}>total riffs</Text>
        </View>
      </View>

      {/* Today Status */}
      <View style={styles.todayStatus}>
        <Text style={styles.todayText}>
          {recordedToday ? '✓ Recorded today' : 'No riff yet today'}
        </Text>
      </View>

      {/* Upload queue / offline status */}
      {pendingCount > 0 && (
        <Pressable style={styles.pendingBanner} onPress={sync} disabled={syncing}>
          {syncing ? (
            <ActivityIndicator size="small" color={Colors.accent} />
          ) : (
            <Text style={styles.pendingIcon}>⏳</Text>
          )}
          <Text style={styles.pendingText}>
            {pendingCount === 1 ? '1 riff' : `${pendingCount} riffs`} waiting to upload
            {syncing ? '' : ' · Tap to retry'}
          </Text>
        </Pressable>
      )}
      {journal?.offline && pendingCount === 0 && (
        <Text style={styles.offlineText}>Offline · showing your last synced data</Text>
      )}

      {/* Record Button */}
      <View style={styles.recordButtonContainer}>
        <Pressable
          style={({ pressed }) => [
            styles.recordButton,
            pressed && styles.recordButtonPressed,
          ]}
          onPress={handleRecord}
        >
          <View style={styles.recordButtonInner}>
            <Text style={styles.recordButtonIcon}>🎤</Text>
            <Text style={styles.recordButtonText}>RECORD</Text>
          </View>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
  },
  header: {
    marginTop: Spacing.lg,
    marginBottom: Spacing.md,
  },
  title: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.accent,
    letterSpacing: 1,
  },
  streakContainer: {
    alignItems: 'center',
    marginTop: Spacing.xl,
  },
  streakEmoji: {
    fontSize: 40,
  },
  streakCount: {
    fontSize: FontSize.giant,
    fontWeight: '800',
    color: Colors.streakFire,
    lineHeight: FontSize.giant * 1.1,
  },
  streakLabel: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
  statsRow: {
    flexDirection: 'row',
    marginTop: Spacing.xl,
    gap: Spacing.xxl,
  },
  stat: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: FontSize.xl,
    fontWeight: '700',
    color: Colors.text,
  },
  statLabel: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
  },
  todayStatus: {
    marginTop: Spacing.xl,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: 12,
  },
  todayText: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.accentDim,
  },
  pendingIcon: {
    fontSize: FontSize.sm,
  },
  pendingText: {
    fontSize: FontSize.sm,
    color: Colors.accent,
    fontWeight: '600',
  },
  offlineText: {
    marginTop: Spacing.md,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
  recordButtonContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordButton: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: Colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  recordButtonPressed: {
    transform: [{ scale: 0.95 }],
    opacity: 0.9,
  },
  recordButtonInner: {
    alignItems: 'center',
  },
  recordButtonIcon: {
    fontSize: 36,
  },
  recordButtonText: {
    fontSize: FontSize.sm,
    fontWeight: '800',
    color: Colors.white,
    marginTop: Spacing.xs,
    letterSpacing: 2,
  },
});
