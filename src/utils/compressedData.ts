import { inflateSync, strFromU8 } from 'fflate/browser';

export interface CompressedJsonEnvelope {
  readonly v: 2;
  readonly d: string;
}

const B64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const B64_LUT = new Uint8Array(128).fill(255);
for (let i = 0; i < B64_ALPHABET.length; i++) {
  B64_LUT[B64_ALPHABET.charCodeAt(i)] = i;
}

/**
 * Pure-JS Base64 decoder that runs identically in Hermes, iOS, Android, Web,
 * and Node without relying on Buffer or global atob.
 */
export function decodeBase64(input: string): Uint8Array {
  let len = input.length;
  while (len > 0 && input.charCodeAt(len - 1) <= 32) {
    len--;
  }
  if (len === 0) return new Uint8Array(0);
  if ((len & 3) !== 0) {
    throw new Error('Invalid base64 payload length');
  }

  let pad = 0;
  if (input.charCodeAt(len - 1) === 61 /* = */) {
    pad = 1;
    if (len >= 2 && input.charCodeAt(len - 2) === 61 /* = */) {
      pad = 2;
    }
  }

  const outLen = (len >> 2) * 3 - pad;
  const out = new Uint8Array(outLen);
  const fullEnd = pad > 0 ? len - 4 : len;
  let outIdx = 0;

  for (let i = 0; i < fullEnd; i += 4) {
    const c0 = B64_LUT[input.charCodeAt(i)] ?? 255;
    const c1 = B64_LUT[input.charCodeAt(i + 1)] ?? 255;
    const c2 = B64_LUT[input.charCodeAt(i + 2)] ?? 255;
    const c3 = B64_LUT[input.charCodeAt(i + 3)] ?? 255;
    if (((c0 | c1 | c2 | c3) & 0x80) !== 0) {
      throw new Error('Invalid base64 payload');
    }
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[outIdx++] = (triple >> 16) & 0xff;
    out[outIdx++] = (triple >> 8) & 0xff;
    out[outIdx++] = triple & 0xff;
  }

  if (pad > 0) {
    const i = fullEnd;
    const c0 = B64_LUT[input.charCodeAt(i)] ?? 255;
    const c1 = B64_LUT[input.charCodeAt(i + 1)] ?? 255;
    if (((c0 | c1) & 0x80) !== 0) {
      throw new Error('Invalid base64 payload');
    }
    if (pad === 2) {
      out[outIdx++] = ((c0 << 2) | (c1 >> 4)) & 0xff;
    } else {
      const c2 = B64_LUT[input.charCodeAt(i + 2)] ?? 255;
      if ((c2 & 0x80) !== 0) {
        throw new Error('Invalid base64 payload');
      }
      const pair = (c0 << 10) | (c1 << 4) | (c2 >> 2);
      out[outIdx++] = (pair >> 8) & 0xff;
      out[outIdx++] = pair & 0xff;
    }
  }

  return out;
}

/**
 * Inflate a raw-deflated base64 JSON payload (produced by zlib.deflateRawSync)
 * and parse it as UTF-8 JSON.
 */
export function decodeDeflatedJson<T>(base64Deflate: string): T {
  const inflated = inflateSync(decodeBase64(base64Deflate));
  return JSON.parse(strFromU8(inflated)) as T;
}
