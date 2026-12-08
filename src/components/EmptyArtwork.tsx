import type { PropsWithChildren } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTheme } from '../theme/useTheme';
import { palettes } from '../theme/colors';
import artwork from './emptyArtwork.json';

export function EmptyArtwork({
  kind,
  children,
}: PropsWithChildren<{ kind: keyof typeof artwork }>) {
  const colors = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}>
      <SvgXml
        xml={artwork[kind][colors === palettes.dark ? 'dark' : 'light']}
        accessible={false}
        width={82}
        height={60}
      />
      {children}
    </View>
  );
}
