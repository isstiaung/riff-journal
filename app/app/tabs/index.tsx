import { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, FontSize, Spacing } from '../../src/constants/theme';
import { loadJournal, Journal } from '../../src/services/journal';
import { isSyncing, subscribeToQueue, syncPendingUploads } from '../../src/services/offlineQueue';
import { hasRecordedToday } from '../../src/utils/streaks';

function riffCount(n: number): string {
  return n === 1 ? '1 riff' : `${n} riffs`;
}

export default function HomeScreen() {
  const router = useRouter();
  const [journal, setJournal] = useState<Journal | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(isSyncing());
  const redrawTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async (network: boolean): Promise<Journal | null> => {
    try {
      const data = await loadJournal({ network });
      setJournal(data);
      return data;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  // Redraw whenever the upload queue changes, whichever part of the app ran the sync.
  // Uses the cached server copy, so this never hits the network.
  useEffect(() => {
    const unsubscribe = subscribeToQueue(() => {
      setSyncing(isSyncing());
      if (redrawTimer.current) clearTimeout(redrawTimer.current);
      redrawTimer.current = setTimeout(() => refresh(false), 150);
    });
    return () => {
      unsubscribe();
      if (redrawTimer.current) clearTimeout(redrawTimer.current);
    };
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      refresh(true).then((data) => {
        if (data && data.pendingCount > 0) syncPendingUploads().catch(() => undefined);
      });
    }, [refresh])
  );

  const handleRecord = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    router.push('/record');
  };

  const handlePendingPress = () => {
    if (journal?.pendingError) {
      Alert.alert("Couldn't upload", journal.pendingError, [
        { text: 'Close', style: 'cancel' },
        { text: 'Retry', onPress: () => syncPendingUploads().catch(() => undefined) },
      ]);
      return;
    }
    syncPendingUploads().catch(() => undefined);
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

  let pendingText = '';
  if (syncing) pendingText = `Uploading ${riffCount(pendingCount)}…`;
  else if (journal?.pendingError) pendingText = `${riffCount(pendingCount)} couldn't upload · Tap for details`;
  else pendingText = `${riffCount(pendingCount)} waiting to upload · Tap to retry`;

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
        <Pressable
          style={[styles.pendingBanner, journal?.pendingError && !syncing ? styles.pendingBannerError : null]}
          onPress={handlePendingPress}
          disabled={syncing}
        >
          {syncing ? (
            <ActivityIndicator size="small" color={Colors.accent} />
          ) : (
            <Text style={styles.pendingIcon}>{journal?.pendingError ? '⚠️' : '⏳'}</Text>
          )}
          <Text style={[styles.pendingText, journal?.pendingError && !syncing ? styles.pendingTextError : null]}>
            {pendingText}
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
  pendingBannerError: {
    borderColor: Colors.error,
  },
  pendingTextError: {
    color: Colors.error,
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
