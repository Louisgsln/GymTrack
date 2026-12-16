import {
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { radius } from '../theme/radius';
import { spacing } from '../theme/spacing';
import { useTheme } from '../theme/useTheme';
import { panel } from '../theme/surfaces';

const DEFAULT_LINE_WIDTHS: readonly DimensionValue[] = [
  '100%',
  '82%',
  '64%',
  '74%',
];

export interface SkeletonLineProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  tone?: 'soft' | 'raised';
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Cime shimmer-free placeholder bar using `c.soft` or `c.raised` surface tokens.
 */
export function SkeletonLine({
  width = '100%',
  height = 14,
  borderRadius = radius.sm,
  tone = 'raised',
  testID = 'skeleton-line',
  style,
}: SkeletonLineProps) {
  const c = useTheme();
  return (
    <View
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: tone === 'soft' ? c.soft : c.raised,
        },
        style,
      ]}
    />
  );
}

export interface SkeletonCardProps {
  lines?: number;
  showHeader?: boolean;
  compact?: boolean;
  testID?: string;
}

/**
 * Cime card loading placeholder (`c.surface` container with `c.soft`/`c.raised` bars).
 */
export function SkeletonCard({
  lines = 3,
  showHeader = true,
  compact = false,
  testID = 'skeleton-card',
}: SkeletonCardProps) {
  const c = useTheme();
  const safeLines = Math.max(0, Math.min(8, Math.floor(lines)));
  return (
    <View
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.card, compact && styles.cardCompact, panel(c)]}
    >
      {showHeader ? (
        <View style={styles.cardHeader}>
          <SkeletonLine width="46%" height={18} tone="soft" />
          <SkeletonLine width={56} height={14} tone="raised" />
        </View>
      ) : null}
      {Array.from({ length: safeLines }, (_, idx) => (
        <SkeletonLine
          key={idx}
          width={DEFAULT_LINE_WIDTHS[idx % DEFAULT_LINE_WIDTHS.length]}
          height={compact ? 12 : 14}
          tone={idx === 0 && !showHeader ? 'soft' : 'raised'}
        />
      ))}
    </View>
  );
}

export function TabLoadingCards({ label }: { label: string }) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={styles.dashboard}
    >
      <SkeletonCard lines={3} />
      <SkeletonCard lines={5} />
      <SkeletonCard lines={2} />
    </View>
  );
}

export interface SkeletonDashboardProps {
  compact?: boolean;
  label?: string;
  testID?: string;
}

/**
 * Full Cime dashboard loading skeleton mirroring Today's header, hero, nutrition ring,
 * and secondary cards.
 */
export function SkeletonDashboard({
  compact = false,
  label = 'Loading',
  testID = 'skeleton-dashboard',
}: SkeletonDashboardProps) {
  const c = useTheme();
  return (
    <View
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={[styles.dashboard, compact && styles.dashboardCompact]}
    >
      {/* Header placeholder */}
      <View style={styles.headerBlock}>
        <View style={styles.topActionRow}>
          <SkeletonLine width="44%" height={32} borderRadius={10} tone="soft" />
          <View style={styles.circleRow}>
            {[0, 1, 2].map((index) => (
              <SkeletonLine
                key={index}
                width={44}
                height={44}
                borderRadius={radius.md}
                tone="soft"
              />
            ))}
          </View>
        </View>
        <SkeletonLine width="54%" height={14} tone="raised" />
      </View>

      {/* Workout hero placeholder */}
      <View style={[styles.heroCard, panel(c)]}>
        <SkeletonLine
          width="100%"
          height={compact ? 92 : 124}
          borderRadius={16}
          tone="soft"
        />
        <SkeletonLine width="54%" height={20} tone="soft" />
        <SkeletonLine width="78%" height={14} tone="raised" />
        <View style={styles.buttonRow}>
          <SkeletonLine width={148} height={44} borderRadius={14} tone="soft" />
          <SkeletonLine
            width={108}
            height={44}
            borderRadius={14}
            tone="raised"
          />
        </View>
      </View>

      {/* Nutrition ring & macros placeholder */}
      <View style={[styles.card, compact && styles.cardCompact, panel(c)]}>
        <View style={styles.cardHeader}>
          <SkeletonLine width="36%" height={18} tone="soft" />
          <SkeletonLine width={64} height={14} tone="raised" />
        </View>
        <View style={styles.nutritionRow}>
          <View style={styles.nutritionMetrics}>
            <SkeletonLine
              width="58%"
              height={32}
              borderRadius={10}
              tone="soft"
            />
            <SkeletonLine width="72%" height={13} tone="raised" />
            <SkeletonLine width="64%" height={13} tone="raised" />
          </View>
          <SkeletonLine width={92} height={92} borderRadius={46} tone="soft" />
        </View>
        <View style={styles.macroRow}>
          <SkeletonLine width="30%" height={10} tone="raised" />
          <SkeletonLine width="30%" height={10} tone="raised" />
          <SkeletonLine width="30%" height={10} tone="raised" />
        </View>
      </View>

      {/* Secondary cards */}
      <SkeletonCard lines={2} compact={compact} testID="skeleton-hydration" />
      <SkeletonCard lines={2} compact={compact} testID="skeleton-activity" />
    </View>
  );
}

const styles = StyleSheet.create({
  dashboard: {
    gap: spacing.lg,
  },
  dashboardCompact: {
    gap: spacing.sm,
  },
  headerBlock: {
    gap: spacing.sm,
  },
  topActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  circleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroCard: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  cardCompact: {
    padding: 12,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  nutritionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  nutritionMetrics: {
    flex: 1,
    gap: 6,
  },
  macroRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
});
