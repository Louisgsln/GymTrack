import type { PropsWithChildren } from 'react';
import { Image, View } from 'react-native';
import gym from '../../assets/images/gym.jpg';
import { useTheme } from '../theme/useTheme';
import { AppText } from './AppText';

export function WorkoutHero({
  eyebrow,
  title,
  children,
}: { eyebrow?: string; title: string } & PropsWithChildren) {
  const c = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        borderRadius: 12,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.border,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: '64%',
          minHeight: 148,
          padding: 14,
          gap: 9,
          justifyContent: 'center',
        }}
      >
        {eyebrow && (
          <AppText style={{ color: c.muted, fontWeight: '600', fontSize: 12 }}>
            {eyebrow}
          </AppText>
        )}
        <AppText
          accessibilityRole="header"
          style={{
            color: c.text,
            fontSize: 23,
            lineHeight: 28,
            fontWeight: '700',
            letterSpacing: -0.6,
          }}
        >
          {title}
        </AppText>
        {children}
      </View>
      <Image
        source={gym}
        accessible={false}
        resizeMode="cover"
        style={{ width: '36%', height: '100%' }}
      />
    </View>
  );
}
