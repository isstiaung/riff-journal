import { useEffect } from 'react';
import { Text, StyleSheet, Pressable } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, FontSize, Motion, Spacing } from '../constants/theme';
import type { Celebration } from '../utils/celebration';

// The moment after a save, over the top of Home (absolutely positioned, so nothing moves).
// Stays 5 s, or until tapped.

const SHOW_MS = 5000;

export default function CelebrationBanner({ celebration, onDone }: { celebration: Celebration; onDone: () => void }) {
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);

  useEffect(() => {
    const ease = Easing.bezier(...Motion.easeOut);
    progress.value = 0;
    progress.value = withTiming(1, { duration: 260, easing: ease }, () => {
      progress.value = withDelay(SHOW_MS, withTiming(0, { duration: 200 }, (finished) => finished && runOnJS(onDone)()));
    });
  }, [celebration]); // eslint-disable-line react-hooks/exhaustive-deps

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: reduceMotion ? [] : [{ translateY: (1 - progress.value) * -16 }],
  }));

  return (
    <Animated.View style={[styles.wrap, { top: insets.top + Spacing.sm }, style]} accessibilityLiveRegion="assertive">
      <Pressable onPress={onDone} style={styles.banner} accessibilityRole="button" accessibilityHint="Dismisses">
        <Text style={styles.title}>{celebration.title}</Text>
        <Text style={styles.detail}>{celebration.detail}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    zIndex: 10,
    elevation: 12,
  },
  banner: {
    backgroundColor: Colors.accent,
    borderRadius: 16,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    gap: 2,
  },
  title: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    color: Colors.onAccent,
  },
  detail: {
    fontSize: FontSize.sm,
    color: Colors.onAccent,
    lineHeight: 20,
  },
});
