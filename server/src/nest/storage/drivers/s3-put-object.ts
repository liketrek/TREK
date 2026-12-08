import fs from 'node:fs';
import { isIP } from 'node:net';

/**
 * Single-request upload for the S3 driver, sent through the aws-lite client
 * with the bucket addressing every other S3 call of the driver uses.
 *
 * @aws-lite/s3's own PutObject (0.2.7, src/put-object.mjs) always sends
 * `/<bucket>/<key>` to the endpoint host, while GetObject, HeadObject,
 * DeleteObject, ListObjectsV2 and the multipart Upload address the bucket
 * through `getHost()` in src/lib.mjs: as a subdomain of the endpoint, and in
 * the path only for a localhost or IP endpoint or a bucket name holding a
 * dot. Providers that refuse path-style requests on their own domains
 * (Tencent COS, Alibaba OSS, Huawei OBS) therefore answered every small upload
 * and the admin Test with 403 PathStyleDomainForbidden while reads worked
 * (aws-lite/aws-lite#225). Drop this module and call the plugin's PutObject
 * again once it addresses the bucket through getHost() too.
 */

interface S3BucketAddress {
  host: string;
  pathPrefix?: string;
}

/**
 * The bucket addressing of @aws-lite/s3's `getHost()`, rule for rule: a path
 * prefix for a localhost or IP endpoint and for a bucket name with a dot, a
 * bucket subdomain otherwise. The unit test holds it to what the plugin sends
 * for its other calls.
 */
export function s3BucketAddress(bucket: string, endpointHost: string | undefined, region: string): S3BucketAddress {
  const host = endpointHost || `s3.${region}.amazonaws.com`;
  if (endpointHost === 'localhost' || isIP(endpointHost ?? '') !== 0 || bucket.includes('.')) {
    return { host, pathPrefix: `/${bucket}` };
  }
  return { host: `${bucket}.${host}` };
}

/** The host aws-lite reads from the configured endpoint (`getEndpointParams`). */
export function s3EndpointHost(endpoint: string): string | undefined {
  if (!endpoint) return undefined;
  return URL.canParse(endpoint) ? new URL(endpoint).hostname : endpoint;
}

/** The fields of a plain aws-lite client call this upload sends. */
export interface S3PutRequest {
  service: 's3';
  method: 'PUT';
  host: string;
  pathPrefix?: string;
  path: string;
  headers: Record<string, string>;
  payload: Buffer;
}

export interface S3PutTarget {
  call: (request: S3PutRequest) => Promise<unknown>;
  endpointHost: string | undefined;
  region: string;
}

/**
 * PutObject with the driver's inputs (`Bucket`, `Key`, `ContentType`, and a
 * `Body` buffer or a `File` path). The driver only sends objects below the
 * multipart threshold here, so a file is read into memory like a buffered
 * stream already is. No Content-Length or payload hash is preset: aws4 adds
 * both exactly once from the buffer and signs the payload. Presetting a
 * numeric zero Content-Length, as the plugin does, made aws4 add a second
 * differently cased one and broke the signature of an empty object.
 */
export async function putObject(target: S3PutTarget, input: Record<string, unknown>): Promise<void> {
  const { Bucket: bucket, Key: key, Body: body, File: file, ContentType: contentType } = input;
  if (typeof bucket !== 'string' || typeof key !== 'string') {
    throw new TypeError('PutObject needs a Bucket and a Key');
  }
  let payload: Buffer;
  if (Buffer.isBuffer(body)) payload = body;
  else if (typeof file === 'string') payload = await fs.promises.readFile(file);
  else throw new TypeError('PutObject needs a Body buffer or a File path');

  const headers: Record<string, string> = {};
  if (typeof contentType === 'string') headers['content-type'] = contentType;
  const { host, pathPrefix } = s3BucketAddress(bucket, target.endpointHost, target.region);
  const request: S3PutRequest = { service: 's3', method: 'PUT', host, path: `/${key}`, headers, payload };
  if (pathPrefix) request.pathPrefix = pathPrefix;
  await target.call(request);
}
