import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderedText } from './helpers/renderedText';
import {
  stickers,
  storyDescription,
} from '../src/features/history/workoutStickers';
import type { WorkoutStoryData } from '../src/features/history/workoutStickerData';
import {
  WorkoutStoryArt,
  type ArtworkHandle,
} from '../src/features/history/WorkoutStoryArt';

const platform = vi.hoisted(() => ({ OS: 'android' }));
vi.mock('react-native', () => ({
  Platform: platform,
  PixelRatio: { get: () => 3 },
}));
vi.mock('react-native-svg', () => ({
  default: 'Svg',
  Image: 'Image',
  SvgXml: 'SvgXml',
  Text: 'Text',
  Line: 'Line',
  TSpan: 'TSpan',
  TextPath: 'TextPath',
  Rect: 'Rect',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Defs: 'Defs',
  Path: 'Path',
  Stop: 'Stop',
  LinearGradient: 'LinearGradient',
}));

let root: ReactTestRenderer | undefined;
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
});

it.each(stickers)(
  'exports the live $id sticker in both colors with its own crop',
  async ({ id: variant, box }) => {
    platform.OS = 'android';
    const ref = React.createRef<ArtworkHandle>();
    const toDataURL = vi.fn((done: (base64: string) => void) =>
      done('iVBORw0KGgo='),
    );
    const data = {
      title: 'Jambes',
      date: '7 mai 2025',
      day: '7',
      weekday: 'MER',
      longDate: '7 mai 2025',
      locale: 'fr',
      duration: '01:23:45',
      exercises: '3 exercices',
      exerciseCount: 3,
      sets: '12 séries',
      setCount: 12,
      recordCount: 2,
      muscles: ['quadriceps', 'calves'],
      bodyLabel: 'Bas du corps',
      highlight: { name: 'Presse à cuisses', value: '13 reps' },
    } satisfies WorkoutStoryData;
    const description = storyDescription(variant, data);
    expect(description).not.toMatch(/kg|lb/);
    if (variant === 'series') expect(description).toContain('Presse à cuisses');
    if (variant === 'records') expect(description).toContain('2 records');
    if (variant === 'signature') {
      expect(storyDescription(variant, { ...data, volume: '585 lb' })).toBe(
        '7 mai 2025',
      );
    }
    const view = (darkInk: boolean) => (
      <WorkoutStoryArt
        ref={ref}
        variant={variant}
        darkInk={darkInk}
        data={{
          ...data,
          ...(darkInk
            ? {
                volume: '585 lb',
                highlight: { ...data.highlight, value: '13 × 45 lb' },
              }
            : {}),
        }}
      />
    );
    await act(async () => {
      root = create(view(false), { createNodeMock: () => ({ toDataURL }) });
    });
    const logoXml = () =>
      root!.root.find((node) => String(node.type) === 'SvgXml').props.xml;
    if (variant === 'essentiel') {
      expect(logoXml()).toContain('viewBox="0 0 969 192"');
      expect(logoXml()).toContain('id="g-left"');
    }
    if (variant === 'seal')
      expect(logoXml()).toContain('viewBox="0 0 575 541"');
    if (variant === 'plates')
      expect(logoXml()).toContain('viewBox="0 0 424 237"');
    const caption = () => renderedText(root!.root).replace(/\s+/gu, '');
    expect(caption()).not.toMatch(/03:15|2026|Développécouché|5records|kg|lb/i);
    if (variant === 'series') {
      expect(caption()).toContain('Presseàcuisses');
      expect(caption()).toContain('13reps');
    }
    const expectStickerExport = async () => {
      const canvas = root!.root.find((node) => String(node.type) === 'Svg');
      expect(canvas.props.viewBox).toBe(box.join(' '));
      await expect(ref.current!.png()).resolves.toBe('iVBORw0KGgo=');
      expect(toDataURL).toHaveBeenLastCalledWith(expect.any(Function), {
        width: 1200,
        height: Math.round((1200 * box[3]) / box[2]),
      });
    };
    await expectStickerExport();
    await act(async () => root!.update(view(true)));
    if (variant === 'essentiel') {
      expect(logoXml()).toContain('fill="#061A2A"');
      expect(logoXml()).not.toContain('id="g-left"');
    }
    if (variant === 'volume') expect(caption()).toContain('585lb');
    if (variant === 'series') expect(caption()).toContain('13×45lb');
    if (variant === 'records') expect(caption()).toMatch(/2records/i);
    if (variant === 'muscles') expect(caption()).toContain('Basducorps');
    expect(caption()).not.toMatch(/03:15|320kg|2026|Développécouché|5records/i);
    await expectStickerExport();
  },
);

it.each([
  ['android', 'cime', 1080, 900],
  ['android', 'ticket', 1080, 900],
  ['ios', 'minimal', 360, 300],
] as const)(
  'exports the %s %s preview at full sticker resolution',
  async (os, variant, width, height) => {
    platform.OS = os;
    const ref = React.createRef<ArtworkHandle>();
    const toDataURL = vi.fn((done: (base64: string) => void) =>
      done('iVBORw0K\nGgo='),
    );
    const longName = 'Haut du corps & jambes <test> 🏋️'.repeat(4);
    await act(async () => {
      root = create(
        <WorkoutStoryArt
          ref={ref}
          variant={variant}
          darkInk
          data={{
            title: longName,
            duration: '01:23:45',
            date: '14 déc. 2026',
            exercises: '5 exercices',
            sets: '12 séries',
          }}
        />,
        { createNodeMock: () => ({ toDataURL }) },
      );
    });
    const canvas = root!.root.find((node) => String(node.type) === 'Svg');
    expect(canvas.props.viewBox).toBe('0 0 1080 900');
    const captions = canvas
      .findAll((node) => String(node.type) === 'Text')
      .map((node) => node.props.children);
    expect(captions).toContain('12 séries');
    expect(captions).toContainEqual(
      expect.stringMatching(/^Haut du corps & jambes <test>.*…$/),
    );
    expect(captions).not.toContain(longName);
    await expect(ref.current!.png()).resolves.toBe('iVBORw0KGgo=');
    expect(toDataURL).toHaveBeenCalledWith(expect.any(Function), {
      width,
      height,
    });
  },
);
