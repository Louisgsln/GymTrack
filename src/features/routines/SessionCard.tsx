import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';

export type SessionCardProps = {
  compact: boolean;
  days?: string;
  pending: boolean;
  onEdit(): void;
  onOptions(): void;
};

type Props = SessionCardProps & {
  cardId: string;
  title: string;
  caption?: string;
  duration?: string;
  estimate?: string;
  notes?: string;
  photo?: boolean;
  artwork(size: number): ReactNode;
  buttons?: { edit: string; options: string; action: string };
  action: {
    icon: 'plus' | 'play' | 'calendar-days';
    label: string;
    disabled?: boolean;
    onPress(): void;
  };
};

export function SessionCard({
  cardId,
  title,
  caption,
  duration,
  estimate,
  notes,
  days,
  compact,
  pending,
  photo,
  artwork,
  buttons,
  action,
  onEdit,
  onOptions,
}: Props) {
  const t = useTranslation();
  const c = useTheme();
  const size = compact ? 50 : 60;
  const empty = action.icon === 'plus';
  const disabled = pending || !!action.disabled;
  return (
    <View testID={cardId} style={[s.card, { backgroundColor: c.surface }]}>
      <Pressable
        testID={buttons?.edit}
        accessibilityLabel={t('editRoutine')}
        accessibilityValue={{
          text: [title, caption, estimate, days, notes]
            .filter(Boolean)
            .join(' · '),
        }}
        accessibilityRole="button"
        accessibilityState={{ disabled: pending }}
        disabled={pending}
        onPress={onEdit}
        style={({ pressed }) => [
          s.open,
          compact && s.narrow,
          pressed && { opacity: 0.65 },
        ]}
      >
        {photo ? (
          artwork(size)
        ) : (
          <View
            style={[
              s.placeholder,
              { backgroundColor: c.soft, width: size * 1.14, height: size },
            ]}
          >
            {artwork(size)}
          </View>
        )}
        <View style={s.details}>
          <AppText
            style={[s.title, { color: c.text }, compact && s.narrowTitle]}
            numberOfLines={2}
          >
            {title}
          </AppText>
          {!!caption && (
            <AppText style={[s.caption, { color: empty ? c.accent : c.muted }]}>
              {caption}
            </AppText>
          )}
          {(!!duration || !!days) && (
            <View style={s.meta}>
              {!!duration && (
                <View style={s.detail}>
                  <Icon name="timer" size={14} color={c.accent} />
                  <AppText
                    style={[s.value, { color: c.accent }]}
                  >{`≈ ${duration}`}</AppText>
                </View>
              )}
              {!!days && (
                <View style={s.detail}>
                  <Icon name="calendar-days" size={14} color={c.accent} />
                  <AppText style={[s.value, { color: c.accent }]}>
                    {days}
                  </AppText>
                </View>
              )}
            </View>
          )}
          {!!notes?.trim() && (
            <AppText numberOfLines={2} style={[s.caption, { color: c.muted }]}>
              {notes}
            </AppText>
          )}
        </View>
      </Pressable>
      <View style={compact ? s.vertical : s.horizontal}>
        <IconButton
          testID={buttons?.options}
          name="ellipsis"
          color={c.muted}
          label={`${t('routineActions')} · ${title}`}
          disabled={pending}
          onPress={onOptions}
        />
        <Pressable
          testID={buttons?.action}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityValue={{ text: title }}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={action.onPress}
          style={({ pressed }) => [
            s.action,
            {
              backgroundColor: empty ? c.soft : c.primary,
              opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
            },
          ]}
        >
          <Icon
            name={action.icon}
            size={action.icon === 'play' ? 18 : 21}
            color={empty ? c.accent : c.onPrimary}
            filled={action.icon === 'play'}
          />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 13,
    borderRadius: 22,
  },
  open: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingLeft: 13,
    gap: 12,
  },
  narrow: { paddingLeft: 11, paddingRight: 5, gap: 10 },
  narrowTitle: { fontSize: 17, lineHeight: 21 },
  vertical: { paddingBottom: 8 },
  horizontal: { flexDirection: 'row' },
  details: { flex: 1, gap: 4 },
  title: {
    fontWeight: '800',
    fontSize: 18,
    lineHeight: 23,
    letterSpacing: -0.55,
  },
  caption: { fontWeight: '500', fontSize: 13, lineHeight: 18 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 },
  detail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  value: { flexShrink: 1, fontSize: 13, fontWeight: '700', lineHeight: 17 },
  placeholder: {
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
