import type { EncryptedPayload } from '../types/civic';

function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new Error('WebCrypto subtle API is unavailable in this environment');
}

function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  throw new Error('WebCrypto getRandomValues is unavailable');
}

export function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function fromBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateZkPassphrase(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = getRandomBytes(16);
  const chars = Array.from(random, (b) => alphabet[b % alphabet.length]);
  return `ZK-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}`;
}

export function generateTrackingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = getRandomBytes(6);
  const code = Array.from(random, (b) => alphabet[b % alphabet.length]).join('');
  return `ANON-${code}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const subtle = getSubtleCrypto();
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeZkCommitment(trackingCode: string, passphrase: string): Promise<string> {
  const normalizedCode = trackingCode.trim().toUpperCase();
  const normalizedPass = passphrase.trim();
  return sha256Hex(`gbv-gcl-zk-v1:${normalizedCode}:${normalizedPass}`);
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase.trim()),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export async function encryptZeroKnowledgePayload(
  plaintextObj: unknown,
  passphrase: string
): Promise<EncryptedPayload> {
  const subtle = getSubtleCrypto();
  const salt = getRandomBytes(16);
  const iv = getRandomBytes(12);
  const aesKey = await deriveAesKey(passphrase, salt, ['encrypt']);
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(plaintextObj));
  const encrypted = await subtle.encrypt({ name: 'AES-GCM', iv: new Uint8Array(iv) }, aesKey, plaintextBytes);

  return {
    algorithm: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    saltB64: toBase64(salt),
    ivB64: toBase64(iv),
    ciphertextB64: toBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptZeroKnowledgePayload<T = Record<string, unknown>>(
  payload: EncryptedPayload,
  passphrase: string
): Promise<T> {
  const subtle = getSubtleCrypto();
  const salt = fromBase64(payload.saltB64);
  const iv = fromBase64(payload.ivB64);
  const ciphertext = fromBase64(payload.ciphertextB64);
  const aesKey = await deriveAesKey(passphrase, salt, ['decrypt']);

  const decrypted = await subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    aesKey,
    new Uint8Array(ciphertext)
  );
  const json = new TextDecoder().decode(decrypted);
  return JSON.parse(json) as T;
}
