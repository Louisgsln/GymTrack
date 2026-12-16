import { Buffer } from 'node:buffer';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';

// Count only files selected by Metro, once per platform. Native libraries,
// app icons, extensions, store signing and thinning are outside this export.
const dir = resolve(process.argv[2] ?? 'dist');
const { fileMetadata } = JSON.parse(
  readFileSync(resolve(dir, 'metadata.json'), 'utf8'),
);
const exercises = JSON.parse(
  readFileSync(
    new URL('./orbit_animation/names.json', import.meta.url),
    'utf8',
  ),
);
const measureOnly = process.argv.includes('--report-only');
const hermes = Buffer.from('c61fbc03c103191f', 'hex');
const maxBytes = 90_000_000;
const launchClip = readFileSync(
  new URL('../assets/launch/cime.mp4', import.meta.url),
);

for (const platform of ['ios', 'android']) {
  const { bundle, assets } = fileMetadata[platform];
  const bytes = readFileSync(resolve(dir, bundle.replaceAll('\\', '/')));
  if (!bytes.subarray(0, 8).equals(hermes))
    throw Error(`${platform} requires release Hermes bytecode`);

  const totals = {
    hermes: bytes.length,
    videos: 0,
    images: 0,
    fonts: 0,
    other: 0,
  };
  const unique = new Map(assets.map((asset) => [asset.path, asset.ext]));
  let videoCount = 0;
  let launchBytes = 0;
  for (const [file, ext] of unique) {
    const assetPath = resolve(dir, file.replaceAll('\\', '/'));
    const size = statSync(assetPath).size;
    if (!size) throw Error(`Empty asset: ${file}`);
    if (ext === 'mp4') {
      totals.videos += size;
      if (
        size === launchClip.length &&
        readFileSync(assetPath).equals(launchClip)
      )
        launchBytes = size;
      else videoCount++;
    } else if (['jpg', 'jpeg', 'webp', 'png'].includes(ext)) {
      totals.images += size;
    } else if (['otf', 'ttf'].includes(ext)) {
      totals.fonts += size;
    } else {
      totals.other += size;
    }
  }
  const total = Object.values(totals).reduce((a, b) => a + b);
  console.log(platform, {
    ...totals,
    videoCount,
    launchBytes,
    total,
    hermesDeflate: deflateRawSync(bytes, { level: 9 }).length,
  });
  if (!launchBytes) throw Error(`${platform} is missing the launch animation`);
  if (videoCount !== exercises.length) {
    throw Error(
      `${platform} has ${videoCount} unique MP4 files for ${exercises.length} exercises`,
    );
  }
  if (!measureOnly && total > maxBytes) {
    console.error(
      `${platform} exceeds the Metro budget by ${total - maxBytes} bytes`,
    );
    process.exitCode = 1;
  }
}
