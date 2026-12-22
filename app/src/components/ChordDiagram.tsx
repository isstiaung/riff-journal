import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { Colors, Fonts, Type } from '../constants/theme';
import { CHORDS } from '../../../shared/shapes';

// A chord box, drawn the way chord books do: low E on the left, the nut at the top, finger numbers in
// the dots (1 index to 4 little finger), × for strings you don't play and ○ for open ones.

const W = 120;
const H = 142;
const LEFT = 20;
const TOP = 26;
const COL = 16;
const ROW = 27;
const ROWS = 4;
const DOT = 7.6;

export default memo(function ChordDiagram({ name, width, showName = true }: { name: string; width: number; showName?: boolean }) {
  const shape = CHORDS[name];
  if (!shape) return null;
  const fretted = shape.frets.filter((f): f is number => !!f);
  const base = Math.max(...fretted) <= ROWS ? 1 : Math.min(...fretted);
  const x = (i: number) => LEFT + i * COL;
  const y = (fret: number) => TOP + (fret - base + 0.5) * ROW;
  const { barre } = shape;
  return (
    <View style={styles.box} accessible accessibilityLabel={`${name} chord diagram`}>
      {showName && <Text style={styles.name} numberOfLines={1}>{name}</Text>}
      <Svg width={width} height={(width * H) / W} viewBox={`0 0 ${W} ${H}`}>
        {Array.from({ length: ROWS + 1 }, (_, i) => (
          <Line key={`f${i}`} x1={x(0)} x2={x(5)} y1={TOP + i * ROW} y2={TOP + i * ROW} stroke={i === 0 && base === 1 ? Colors.text : Colors.textMuted} strokeWidth={i === 0 && base === 1 ? 4 : 1} />
        ))}
        {Array.from({ length: 6 }, (_, i) => (
          <Line key={`s${i}`} x1={x(i)} x2={x(i)} y1={TOP} y2={TOP + ROWS * ROW} stroke={Colors.textMuted} strokeWidth={1.8 - i * 0.18} />
        ))}
        {base > 1 && (
          <SvgText x={x(0) - 9} y={y(base) + 4.5} fill={Colors.text} fontFamily={Fonts.bodyBold} fontSize={13} textAnchor="end">
            {base}
          </SvgText>
        )}
        {barre && (
          <Rect x={x(6 - barre.from) - DOT} y={y(barre.fret) - DOT} width={(barre.from - barre.to) * COL + DOT * 2} height={DOT * 2} rx={DOT} fill={Colors.text} />
        )}
        {shape.frets.map((fret, i) => {
          if (fret === null) {
            return (
              <SvgText key={i} x={x(i)} y={TOP - 9} fill={Colors.textMuted} fontFamily={Fonts.bodyBold} fontSize={13} textAnchor="middle">
                ×
              </SvgText>
            );
          }
          if (fret === 0) return <Circle key={i} cx={x(i)} cy={TOP - 13} r={4} stroke={Colors.textSecondary} strokeWidth={1.5} fill="none" />;
          return <Circle key={i} cx={x(i)} cy={y(fret)} r={DOT} fill={Colors.text} />;
        })}
        {shape.frets.map((fret, i) =>
          fret ? (
            <SvgText key={`n${i}`} x={x(i)} y={y(fret) + 4} fill={Colors.background} fontFamily={Fonts.bodyBold} fontSize={11.5} textAnchor="middle">
              {shape.fingers[i]}
            </SvgText>
          ) : null
        )}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
  },
  name: {
    ...Type.heading,
  },
});
