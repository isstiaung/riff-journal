import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { Colors, Fonts } from '../constants/theme';
import { pitchClass, type Note } from '../../../shared/shapes';

// A stretch of the neck, laid out like tab: high e on top, low E at the bottom. Quiet dots are the
// notes of the exercise, the amber ones are what to play now, the ring is what comes next.

const W = 340;
const LEFT = 44; // string names, then open strings just left of the nut
const RIGHT = 8;
const TOP = 14;
const ROW = 24;
const H = TOP + ROW * 5 + 34;
const STRING_LABELS = ['e', 'B', 'G', 'D', 'A', 'E'];
const key = ([s, f]: Note) => `${s}/${f}`;

interface Props {
  /** Every note the exercise uses: sets the stretch of neck and the quiet dots */
  notes: Note[];
  now?: Note[];
  next?: Note[];
  /** Pitch class of the scale's home note, marked with a square */
  root?: number;
}

export default memo(function Fretboard({ notes, now = [], next = [], root }: Props) {
  const { first, count, ghosts } = useMemo(() => {
    const fretted = notes.map(([, f]) => f).filter((f) => f > 0);
    const lo = fretted.length ? Math.min(...fretted) : 1;
    const hi = fretted.length ? Math.max(...fretted) : 4;
    const firstFret = lo <= 3 ? 1 : lo;
    return {
      first: firstFret,
      count: Math.max(4, hi - firstFret + 1),
      ghosts: [...new Map(notes.map((n) => [key(n), n])).values()],
    };
  }, [notes]);

  const col = (W - LEFT - RIGHT) / count;
  const x = (fret: number) => (fret === 0 ? LEFT - 13 : LEFT + (fret - first + 0.5) * col);
  const y = (string: number) => TOP + (string - 1) * ROW;
  const nowKeys = new Set(now.map(key));

  return (
    <View style={styles.box} importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        {STRING_LABELS.map((label, i) => (
          <SvgText key={label + i} x={9} y={y(i + 1) + 4.5} fill={Colors.textMuted} fontFamily={Fonts.bodyBold} fontSize={13} textAnchor="middle">
            {label}
          </SvgText>
        ))}
        {STRING_LABELS.map((_, i) => (
          <Line key={i} x1={LEFT} x2={W - RIGHT} y1={y(i + 1)} y2={y(i + 1)} stroke={Colors.textMuted} strokeWidth={0.8 + i * 0.25} />
        ))}
        {Array.from({ length: count + 1 }, (_, i) => (
          <Line key={i} x1={LEFT + i * col} x2={LEFT + i * col} y1={y(1)} y2={y(6)} stroke={i === 0 && first === 1 ? Colors.text : Colors.surfaceLight} strokeWidth={i === 0 && first === 1 ? 4 : 2} />
        ))}
        {Array.from({ length: count }, (_, i) => (
          <SvgText key={i} x={LEFT + (i + 0.5) * col} y={H - 6} fill={Colors.textSecondary} fontFamily={Fonts.bodyBold} fontSize={13} textAnchor="middle">
            {first + i}
          </SvgText>
        ))}
        {ghosts.map((n) =>
          root !== undefined && pitchClass(n) === root ? (
            <Rect key={key(n)} x={x(n[1]) - 6.5} y={y(n[0]) - 6.5} width={13} height={13} rx={2.5} fill={Colors.textSecondary} />
          ) : (
            <Circle key={key(n)} cx={x(n[1])} cy={y(n[0])} r={6.5} fill={Colors.surfaceLight} stroke={Colors.textMuted} strokeWidth={1} />
          )
        )}
        {next.filter((n) => !nowKeys.has(key(n))).map((n, i) => (
          <Circle key={`x${i}`} cx={x(n[1])} cy={y(n[0])} r={10} fill="none" stroke={Colors.accent} strokeWidth={2} />
        ))}
        {now.map((n, i) => (
          <Circle key={`n${i}`} cx={x(n[1])} cy={y(n[0])} r={11} fill={Colors.accent} />
        ))}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  box: {
    alignSelf: 'stretch',
    aspectRatio: W / H,
  },
});
