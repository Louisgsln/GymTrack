import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { CircleAction } from '../../components/mobile';
import { tMineral } from '../../i18n/mineralCopy';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';

export function backFromPlan() {
  if (router.canGoBack()) router.back();
  else router.navigate('/train');
}

export function PlanningHeader({
  title,
  onBack,
  disabled = false,
  children,
}: {
  title: string;
  onBack?: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  return (
    <View style={styles.header}>
      {onBack && (
        <CircleAction
          icon="arrow-left"
          label={tMineral(locale, 'mineral.common.back')}
          disabled={disabled}
          onPress={onBack}
        />
      )}
      <AppText
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[
          styles.title,
          !!onBack && title.length > 12 && { fontSize: 21 },
          { color: c.text },
        ]}
      >
        {title}
      </AppText>
      {children}
    </View>
  );
}
const styles = StyleSheet.create({
  header: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  title: { fontSize: 26, letterSpacing: -1, fontWeight: '800', flex: 1 },
});
