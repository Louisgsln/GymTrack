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
}: {
  title: TextInputProps;
  notes: TextInputProps;
  invalidTitle: boolean;
}) {
  return (
    <View style={s.sheetFields}>
      <WorkoutName title={title} invalidTitle={invalidTitle} inSheet />
      <WorkoutNotes notes={notes} inSheet />
    </View>
  );
}

export function WorkoutName({
  title,
  invalidTitle,
  inSheet = false,
}: {
  title: TextInputProps;
  invalidTitle: boolean;
  inSheet?: boolean;
}) {
  const c = useTheme();
  const t = useTranslation();
  const titleRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const color = inSheet ? c.text : '#FFFFFF';
  const accent = inSheet ? c.accent : '#70E8FF';
  return (
    <>
      <View style={[s.row, inSheet && s.nameRow]}>
        {inSheet && (
          <View style={[s.workoutIcon, { backgroundColor: c.soft }]}>
            <Icon name="dumbbell" size={22} color={c.accent} />
          </View>
        )}
        <TextInput
          accessibilityLabel={t(
            inSheet ? 'workoutTitle' : 'summaryWorkoutTitle',
          )}
          ref={titleRef}
          maxLength={160}
          placeholder={t('workoutTitle')}
          placeholderTextColor={inSheet ? c.muted : accent}
          selectionColor={accent + '40'}
          cursorColor={accent}
          returnKeyType="done"
          {...title}
          onFocus={() => setFocused(true)}
          onBlur={(e) => {
            setFocused(false);
            title.onBlur?.(e);
          }}
          style={[
            s.title,
            inSheet ? s.sheetTitle : s.heroTitle,
            {
              color,
              borderBottomColor: invalidTitle
                ? inSheet
                  ? c.danger
                  : '#FFD2DC'
                : focused
                  ? accent
                  : 'transparent',
            },
          ]}
        />
        <Pressable
          accessible={false}
          disabled={title.editable === false}
          onPress={() => titleRef.current?.focus()}
          style={s.edit}
        >
          <Icon name="pencil" color={accent} size={16} />
        </Pressable>
      </View>
      {invalidTitle && (
        <AppText
          accessibilityRole="alert"
          style={[s.error, { color: inSheet ? c.danger : '#FFE2E9' }]}
        >
          {t('summaryTitleRequired')}
        </AppText>
      )}
    </>
  );
}

export function WorkoutNotes({
  notes,
  inSheet = false,
}: {
  notes: TextInputProps;
  inSheet?: boolean;
}) {
  const c = useTheme();
  const t = useTranslation();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        s.row,
        inSheet
          ? [
              s.sheetNotes,
              {
                backgroundColor: c.raised,
                borderColor: focused ? c.accent : 'transparent',
              },
            ]
          : [s.notes, { borderColor: focused ? c.accent : c.border }],
      ]}
    >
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
          focused || notes.value || notes.defaultValue ? undefined : 1
        }
        {...notes}
        onFocus={() => setFocused(true)}
        onBlur={(e) => {
          setFocused(false);
          notes.onBlur?.(e);
        }}
        style={[s.noteText, { color: c.text }]}
      />
    </View>
  );
}

const s = StyleSheet.create({
  sheetFields: { gap: 12, paddingTop: 2 },
  nameRow: { gap: 12, paddingRight: 6 },
  workoutIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
  },
  sheetTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 19,
    letterSpacing: -0.5,
    fontFamily: fontFace('700'),
  },
  sheetNotes: {
    alignItems: 'flex-start',
    paddingHorizontal: 13,
    paddingVertical: 2,
    borderRadius: 16,
    borderWidth: 1,
  },
  heroTitle: {
    fontSize: 17,
    letterSpacing: -0.5,
    fontFamily: fontFace('700'),
    flexShrink: 1,
    minWidth: 0,
  },
  row: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  title: { minHeight: 44, padding: 0, borderBottomWidth: 1 },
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
    paddingTop: 3,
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
