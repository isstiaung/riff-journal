import type { ReactNode } from 'react';
import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { Colors, FontSize, Fonts, Motion, Spacing } from '../constants/theme';

type Variant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';

interface Props {
  label: string;
  onPress: () => void;
  variant?: Variant;
  /** hero: the one main action on a screen (Home footer, Start, Stop) */
  size?: 'medium' | 'large' | 'hero';
  disabled?: boolean;
  /** Shows a spinner in place of the label without changing the button's size. */
  loading?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

const BACKGROUND: Record<Variant, string> = {
  primary: Colors.accent,
  secondary: Colors.surface,
  outline: 'transparent',
  danger: Colors.recording,
  ghost: 'transparent',
};
const FOREGROUND: Record<Variant, string> = {
  primary: Colors.onAccent,
  secondary: Colors.text,
  outline: Colors.accent,
  danger: Colors.white,
  ghost: Colors.accent,
};

/**
 * The app's button. Press feedback starts on touch-down: the Android ripple plus a 0.97 scale
 * (skipped when the system asks for reduced motion). Touch target is at least 48dp.
 */
export default function Button({ label, onPress, variant = 'primary', size = 'medium', disabled, loading, icon, style, accessibilityHint }: Props) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const inactive = disabled || loading;

  const pressIn = () => {
    // The main action feels like a physical button: haptic on touch-down, not on release.
    if (size === 'hero') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (!reduceMotion) scale.value = withTiming(Motion.pressScale, { duration: Motion.pressMs, easing: Easing.bezier(...Motion.easeOut) });
  };
  const pressOut = () => {
    scale.value = withTiming(1, { duration: Motion.releaseMs, easing: Easing.bezier(...Motion.easeOut) });
  };

  return (
    <Animated.View
      style={[
        styles.base,
        size === 'large' && styles.large,
        size === 'hero' && styles.hero,
        { backgroundColor: BACKGROUND[variant] },
        variant === 'outline' && styles.outline,
        variant === 'secondary' && styles.secondary,
        disabled && !loading && styles.disabled,
        animated,
        style,
      ]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={pressIn}
        onPressOut={pressOut}
        disabled={inactive}
        android_ripple={{ color: Colors.ripple }}
        style={[styles.pressable, size === 'large' && styles.pressableLarge, size === 'hero' && styles.pressableHero]}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      >
        {/* The label keeps its space while loading, so the button never changes size. */}
        <View style={[styles.content, loading && styles.invisible]}>
          {icon}
          <Text style={[styles.label, size === 'large' && styles.labelLarge, size === 'hero' && styles.labelHero, { color: FOREGROUND[variant] }]} numberOfLines={1}>
            {label}
          </Text>
        </View>
        {loading && <ActivityIndicator style={StyleSheet.absoluteFill} color={FOREGROUND[variant]} />}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  large: {
    borderRadius: 18,
  },
  hero: {
    borderRadius: 20,
  },
  outline: {
    borderWidth: 1,
    borderColor: Colors.accent,
  },
  secondary: {
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  disabled: {
    opacity: 0.45,
  },
  pressable: {
    minHeight: 48,
    paddingHorizontal: Spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pressableLarge: {
    minHeight: 56,
    paddingHorizontal: Spacing.xl,
  },
  pressableHero: {
    minHeight: 64,
    paddingHorizontal: Spacing.lg,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  invisible: {
    opacity: 0,
  },
  label: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.md,
  },
  labelLarge: {
    fontSize: 18,
  },
  labelHero: {
    fontSize: 19,
  },
});
