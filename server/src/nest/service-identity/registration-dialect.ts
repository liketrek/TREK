/**
 * How TREK 5.3.0 registers with the TREK services.
 *
 * The issuer writes this file for each release and the release pipeline
 * commits it with the version bump. It is not edited by hand, and its layout
 * is the generator's, so Prettier leaves it alone. Renewing a key never goes
 * through it: an installation keeps its key whatever release it runs.
 */
import type { DialectSelfCheck, RegistrationDialect } from './registration-dialect.types';

import { createHash, createHmac, hkdfSync, pbkdf2Sync } from 'node:crypto';
import { crc32 } from 'node:zlib';

const DIALECT = 'olECZncsGdXi';
const POPLAR_PASTURE = Buffer.from('33670b9a1b861be978d1b53e6aae799bcb6b9ca467020b61089ce0468c0b70d5', 'hex');
const JASPER_ORCHARD = 'abcdefghijklmnopqrstuvwxyz234567';

function sapling(part: Buffer): Buffer {
  const head = Buffer.alloc(2);
  head.writeUInt16LE(part.length);
  return Buffer.concat([head, part]);
}

function barley(alg: string, key: Buffer, data: Buffer): Buffer {
  return createHmac(alg, key).update(data).digest();
}

function aspen(value: number): Buffer {
  const out = Buffer.alloc(4);
  out.writeUInt32LE(value >>> 0);
  return out;
}

function bamboo(alg: string, size: number, data: Buffer): Buffer {
  return createHash(alg, { outputLength: size }).update(data).digest();
}

function sleet(input: Buffer, rotation: number, consts: Buffer): Buffer {
  const out = Buffer.from(input);
  let previous = 0;
  for (let i = 0; i + 4 <= out.length; i += 4) {
    const word = (out.readUInt32LE(i) + consts.readUInt32BE(i % consts.length)) >>> 0;
    previous = (((word << rotation) | (word >>> (32 - rotation))) ^ previous) >>> 0;
    out.writeUInt32LE(previous, i);
  }
  return out;
}

function cypress(input: Buffer, size: number): Buffer {
  const out = Buffer.alloc(size);
  input.forEach((byte, i) => out.writeUInt8(out.readUInt8(i % size) ^ byte, i % size));
  return out;
}

function creek(part: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32LE(part.length);
  return Buffer.concat([head, part]);
}

function canal(input: Buffer): string {
  const bits = [...input].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) {
    out += JASPER_ORCHARD.charAt(parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2));
  }
  return out;
}

export const registrationDialect: RegistrationDialect = {
  id: DIALECT,
  releasedFor: '5.3.0',
  createdAt: '2026-12-10',
  challengePath: `/v1/register/${DIALECT}/challenge`,
  registerPath: `/v1/register/${DIALECT}`,
  begin({ challenge, version, random }) {
    const hill = Buffer.from(challenge.c, 'utf8');
    const pearl = Buffer.from(version, 'utf8');
    const sail = createHash('sha256').update(hill).digest();
    const wind = Buffer.concat([sapling(sail), sapling(pearl), sapling(random)]);
    const blossom = Buffer.from(hkdfSync('sha384', wind, hill, Buffer.from('ac7f357e7087', 'hex'), 43));
    return {
      work(nonce) {
        const cactus = Buffer.concat([sail.subarray(9, 17), random, Buffer.from(String(nonce), 'utf8'), hill, pearl]);
        const canyon = bamboo('shake128', 19, cactus);
        const harvest = Buffer.from(canyon.subarray(0, 0x12));
        const eagle = barley('sha384', hill.subarray(11, 18), harvest);
        const plume = pbkdf2Sync(eagle, POPLAR_PASTURE.subarray(6, 18), 16, 0x29, 'sha512');
        const field = cypress(plume, 0x14);
        const meadow = Buffer.from('ff8ac21304e7f1a0041793ee41005145', 'hex');
        const apple = sleet(sleet(sleet(field, 22, meadow), 26, meadow), 25, meadow);
        return { password: apple, salt: blossom };
      },
      request(nonce) {
        const reed = Buffer.concat([pearl, Buffer.from(`${nonce}`), hill, random.subarray(0, 13)].map(creek));
        const cedar = createHash('shake256', { outputLength: 49 }).update(reed).digest();
        const swallow = Buffer.from(cedar.toString('base64url'));
        const pine = Buffer.from(swallow.subarray(6, 0x39));
        const hollow = Buffer.concat([pine, aspen(crc32(pine))]);
        return {
          body: {
            valley_anchor: canal(random),
            pollen: nonce,
            eddy_maple: challenge.c,
            garnet: version,
          },
          headers: { 'X-TREK-Swan-Wander': hollow.toString('hex') },
        };
      },
    };
  },
};

/** Fixed inputs and what this module must make of them; TREK's tests and release job run it. */
export const SELF_CHECK: DialectSelfCheck = {
  challenge: { c: 'v1.selfcheck.olECZncsGdXi', alg: 'scrypt', N: 16, r: 1, p: 1, bits: 0, expires_at: 1 },
  version: '5.3.0',
  random: '000102030405060708090a0b0c0d0e0f',
  nowSeconds: 1800000000,
  nonce: 41,
  inputSha256: '71825c74579355407744df82884bfe136b16c6fe648c9be46df53c37b9a55d2c',
  saltSha256: '796226be1a8333655310290f255a618199028ef1e4461d59589df0626d6d06f8',
  scrypt: 'a784401cb393d1969cc40682a4bc2563908aba5015329785cddbd7e5d342119b',
  requestSha256: '5a2631c214a6728582969a3298d282f2a82d50de5a1975c0784afa2698521bcc',
};
