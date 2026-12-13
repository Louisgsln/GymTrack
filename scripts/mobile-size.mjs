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
  for (const [file, ext] of unique) {
    const size = statSync(resolve(dir, file.replaceAll('\\', '/'))).size;
    if (!size) throw Error(`Empty asset: ${file}`);
    if (ext === 'mp4') {
      totals.videos += size;
      videoCount++;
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
    total,
    hermesDeflate: deflateRawSync(bytes, { level: 9 }).length,
  });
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
