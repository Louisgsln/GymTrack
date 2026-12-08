import type { PropsWithChildren } from 'react';
import { Image, View } from 'react-native';
import gym from '../../assets/images/gym.jpg';
import athlete from '../../assets/images/training-editorial.jpg';
import { useTheme } from '../theme/useTheme';
import { AppText } from './AppText';

export function WorkoutHero({
  eyebrow,
  title,
  children,
  training = false,
}: {
  eyebrow?: string;
  title: string;
  training?: boolean;
} & PropsWithChildren) {
  const c = useTheme();
  return (
    <View
      style={{
        borderRadius: 22,
        backgroundColor: c.surface,
        overflow: 'hidden',
      }}
    >
      <Image
        source={training ? athlete : gym}
        accessible={false}
        resizeMode="cover"
        style={{ width: '100%', height: training ? 196 : 132 }}
      />
      <View style={{ padding: 18, gap: 12 }}>
        {eyebrow && (
          <AppText style={{ color: c.accent, fontSize: 13, fontWeight: '600' }}>
            {eyebrow}
          </AppText>
        )}
        <AppText
          accessibilityRole="header"
          style={{
            fontWeight: '700',
            fontSize: 25,
            lineHeight: 30,
            letterSpacing: -0.8,
            color: c.text,
          }}
        >
          {title}
        </AppText>
        {children}
      </View>
    </View>
  );
}
