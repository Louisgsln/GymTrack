import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import offFrCompressed from '../src/data/off-fr.json';
import { exerciseClips } from '../src/data/exerciseClips';
import { searchFrProducts } from '../src/features/nutrition/providers/frProducts';
import { InternalFoodProvider } from '../src/features/nutrition/providers/internal';
import { DayArtwork } from '../src/components/DayArtwork';
import { decodeDeflatedJson } from '../src/utils/compressedData';

vi.mock('react-native', () => ({
  Image: 'Image',
  View: 'View',
  StyleSheet: {
    absoluteFill: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    },
    create: (v: unknown) => v,
  },
}));

const REPO_ROOT = resolve(__dirname, '..');

describe('OPT-1 & OPT-3: WebP exercise & brand assets + memoized DayArtwork', () => {
  it('ships all 924 exercise clips with verified WebP posters/thumbs and zero legacy JPG imports', () => {
    expect(exerciseClips.size).toBe(924);
    for (const [name, clip] of exerciseClips) {
      expect(clip.poster, name).toBeTruthy();
      expect(clip.thumbnail, name).toBeTruthy();
      expect(clip.video, name).toBeTruthy();
      expect(clip.provider).toBe('Cime');
    }

    const catalogClipsSource = readFileSync(
      resolve(REPO_ROOT, 'src/data/orbitCatalogClips.ts'),
      'utf8',
    );
    expect(catalogClipsSource).not.toContain('.jpg');
    const catalogWebpImports = [
      ...catalogClipsSource.matchAll(
        /from '(\.\.\/\.\.\/assets\/[^']+\.webp)'/g,
      ),
    ].map((m) => m[1]!);
    expect(catalogWebpImports).toHaveLength(915 * 2);

    const exerciseClipsSource = readFileSync(
      resolve(REPO_ROOT, 'src/data/exerciseClips.ts'),
      'utf8',
    );
    expect(exerciseClipsSource).not.toContain('.jpg');
    const rootWebpImports = [
      ...exerciseClipsSource.matchAll(
        /from '(\.\.\/\.\.\/assets\/[^']+\.webp)'/g,
      ),
    ].map((m) => m[1]!);
    expect(rootWebpImports).toHaveLength(9 * 2);

    const dataDir = resolve(REPO_ROOT, 'src/data');
    for (const rel of [...rootWebpImports, ...catalogWebpImports]) {
      const full = resolve(dataDir, rel);
      expect(existsSync(full), rel).toBe(true);
      const header = readFileSync(full).subarray(0, 12);
      expect(header.subarray(0, 4).toString('ascii'), rel).toBe('RIFF');
      expect(header.subarray(8, 12).toString('ascii'), rel).toBe('WEBP');
    }
  });

  it('ships optimized WebP brand photos and resized 960x190 wordmark PNGs while keeping web compatibility', () => {
    const webpAssets = [
      ['cime-lake.webp', 250_000],
      ['cime-nutrition.webp', 250_000],
      ['cime-run.webp', 150_000],
      ['cime-strength.webp', 150_000],
    ] as const;
    for (const [filename, maxBytes] of webpAssets) {
      const full = resolve(REPO_ROOT, 'assets/images', filename);
      expect(existsSync(full), filename).toBe(true);
      const bytes = readFileSync(full);
      expect(bytes.length, filename).toBeLessThan(maxBytes);
      expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }

    // Legacy bundled JPG scenes removed
    for (const removed of [
      'cime-nutrition.jpg',
      'cime-run.jpg',
      'cime-strength.jpg',
    ]) {
      expect(existsSync(resolve(REPO_ROOT, 'assets/images', removed))).toBe(
        false,
      );
    }

    // Resized wordmark PNGs (960x190) stay valid PNGs well under 80 KB each
    for (const logo of ['cime-horizontal.png', 'cime-horizontal-light.png']) {
      const full = resolve(REPO_ROOT, 'assets/images', logo);
      expect(existsSync(full), logo).toBe(true);
      const bytes = readFileSync(full);
      expect(bytes.length, logo).toBeLessThan(80_000);
      // PNG IHDR width/height at offsets 16..24 (big-endian uint32)
      expect(bytes.readUInt32BE(16)).toBe(960);
      expect(bytes.readUInt32BE(20)).toBe(190);
    }

    // Web companion still serves /assets/cime-lake.png
    expect(existsSync(resolve(REPO_ROOT, 'assets/images/cime-lake.png'))).toBe(
      true,
    );
  });

  it('wraps DayArtwork in React.memo to skip redundant SVG gradient rebuilds', () => {
    expect((DayArtwork as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo'),
    );
  });
});

describe('OPT-2a & OPT-9: Deduplicated off-fr index & fast food search', () => {
  it('removes the duplicated index array from off-fr.json while preserving barcode lookup, accents and fuzzy search', () => {
    const offFrData = decodeDeflatedJson<Record<string, unknown>>(
      offFrCompressed.d,
    );
    expect('index' in offFrData).toBe(false);
    const jsonSize = statSync(resolve(REPO_ROOT, 'src/data/off-fr.json')).size;
    expect(jsonSize).toBeLessThan(2_000_000);

    // Direct barcode lookup (exact & prefix) works without building text index
    const exactBarcode = searchFrProducts('3480341000674', 1);
    expect(exactBarcode).toHaveLength(1);
    expect(exactBarcode[0]).toMatchObject({
      name: 'Carré frais 0% 200g',
      brand: 'Elle & Vire',
      barcode: '3480341000674',
    });

    const prefixBarcode = searchFrProducts('34803410', 5);
    expect(prefixBarcode.some((p) => p.barcode === '3480341000674')).toBe(true);

    // Accented & multi-brand alias text search
    const ricore = searchFrProducts('ricore nestle', 10);
    expect(ricore).toContainEqual(
      expect.objectContaining({
        barcode: '3033710073467',
        name: expect.stringContaining('Chicorée'),
      }),
    );

    // Fuzzy typo tolerance with length-bounded fast scan & early exit
    const tFuzzy0 = performance.now();
    const fuzzyYogurt = searchFrProducts('yagourt', 10);
    const fuzzyHam = searchFrProducts('jamon blanc', 10);
    const fuzzyMiss = searchFrProducts('zzzzzzzz', 10);
    const fuzzyElapsedMs = performance.now() - tFuzzy0;

    expect(fuzzyYogurt.length).toBeGreaterThan(0);
    expect(fuzzyHam.length).toBeGreaterThan(0);
    expect(fuzzyMiss).toEqual([]);
    // Household serving inference still applies on hydrated OFF-FR hits
    expect(fuzzyYogurt.some((item) => item.servings.length >= 2)).toBe(true);
    expect(fuzzyElapsedMs).toBeLessThan(500);
  });

  it('builds InternalFoodProvider search index quickly without eager servings inference while preserving CIQUAL household servings on returned items', async () => {
    const provider = new InternalFoodProvider();
    const t0 = performance.now();
    const res = await provider.search('yaourt nature', { limit: 15 });
    const firstSearchMs = performance.now() - t0;

    expect(res.status).toBe('OK');
    expect(res.data.length).toBeGreaterThan(0);
    expect(firstSearchMs).toBeLessThan(250);

    const ciqualYogurt = res.data.find((f) =>
      f.externalId?.startsWith('ciqual-'),
    );
    expect(ciqualYogurt).toBeDefined();
    expect(ciqualYogurt!.servings.length).toBeGreaterThanOrEqual(2);
    expect(
      ciqualYogurt!.servings.some((s) => s.id === 'household-yaourt-pot'),
    ).toBe(true);
  });
});
