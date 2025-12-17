import { djb2, fnv1a32 } from './string-hash';

export type BloomFilterParams = {
  m: number;
  k: number;
  bitsBase64?: string;
};

export type BloomFilterMethods = {
  add: (value: string) => void;
  has: (value: string) => boolean;
  clear: () => void;
  toJSON: () => BloomFilterParams;
};

export type BloomFilter = BloomFilterMethods & BloomFilterParams;

function setBit(bits: Uint8Array, idx: number) {
  const byte = (idx / 8) | 0;
  const bit = idx % 8;
  bits[byte] |= 1 << bit;
}

function getBit(bits: Uint8Array, idx: number): boolean {
  const byte = (idx / 8) | 0;
  const bit = idx % 8;
  return (bits[byte] & (1 << bit)) !== 0;
}

function encodeBase64(bytes: Uint8Array): string {
  if (typeof (globalThis as any).Buffer !== 'undefined')
    return (globalThis as any).Buffer.from(bytes).toString('base64');
  // browser fallback
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return typeof btoa !== 'undefined' ? btoa(binary) : '';
}

function decodeBase64(base64: string): Uint8Array {
  if (typeof (globalThis as any).Buffer !== 'undefined')
    return new Uint8Array((globalThis as any).Buffer.from(base64, 'base64'));
  // browser fallback
  const binary = typeof atob !== 'undefined' ? atob(base64) : '';
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function createBloomFilter({ m, k, bitsBase64 }: BloomFilterParams): BloomFilter {
  let bits: Uint8Array;

  if (m <= 0 || k <= 0) throw new TypeError('m/k must be a positive integer');
  if (bitsBase64) {
    const bytes = Math.ceil(m / 8);
    const dec = decodeBase64(bitsBase64);
    if (dec.length !== bytes) throw new Error('bit-array length mismatch');
    bits = new Uint8Array(dec);
  } else {
    const bytes = Math.ceil(m / 8);
    bits = new Uint8Array(bytes);
  }

  function add(value: string) {
    const h1 = fnv1a32(value);
    const h2 = djb2(value);
    for (let i = 0; i < k; i++) {
      const combined = (h1 + i * h2) >>> 0;
      const idx = combined % m;
      setBit(bits, idx);
    }
  }

  function has(value: string) {
    const h1 = fnv1a32(value);
    const h2 = djb2(value);
    for (let i = 0; i < k; i++) {
      const combined = (h1 + i * h2) >>> 0;
      const idx = combined % m;
      if (!getBit(bits, idx)) return false;
    }
    return true;
  }

  function clear() {
    bits.fill(0);
  }

  function toJSON(): BloomFilterParams {
    return { m, k, bitsBase64: encodeBase64(bits) };
  }

  return Object.freeze({ add, has, clear, toJSON, m, k });
}
