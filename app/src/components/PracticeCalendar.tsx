import { memo, useMemo } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { buildCalendar } from '../../../shared/calendar';
import { Colors, FontSize, Spacing } from '../constants/theme';
import { formatCount } from '../utils/format';

const CELL = 14;
const GAP = 4;
const MIN_WEEKS = 8;
const MAX_WEEKS = 20;

interface Props {
  riffs: { recordedAt: string }[];
  /** Horizontal space taken by the screen's padding, to size the grid without measuring. */
  horizontalInset: number;
}

/**
 * GitHub-style grid of practice days (IST), Monday at the top, this week on the right. The number
 * of weeks comes from the window width, so the grid has its final size on the first frame.
 */
function PracticeCalendar({ riffs, horizontalInset }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const weeks = Math.max(MIN_WEEKS, Math.min(MAX_WEEKS, Math.floor((width - horizontalInset + GAP) / (CELL + GAP))));
  const calendar = useMemo(() => buildCalendar(riffs, { weeks }), [riffs, weeks]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Last {weeks} weeks</Text>
        <Text style={styles.summary}>
          {formatCount(calendar.activeDays)} of {formatCount(calendar.elapsedDays)} days
        </Text>
      </View>
      <View
        style={styles.grid}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Practice calendar: you recorded on ${calendar.activeDays} of the last ${calendar.elapsedDays} days`}
      >
        {calendar.weeks.map((column) => (
          <View key={column[0].day} style={styles.column}>
            {column.map((d) => (
              <View
                key={d.day}
                style={[
                  styles.cell,
                  { backgroundColor: d.isFuture ? 'transparent' : Colors.calendar[d.level] },
                  d.isToday && styles.today,
                ]}
              />
            ))}
          </View>
        ))}
      </View>
      {fontScale <= 1.3 && (
        <View style={styles.legend} importantForAccessibility="no-hide-descendants">
          <Text style={styles.legendText}>Less</Text>
          {Colors.calendar.map((c) => (
            <View key={c} style={[styles.legendCell, { backgroundColor: c }]} />
          ))}
          <Text style={styles.legendText}>More</Text>
        </View>
      )}
    </View>
  );
}

export default memo(PracticeCalendar);

const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  title: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  summary: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  grid: {
    flexDirection: 'row',
    gap: GAP,
    alignSelf: 'center',
  },
  column: {
    gap: GAP,
  },
  cell: {
    width: CELL,
    height: CELL,
    borderRadius: 3,
  },
  today: {
    borderWidth: 2,
    borderColor: Colors.text,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: Spacing.sm,
  },
  legendText: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
  legendCell: {
    width: 10,
    height: 10,
    borderRadius: 2,
  },
});
