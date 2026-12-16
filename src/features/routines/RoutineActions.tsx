import type { PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { RunningArt } from '../running/RunningArt';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import type { IconName } from '../../theme/icons';
import { panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { PlannerArt } from './PlannerArt';

export function RoutineAction({
  label,
  title,
  icon,
  secondary = false,
  stacked = false,
  plain = false,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  title?: string;
  icon?: IconName;
  secondary?: boolean;
  stacked?: boolean;
  plain?: boolean;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const c = useTheme();
  const color = secondary ? c.accent : c.onPrimary;
  return (
    <Pressable
      testID={testID}
      accessibilityLabel={label}
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        s.action,
        !stacked && s.split,
        {
          backgroundColor: plain
            ? 'transparent'
            : secondary
              ? c.soft
              : c.primary,
          opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        },
      ]}
    >
      {icon && <Icon name={icon} color={color} size={20} />}
      <Text style={[s.actionTitle, { color }]}>{title ?? label}</Text>
    </Pressable>
  );
}

const glow = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 236" preserveAspectRatio="none">
 <defs><radialGradient id="glow"><stop stop-color="#007FC9" stop-opacity=".46"/><stop offset="1" stop-color="#007FC9" stop-opacity="0"/></radialGradient></defs>
 <ellipse cx="180" cy="85" rx="196" ry="132" fill="url(#glow)"/>
</svg>`;

export function RoutineActions({
  empty,
  compact,
  inFolder,
  disabled,
  onCreate,
  onImport,
}: {
  empty: boolean;
  compact: boolean;
  inFolder: boolean;
  disabled: boolean;
  onCreate: () => void;
  onImport: () => void;
}) {
  const locale = usePreferences((s) => s.locale);
  const t = useTranslation();
  const actions = (
    <View style={empty ? s.stack : s.row}>
      <RoutineAction
        stacked={empty}
        testID="routine-create-open"
        label={t('createRoutine')}
        title={
          !empty && compact
            ? tMineral(locale, 'mineral.train.create')
            : undefined
        }
        icon="plus"
        onPress={onCreate}
        disabled={disabled}
      />
      <RoutineAction
        stacked={empty}
        secondary
        plain={empty}
        label={t('importRoutine')}
        title={empty ? undefined : tMineral(locale, 'mineral.train.import')}
        icon="download"
        onPress={onImport}
        disabled={disabled}
      />
    </View>
  );
  return empty ? (
    <EmptyRoutineLibrary inFolder={inFolder}>{actions}</EmptyRoutineLibrary>
  ) : (
    actions
  );
}

export function EmptyRoutineLibrary({
  running = false,
  inFolder = false,
  children,
}: PropsWithChildren<{ running?: boolean; inFolder?: boolean }>) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const fr = locale === 'fr';
  const title = running
    ? fr
      ? 'Votre première sortie'
      : 'Your first run'
    : tMineral(
        locale,
        inFolder ? 'mineral.train.emptyFolder' : 'mineral.train.emptyTitle',
      );
  const copy = running
    ? fr
      ? 'Choisissez une distance, une durée ou un fractionné, puis les jours de course.'
      : 'Set a distance, duration or intervals, then choose your running days.'
    : tMineral(
        locale,
        inFolder ? 'mineral.train.emptyFolderCopy' : 'mineral.train.emptyCopy',
      );
  return (
    <View style={[s.empty, panel(c)]}>
      <View style={s.glow} pointerEvents="none">
        <SvgXml xml={glow} width="100%" height="100%" accessible={false} />
      </View>
      <View style={[s.intro, !children && s.standalone]}>
        {running ? (
          <View style={s.art}>
            <RunningArt />
          </View>
        ) : (
          <PlannerArt size={children ? 164 : 128} />
        )}
        <Text style={[s.heading, { color: c.text }]}>{title}</Text>
        <Text style={[s.copy, { color: c.muted }]}>{copy}</Text>
      </View>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  split: { flexGrow: 1, flexShrink: 1 },
  action: {
    minHeight: 48,
    gap: 7,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  actionTitle: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
  empty: {
    overflow: 'hidden',
    paddingHorizontal: 19,
    paddingTop: 20,
    paddingBottom: 12,
    gap: 24,
  },
  glow: { position: 'absolute', height: 236, left: 0, right: 0, top: 0 },
  intro: { alignItems: 'center', gap: 9 },
  heading: {
    fontSize: 24,
    letterSpacing: -0.8,
    fontWeight: '800',
    textAlign: 'center',
  },
  copy: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 290 },
  row: { flexDirection: 'row', gap: 10 },
  standalone: { paddingBottom: 16 },
  art: { width: 128, height: 128 },
  stack: { gap: 6 },
});
