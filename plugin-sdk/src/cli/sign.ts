/**
 * Author signing for plugins (#plugins). Optional trust-on-first-use identity:
 * you sign your plugin.zip with an ML-DSA-65 key, publish the public key once in
 * the registry entry (`authorPublicKey`) and a per-version `signature`, and TREK
 * pins your key on first install — a later unsigned or wrong-key update is then
 * refused.
 *
 * Node 24.6+ supplies ML-DSA-65 through `node:crypto`. The `mldsa65:` prefix
 * identifies DER SubjectPublicKeyInfo and raw signature bytes encoded as base64.
 * Existing Ed25519 keys remain usable and retain their original wire format.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { verifyAuthorSignature } from './verify-signature.js';

/** Default key location — outside the project so it's never committed by accident. */
export function defaultKeyPath(): string {
  return path.join(os.homedir(), '.trek-plugin', 'signing.key');
}

/** Generate an ML-DSA-65 signing key, write the PRIVATE key (PEM) to keyPath, return its versioned public key. */
export function generateKeypair(keyPath: string): { publicKey: string; keyPath: string } {
  if (fs.existsSync(keyPath)) {
    throw new Error(`a key already exists at ${keyPath} — refusing to overwrite it (delete it yourself if you really mean to)`);
  }
  const { privateKey } = crypto.generateKeyPairSync('ml-dsa-65');
  const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }) as string;
  fs.mkdirSync(path.dirname(keyPath), { recursive: true });
  fs.writeFileSync(keyPath, pem, { mode: 0o600 });
  try { fs.chmodSync(keyPath, 0o600); } catch { /* windows: best effort */ }
  return { publicKey: publicKeyBase64(privateKey), keyPath };
}

/** Load an ML-DSA-65 key or a legacy Ed25519 key from a PEM file. */
export function loadPrivateKey(keyPath: string): crypto.KeyObject {
  if (!fs.existsSync(keyPath)) {
    throw new Error(`no signing key at ${keyPath} — run \`trek-plugin keygen\` first (or pass --key <file>)`);
  }
  const key = crypto.createPrivateKey(fs.readFileSync(keyPath, 'utf8'));
  if (key.asymmetricKeyType !== 'ml-dsa-65' && key.asymmetricKeyType !== 'ed25519') {
    throw new Error(`key at ${keyPath} is not an ML-DSA-65 or legacy Ed25519 key`);
  }
  return key;
}

/** Versioned author public key for the registry entry. */
export function publicKeyBase64(privateKey: crypto.KeyObject): string {
  const publicKey = crypto.createPublicKey(privateKey);
  if (privateKey.asymmetricKeyType === 'ml-dsa-65') {
    return `mldsa65:${(publicKey.export({ format: 'der', type: 'spki' }) as Buffer).toString('base64')}`;
  }
  if (privateKey.asymmetricKeyType === 'ed25519') {
    const der = publicKey.export({ format: 'der', type: 'spki' }) as Buffer;
    return der.subarray(der.length - 32).toString('base64');
  }
  throw new Error('unsupported author signing key');
}

/** Sign the exact artifact bytes; new keys emit an explicitly versioned ML-DSA-65 signature. */
export function signArtifact(bytes: Buffer, privateKey: crypto.KeyObject): string {
  const signature = crypto.sign(null, bytes, privateKey).toString('base64');
  return privateKey.asymmetricKeyType === 'ml-dsa-65' ? `mldsa65:${signature}` : signature;
}

/** Self-check using the same algorithm parser as the server. */
export function verifyArtifact(bytes: Buffer, signatureB64: string, publicKeyB64: string): boolean {
  try {
    return verifyAuthorSignature(bytes, signatureB64, publicKeyB64);
  } catch {
    return false;
  }
}
