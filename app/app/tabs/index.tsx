import { useEffect, useState, useCallback } from 'react';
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
import { fetchMetadata, Metadata } from '../../src/services/metadata';
import { getLocalMetadataCopy } from '../../src/services/offlineQueue';
import { hasRecordedToday } from '../../src/utils/streaks';

export default function HomeScreen() {
  const router = useRouter();
  const [metadata, setMetadata] = useState<Metadata | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMetadata = useCallback(async () => {
    try {
      // Try remote first, fall back to local
      let data: Metadata | null = null;
      try {
        data = await fetchMetadata();
      } catch {
        data = await getLocalMetadataCopy();
      }
      setMetadata(
        data ?? {
          riffs: [],
          streaks: { currentStreak: 0, longestStreak: 0, lastRecordedDate: '' },
          digests: [],
        }
      );
    } catch {
      setMetadata({
        riffs: [],
        streaks: { currentStreak: 0, longestStreak: 0, lastRecordedDate: '' },
        digests: [],
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadMetadata();
    }, [loadMetadata])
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

  const streaks = metadata?.streaks;
  const recordedToday = hasRecordedToday(streaks?.lastRecordedDate ?? '');
  const totalRiffs = metadata?.riffs.length ?? 0;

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
