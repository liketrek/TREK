import {
  putObject,
  s3BucketAddress,
  s3EndpointHost,
  type S3PutRequest,
  type S3PutTarget,
} from '../../../../src/nest/storage/drivers/s3-put-object';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';

function makeTarget(endpointHost: string | undefined = 'cos.ap-shanghai.myqcloud.com') {
  const call = vi.fn<(request: S3PutRequest) => Promise<unknown>>().mockResolvedValue({ statusCode: 200 });
  const target: S3PutTarget = { call, endpointHost, region: 'ap-shanghai' };
  return { call, target };
}

describe('s3BucketAddress', () => {
  it('puts the bucket in the host name of a provider domain', () => {
    expect(s3BucketAddress('trek-1250000000', 'cos.ap-shanghai.myqcloud.com', 'ap-shanghai')).toEqual({
      host: 'trek-1250000000.cos.ap-shanghai.myqcloud.com',
    });
  });
  it('keeps the bucket in the path for localhost, IPv4 and IPv6 endpoints', () => {
    for (const host of ['localhost', '127.0.0.1', '::1']) {
      expect(s3BucketAddress('trek', host, 'us-east-1')).toEqual({ host, pathPrefix: '/trek' });
    }
  });
  it('keeps a bucket name with a dot in the path (it cannot be a subdomain under TLS)', () => {
    expect(s3BucketAddress('trek.media', 's3.amazonaws.com', 'us-east-1')).toEqual({
      host: 's3.amazonaws.com',
      pathPrefix: '/trek.media',
    });
  });
  it('falls back to the regional AWS host without an endpoint', () => {
    expect(s3BucketAddress('trek', undefined, 'eu-central-1')).toEqual({ host: 'trek.s3.eu-central-1.amazonaws.com' });
  });
});

describe('s3EndpointHost', () => {
  it('reads the host name the way aws-lite does', () => {
    expect(s3EndpointHost('https://cos.ap-shanghai.myqcloud.com')).toBe('cos.ap-shanghai.myqcloud.com');
    expect(s3EndpointHost('http://127.0.0.1:9000/prefix')).toBe('127.0.0.1');
    expect(s3EndpointHost('minio.internal')).toBe('minio.internal');
    expect(s3EndpointHost('')).toBeUndefined();
  });
});

describe('putObject', () => {
  it('sends a buffered body virtual-hosted to a provider domain', async () => {
    const { call, target } = makeTarget();
    await putObject(target, {
      Bucket: 'trek-1250000000',
      Key: 'trek/probe/a.txt',
      ContentType: 'text/plain',
      Body: Buffer.from('hello'),
    });
    expect(call).toHaveBeenCalledTimes(1);
    const request = call.mock.calls[0][0];
    expect(request).toMatchObject({
      service: 's3',
      method: 'PUT',
      host: 'trek-1250000000.cos.ap-shanghai.myqcloud.com',
      path: '/trek/probe/a.txt',
      headers: { 'content-type': 'text/plain' },
    });
    expect(request).not.toHaveProperty('pathPrefix');
    expect(request.payload.toString()).toBe('hello');
  });
  it('sends the bucket as a path prefix to an IP endpoint', async () => {
    const { call, target } = makeTarget('127.0.0.1');
    await putObject(target, { Bucket: 'trek', Key: 'a.bin', Body: Buffer.from([1]) });
    expect(call.mock.calls[0][0]).toMatchObject({ host: '127.0.0.1', pathPrefix: '/trek', path: '/a.bin' });
  });
  it('presets neither Content-Length nor a payload hash, also for an empty body (aws4 adds both once)', async () => {
    const { call, target } = makeTarget();
    await putObject(target, { Bucket: 'trek', Key: 'empty.bin', Body: Buffer.alloc(0) });
    const request = call.mock.calls[0][0];
    expect(request.headers).toEqual({});
    expect(request.payload.length).toBe(0);
  });
  it('reads a File path into the payload', async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'trek-s3-put-'));
    try {
      const file = path.join(dir, 'upload.bin');
      await fs.promises.writeFile(file, 'from disk');
      const { call, target } = makeTarget();
      await putObject(target, { Bucket: 'trek', Key: 'f.bin', File: file });
      expect(call.mock.calls[0][0].payload.toString()).toBe('from disk');
    } finally {
      await fs.promises.rm(dir, { recursive: true, force: true });
    }
  });
  it('passes a failed request through unchanged', async () => {
    const { call, target } = makeTarget();
    const err = Object.assign(new Error('PathStyleDomainForbidden'), { statusCode: 403 });
    call.mockRejectedValueOnce(err);
    await expect(putObject(target, { Bucket: 'trek', Key: 'a', Body: Buffer.from('x') })).rejects.toBe(err);
  });
  it('refuses input without a bucket, a key or a body', async () => {
    const { call, target } = makeTarget();
    await expect(putObject(target, { Key: 'a', Body: Buffer.from('x') })).rejects.toThrow(TypeError);
    await expect(putObject(target, { Bucket: 'trek', Body: Buffer.from('x') })).rejects.toThrow(TypeError);
    await expect(putObject(target, { Bucket: 'trek', Key: 'a' })).rejects.toThrow(TypeError);
    expect(call).not.toHaveBeenCalled();
  });
});
