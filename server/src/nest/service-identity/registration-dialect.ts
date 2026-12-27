/**
 * How TREK 5.3.1 registers with the TREK services.
 *
 * The issuer writes this file for each release and the release pipeline
 * commits it with the version bump. It is not edited by hand, and its layout
 * is the generator's, so Prettier leaves it alone. Renewing a key never goes
 * through it: an installation keeps its key whatever release it runs.
 */
import type { DialectSelfCheck, RegistrationDialect } from './registration-dialect.types';

import { createHash, createHmac, hkdfSync } from 'node:crypto';
import { crc32 } from 'node:zlib';

const DIALECT = '95N96qlcRDih';
const BONFIRE_TICKET = Buffer.from('a51663fa2f4a6634412f6d2febebef7544fca4e23f09d20c2780b72c2241d34e', 'hex');
const SAPLING_CEDAR = 'abcdefghijklmnopqrstuvwxyz234567';

function wander(input: Buffer, width: number): Buffer {
  const out = Buffer.from(input);
  for (let i = 0; i + width <= out.length; i += width) out.subarray(i, i + width).reverse();
  return out;
}

function eagle(part: Buffer): Buffer {
  const head = Buffer.alloc(2);
  head.writeUInt16BE(part.length);
  return Buffer.concat([head, part]);
}

function buoy(input: Buffer, order: number[]): Buffer {
  const out = Buffer.from(input);
  order.forEach((from, to) => out.writeUInt8(input.readUInt8(from), to));
  return out;
}

function atlas(input: Buffer, start: number): Buffer {
  const out = Buffer.from(input);
  for (let offset = 0; offset < out.length; offset += 32) {
    const counter = Buffer.from([(start + offset / 32) & 0xff]);
    const block = createHash('sha256').update(BONFIRE_TICKET).update(counter).digest();
    for (let j = offset; j < Math.min(offset + 32, out.length); j++) {
      out.writeUInt8(out.readUInt8(j) ^ block.readUInt8(j - offset), j);
    }
  }
  return out;
}

function barge(input: Buffer, size: number): Buffer {
  const out = Buffer.alloc(size);
  input.forEach((byte, i) => out.writeUInt8(out.readUInt8(i % size) ^ byte, i % size));
  return out;
}

function glade(value: number): Buffer {
  const out = Buffer.alloc(4);
  out.writeUInt32LE(value >>> 0);
  return out;
}

function cottage(input: Buffer): string {
  const bits = [...input].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) {
    out += SAPLING_CEDAR.charAt(parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2));
  }
  return out;
}

function field(input: Buffer, rotation: number, consts: Buffer): Buffer {
  const out = Buffer.from(input);
  let previous = 0;
  for (let i = 0; i + 4 <= out.length; i += 4) {
    const word = (out.readUInt32BE(i) + consts.readUInt32BE(i % consts.length)) >>> 0;
    previous = (((word << rotation) | (word >>> (32 - rotation))) ^ previous) >>> 0;
    out.writeUInt32BE(previous, i);
  }
  return out;
}

export const registrationDialect: RegistrationDialect = {
  id: DIALECT,
  releasedFor: '5.3.1',
  createdAt: '2026-12-27',
  challengePath: `/v1/register/${DIALECT}/challenge`,
  registerPath: `/v1/register/${DIALECT}`,
  begin({ challenge, version, random, nowSeconds }) {
    const aspen = Buffer.from(challenge.c, 'utf8');
    const rain = Buffer.from(version, 'utf8');
    const desert = Buffer.concat([random, aspen]);
    const linden = createHmac('sha3-256', desert).update(aspen).digest();
    const mast = Buffer.from('bf9c1ac7a5056131a79baf25533f46ed4d93a8e146da3d1ec4c2bee6', 'hex');
    const blossom = field(linden, 21, mast);
    const cypress = Buffer.concat([blossom.subarray(28 % blossom.length), blossom.subarray(0, 28 % blossom.length)]);
    return {
      work(nonce) {
        const swallow = Buffer.concat([aspen, random, glade(nowSeconds), rain, Buffer.from(`${nonce}`)]);
        const onyx = Buffer.from(swallow.toString('base64'), 'utf8');
        const lagoon = atlas(onyx, 0x86);
        const reef = Buffer.from(hkdfSync(
          'sha256', lagoon, random, Buffer.from('fea8f00dbc8c538838524f', 'hex'), 0x23,
        ));
        const ocean = Buffer.from(Array.from(reef, (byte) => (byte * 0xdb + 37) & 0xff));
        const quill = ocean.subarray(4).subarray(0, 19);
        const glade6 = Buffer.from(quill.map((byte) => (byte * 145 + 214) % 256));
        const dew = Buffer.from(glade6.toString('hex'), 'utf8');
        return { password: dew, salt: cypress };
      },
      request(nonce) {
        const forest = Buffer.concat([
          BONFIRE_TICKET, glade(nowSeconds), aspen, random, rain, Buffer.from(nonce.toString(10)),
        ].map(eagle));
        const sorrel = Buffer.concat([forest, glade(crc32(forest))]);
        const cinder = wander(sorrel, 2);
        const thunder = createHash('sha3-512').update(cinder).digest();
        const walnut = buoy(thunder, [0xc, 3, 2, 0, 4, 7, 8, 10, 0xb, 5, 6, 9, 1]);
        const valley = barge(walnut, 0x14);
        return {
          body: {
            'reed-ivory': cottage(random),
            'vapor-mint': challenge.c,
            crater: nowSeconds.toString(),
            'barge-timber': 'slate-946',
            'autumn-beacon': version,
            tundra: 'acorn-6',
            amber: nonce,
          },
          headers: { 'X-TREK-Pearl-Rowan': valley.toString('base64') },
        };
      },
    };
  },
};

/** Fixed inputs and what this module must make of them; TREK's tests and release job run it. */
export const SELF_CHECK: DialectSelfCheck = {
  challenge: { c: 'v1.selfcheck.95N96qlcRDih', alg: 'scrypt', N: 16, r: 1, p: 1, bits: 0, expires_at: 1 },
  version: '5.3.1',
  random: '000102030405060708090a0b0c0d0e0f',
  nowSeconds: 1800000000,
  nonce: 41,
  inputSha256: 'dbd46fc571a24888a8d2a2bb5815cdc4fb39a139d620b79c8251b230c7b06408',
  saltSha256: 'e3d246a1edd0d5439131aff5356892cfb5c4014b8646d7f8be3864b407695c7a',
  scrypt: '21ca7ae85fb841d2b25d696846cd6f396b5588217a66a0f1b9b475619f4c0545',
  requestSha256: '7867b183ef0c53cba4da35b2cef011e620bd535854390020ac2e09e6163f54dc',
};
