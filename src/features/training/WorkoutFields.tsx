import { type ComponentRef, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { fontFace } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export function WorkoutFields({
  title,
  notes,
  invalidTitle,
  inSheet = false,
}: {
  title: TextInputProps;
  notes: TextInputProps;
  invalidTitle: boolean;
  inSheet?: boolean;
}) {
  const c = useTheme();
  const t = useTranslation();
  const titleRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState<'title' | 'notes' | null>(null);
  return (
    <View
      style={[
        s.panel,
        {
          backgroundColor: inSheet ? c.raised : c.surface,
          borderColor: invalidTitle
            ? c.danger
            : focused
              ? c.accent
              : 'transparent',
        },
      ]}
    >
      <AppText style={[s.caption, { color: c.accent }]}>
        {t('workoutTitle')}
      </AppText>
      <View style={s.row}>
        <TextInput
          accessibilityLabel={t(
            inSheet ? 'workoutTitle' : 'summaryWorkoutTitle',
          )}
          ref={titleRef}
          maxLength={160}
          placeholder={t('workoutTitle')}
          placeholderTextColor={c.muted}
          selectionColor={c.accent}
          returnKeyType="done"
          {...title}
          onFocus={() => setFocused('title')}
          onBlur={(e) => {
            setFocused(null);
            title.onBlur?.(e);
          }}
          style={[s.title, { color: c.text }]}
        />
        <Pressable
          accessible={false}
          disabled={title.editable === false}
          onPress={() => titleRef.current?.focus()}
          style={s.edit}
        >
          <Icon name="pencil" color={c.accent} size={17} />
        </Pressable>
      </View>
      {invalidTitle && (
        <AppText
          accessibilityRole="alert"
          style={[s.error, { color: c.danger }]}
        >
          {t('summaryTitleRequired')}
        </AppText>
      )}
      <View style={[s.row, s.notes, { borderColor: c.border }]}>
        <View style={s.noteIcon}>
          <Icon name="notebook" size={18} color={c.accent} />
        </View>
        <TextInput
          accessibilityLabel={t(inSheet ? 'notes' : 'summaryNotes')}
          placeholder={t('addExerciseNote')}
          placeholderTextColor={c.muted}
          selectionColor={c.accent}
          maxLength={10000}
          multiline
          numberOfLines={
            focused === 'notes' || notes.value || notes.defaultValue
              ? undefined
              : 1
          }
          {...notes}
          onFocus={() => setFocused('notes')}
          onBlur={(e) => {
            setFocused(null);
            notes.onBlur?.(e);
          }}
          style={[s.noteText, { color: c.text }]}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  panel: {
    paddingHorizontal: 15,
    paddingTop: 13,
    paddingBottom: 4,
    borderRadius: 22,
    borderWidth: 1,
  },
  row: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  caption: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  title: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    fontSize: 22,
    letterSpacing: -0.8,
    fontFamily: fontFace('800'),
    padding: 0,
  },
  edit: {
    width: 44,
    height: 44,
    marginRight: -10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notes: {
    alignItems: 'flex-start',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
  },
  noteIcon: { height: 46, justifyContent: 'center' },
  noteText: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    maxHeight: 145,
    paddingHorizontal: 0,
    paddingVertical: 13,
    textAlignVertical: 'top',
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fontFace('500'),
  },
  error: { fontSize: 13, paddingBottom: 6 },
});
