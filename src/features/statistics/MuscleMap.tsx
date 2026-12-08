import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { Label } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import figures from './anatomy.json';
import type { MuscleRole, MuscleRow } from './muscles';

export function MuscleMap({
  rows,
  role,
  locale,
  onSelect,
}: {
  rows: MuscleRow[];
  role: MuscleRole;
  locale: 'fr' | 'en';
  onSelect: (muscle: string) => void;
}) {
  const c = useTheme();
  const counts = new Map(rows.map((row) => [row.muscle, row[role].sets]));
  const maximum = Math.max(1, ...counts.values());
  return (
    <View
      style={{
        backgroundColor: c.raised,
        borderRadius: 12,
        paddingVertical: 12,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-evenly' }}>
        {(['front', 'back'] as const).map((face) => (
          <View key={face} style={{ alignItems: 'center', gap: 4 }}>
            <Svg
              viewBox="0 0 118 236"
              width={104}
              height={208}
              accessible={false}
            >
              <Path
                d={figures[face].outline}
                fill={c.raised}
                stroke={c.border}
              />
              {figures[face].muscles.map((muscle) => {
                const count = counts.get(muscle.id) ?? 0;
                return (
                  <G
                    key={muscle.id}
                    onPress={() => onSelect(muscle.id)}
                    fill={count ? c.accent : c.border}
                    fillOpacity={count ? 0.4 + (0.6 * count) / maximum : 1}
                    stroke={c.surface}
                    strokeWidth={0.8}
                  >
                    {muscle.paths.map((path, i) => (
                      <Path
                        key={i}
                        d={path.d}
                        transform={
                          'transform' in path ? path.transform : undefined
                        }
                      />
                    ))}
                  </G>
                );
              })}
            </Svg>
            <Label muted>
              {face === 'front'
                ? locale === 'fr'
                  ? 'Face'
                  : 'Front'
                : locale === 'fr'
                  ? 'Dos'
                  : 'Back'}
            </Label>
          </View>
        ))}
      </View>
    </View>
  );
}
