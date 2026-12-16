import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { APP_NAME } from '../../constants/brand';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import {
  WorkoutStoryArt,
  type ArtworkHandle,
  type StoryVariant,
  type WorkoutStoryData,
} from './WorkoutStoryArt';
import {
  findSticker,
  storyVariants,
  storyDescription,
} from './workoutStickers';

export interface StoryOptions {
  variant: StoryVariant;
  darkText: boolean;
}

interface Props {
  data: WorkoutStoryData;
  pending: boolean;
  message?: string;
  saved: boolean;
  options: StoryOptions;
  onChange(changes: Partial<StoryOptions>): void;
  onExport(action: 'save' | 'share', render: () => Promise<string>): void;
}

// This background only demonstrates transparency, outside the exported SVG.
const squares = Array.from({ length: 16 }, (_, y) =>
  Array.from(
    { length: 12 },
    (_, x) => 'M' + (x * 40 + (y % 2) * 20) + ' ' + y * 20 + 'h20v20h-20z',
  ).join(''),
).join('');
const backdrop = `<svg viewBox="0 0 480 320" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="sky" x1="0%" y1="0%" x2="95%" y2="100%">
      <stop offset="0" stop-color="#061A2A"/><stop offset="0.56" stop-color="#0B334B"/><stop offset="1" stop-color="#124F6F"/>
    </linearGradient>
  </defs>
  <rect width="480" height="320" fill="url(#sky)"/>
  <path d="${squares}" fill="#E8FBFF" fill-opacity="0.031"/>
</svg>`;

export function WorkoutStoryEditor({
  data,
  pending,
  message,
  saved,
  options,
  onChange,
  onExport,
}: Props) {
  const c = useTheme();
  const t = useTranslation();
  const art = useRef<ArtworkHandle>(null);
  const { variant, darkText } = options;
  const darkInk = darkText && variant !== 'ticket';
  const current = findSticker(variant);
  const label = current
    ? t(current.label)
    : variant === 'cime'
      ? APP_NAME
      : t(variant === 'ticket' ? 'storyTicket' : 'storyMinimal');
  const index = storyVariants.indexOf(variant);
  const count = storyVariants.length;
  const number = String(index + 1).padStart(2, '0') + ' / ' + count;
  const arrow = (step: -1 | 1) => {
    const previous = step === -1;
    const target = storyVariants[(index + step + count) % count]!;
    return (
      <Pressable
        testID={previous ? 'story-previous' : 'story-next'}
        accessibilityRole="button"
        accessibilityLabel={t(
          previous ? 'storyPreviousDesign' : 'storyNextDesign',
        )}
        accessibilityState={{ disabled: pending }}
        disabled={pending}
        onPress={() => onChange({ variant: target })}
        hitSlop={{ top: 10, bottom: 10 }}
        style={({ pressed }) => [
          styles.arrow,
          { opacity: pending ? 0.45 : pressed ? 0.68 : 1 },
        ]}
      >
        <View style={[styles.arrowFace, previous && styles.previous]}>
          <Icon name="chevron-right" color="#061A2A" size={23} />
        </View>
      </Pressable>
    );
  };
  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.stage}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <SvgXml
              xml={backdrop}
              width="100%"
              height="100%"
              accessible={false}
            />
          </View>
          {darkInk && (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.light]}
            />
          )}
          {variant === 'ticket' ? (
            <AppText style={styles.png}>{t('storyTransparent')}</AppText>
          ) : (
            <View style={styles.tones}>
              {([false, true] as const).map((ink) => {
                const title = t(ink ? 'stickerInk' : 'stickerSnow');
                const selected = ink === darkInk;
                return (
                  <Pressable
                    key={title}
                    accessibilityRole="button"
                    accessibilityLabel={ink ? t('storyInk') : title}
                    accessibilityState={{ selected, disabled: pending }}
                    disabled={pending}
                    onPress={() => onChange({ darkText: ink })}
                    hitSlop={{ top: 5, bottom: 5 }}
                    style={[styles.tone, selected && styles.activeTone]}
                  >
                    <View
                      style={[
                        styles.swatch,
                        { backgroundColor: ink ? '#061A2A' : '#E8FBFF' },
                      ]}
                    />
                    <AppText
                      style={[
                        styles.small,
                        { color: selected ? '#061A2A' : '#E8FBFF' },
                      ]}
                    >
                      {title}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          )}
          <View style={styles.carousel}>
            {arrow(-1)}
            <View
              style={styles.preview}
              accessible
              accessibilityRole="image"
              accessibilityLabel={storyDescription(variant, data)}
            >
              <WorkoutStoryArt
                ref={art}
                variant={variant}
                darkInk={darkInk}
                data={data}
              />
            </View>
            {arrow(1)}
          </View>
        </View>
        <View
          style={styles.design}
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={label + ', ' + number}
        >
          <AppText
            style={[
              styles.number,
              { backgroundColor: c.soft, color: c.accent },
            ]}
          >
            {number}
          </AppText>
          <AppText style={[styles.designName, { color: c.text }]}>
            {label}
          </AppText>
        </View>
      </ScrollView>
      <AppText
        accessibilityLiveRegion="polite"
        style={[
          styles.tip,
          { color: saved ? c.success : message ? c.danger : c.muted },
        ]}
      >
        {message ?? t('stickerTip')}
      </AppText>
      <View style={styles.row}>
        {(['save', 'share'] as const).map((action) => {
          const save = action === 'save';
          const title = t(save ? 'storySave' : 'storyShare');
          const color = save ? c.accent : c.onPrimary;
          return (
            <Pressable
              key={action}
              accessibilityRole="button"
              accessibilityLabel={title}
              disabled={pending}
              accessibilityState={{ disabled: pending, busy: pending }}
              onPress={() => {
                const current = art.current;
                if (current) onExport(action, current.png);
              }}
              style={({ pressed }) => [
                styles.action,
                {
                  backgroundColor: save ? c.soft : c.primary,
                  opacity: pending ? 0.5 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <Icon
                name={save ? (saved ? 'check' : 'download') : 'share-2'}
                size={18}
                color={color}
              />
              <AppText style={[styles.actionText, { color }]}>{title}</AppText>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: 10 },
  design: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 34,
  },
  designName: { fontWeight: '800', fontSize: 16 },
  number: {
    textAlign: 'center',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 14,
    fontSize: 13,
    fontWeight: '800',
  },
  carousel: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  preview: { flex: 1, minWidth: 0, height: 220 },
  arrow: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowFace: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E8FBFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previous: { transform: [{ rotate: '180deg' }] },
  swatch: {
    height: 12,
    width: 12,
    borderRadius: 6,
    borderColor: '#90B4C4',
    borderWidth: 1,
  },
  stage: {
    backgroundColor: '#0B334B',
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    padding: 8,
    gap: 4,
  },
  png: { fontSize: 12, fontWeight: '700', color: '#E8FBFF', lineHeight: 38 },
  light: { backgroundColor: 'rgba(232,251,255,0.92)' },
  tones: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(6,26,42,0.72)',
    padding: 3,
    borderRadius: 18,
  },
  tone: {
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 32,
    borderRadius: 16,
    justifyContent: 'center',
  },
  activeTone: { backgroundColor: '#E8FBFF' },
  small: { fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
  tip: { textAlign: 'center', fontSize: 12, lineHeight: 17, fontWeight: '500' },
  action: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 8,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  actionText: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
});
