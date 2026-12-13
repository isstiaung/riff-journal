import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DATASET_LABELS } from '../../../shared/fixtures';
import { getDevData, restoreDevData, setDevData, subscribeToDevData, type DevDataChoice } from './devData';

const CHOICES: DevDataChoice[] = ['live', 'demo', 'worst', 'empty', 'one', 'huge'];
const label = (c: DevDataChoice) => (c === 'live' ? 'Live' : DATASET_LABELS[c]);

/**
 * Dev-only (rendered when __DEV__): a small pill at the top right, out of the way of every
 * screen's content. Tap to open the segments; the choice is kept across reloads.
 */
export default function DevDataToggle() {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(getDevData());

  useEffect(() => {
    const unsubscribe = subscribeToDevData(() => setCurrent(getDevData()));
    restoreDevData();
    return unsubscribe;
  }, []);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 4 }]}>
      {open ? (
        <View style={styles.track}>
          {CHOICES.map((c) => (
            <Pressable
              key={c}
              onPress={() => {
                setDevData(c);
                setOpen(false);
              }}
              style={[styles.segment, c === current && styles.active]}
            >
              <Text style={[styles.text, c === current && styles.activeText]}>{label(c)}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Pressable onPress={() => setOpen(true)} style={[styles.track, styles.segment]} hitSlop={8}>
          <Text style={styles.text}>Data: {label(current)}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    right: 8,
    left: 8,
    alignItems: 'flex-end',
  },
  track: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 2,
    padding: 3,
    backgroundColor: '#d4d4d4',
    borderRadius: 16,
  },
  segment: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 13,
  },
  active: {
    backgroundColor: '#ffffff',
  },
  text: {
    fontSize: 11,
    color: '#333333',
  },
  activeText: {
    color: '#000000',
  },
});
