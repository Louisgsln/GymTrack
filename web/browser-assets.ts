import { build } from 'vite';
import { resolve } from 'node:path';

let pending: Promise<string> | undefined;
export function getBrowserScript() {
  pending ??= build({
    configFile: false,
    mode: 'production',
    oxc: { jsx: { development: false } },
    publicDir: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: {
        entry: resolve('web/browser.tsx'),
        formats: ['iife'],
        name: 'GymTrackBrowser',
      },
      minify: true,
    },
    define: { 'process.env.NODE_ENV': '"production"' },
  })
    .then((output) => {
      const bundle = Array.isArray(output) ? output[0] : output;
      if (!bundle || !('output' in bundle))
        throw new Error('Missing web bundle');
      const script = bundle.output.find((item) => item.type === 'chunk');
      if (!script || script.type !== 'chunk')
        throw new Error('Missing web script');
      return script.code;
    })
    .catch((error) => {
      pending = undefined;
      throw error;
    });
  return pending;
}
