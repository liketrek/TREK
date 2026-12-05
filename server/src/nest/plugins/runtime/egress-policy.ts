/**
 * Pure egress-policy helpers for the plugin child's network guard (#plugins, L1
 * hardening). Kept dependency-free so the isolated child can import them without
 * pulling in any privileged server module, and so they are unit-testable on
 * their own (the guard that uses them lives in plugin-host-entry, which is
 * excluded from coverage as a subprocess entry).
 */
import type { LookupAddress, LookupOptions } from 'node:dns';

const apply = Reflect.apply;
const stringSlice = String.prototype.slice;
const stringIndexOf = String.prototype.indexOf;
const stringLower = String.prototype.toLowerCase;
const stringEndsWith = String.prototype.endsWith;
const regexExec = RegExp.prototype.exec;
const numberToString = Number.prototype.toString;
const parseNumber = Number.parseInt;
const arrayIsArray = Array.isArray;
const ownKeys = Reflect.ownKeys;
const ownDescriptor = Object.getOwnPropertyDescriptor;
const createObject = Object.create;

const slice = (s: string, start: number, end?: number): string => apply(stringSlice, s, [start, end]);
const indexOf = (s: string, token: string, start = 0): number => apply(stringIndexOf, s, [token, start]);
const lower = (s: string): string => apply(stringLower, s, []);
const exec = (expression: RegExp, s: string): RegExpExecArray | null => apply(regexExec, expression, [s]);
const hex = (n: number): string => apply(numberToString, n, [16]);

/**
 * Block outbound connections to loopback / private / link-local / ULA / carrier-
 * grade-NAT / cloud-metadata / multicast / reserved destinations. This is the
 * SSRF backstop: even a declared host that (re)resolves to one of these is
 * refused, so a plugin can't pivot to trek.db's host, the 169.254.169.254
 * metadata IP, the local docker network, or other internal services.
 */
export function isBlockedIp(ip: string): boolean {
  const v4 = exec(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/, ip);
  if (v4) {
    const a = +v4[1];
    const b = +v4[2];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) || // link-local, incl. 169.254.169.254 metadata
      (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64/10
      a >= 224 // multicast + reserved
    );
  }
  // IPv6: expand to 8 hextets so EVERY spelling is checked (compressed `::`,
  // hex IPv4-mapped `::ffff:a9fe:a9fe`, dotted `::ffff:169.254.169.254`, `0::1`).
  const g = expandV6(slice(ip, ip[0] === '[' ? 1 : 0, ip[ip.length - 1] === ']' ? -1 : undefined));
  if (g) {
    // IPv4-mapped (::ffff:x) and IPv4-compatible (::x) → check the embedded IPv4.
    if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && (g[5] === 0xffff || g[5] === 0)) {
      return isBlockedIp(`${g[6] >> 8}.${g[6] & 0xff}.${g[7] >> 8}.${g[7] & 0xff}`);
    }
    if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    // IPv6 transition addresses (NAT64/6to4/Teredo) embedding an IPv4 → re-check
    // the embedded target, so a NAT64 spelling of 169.254.169.254 can't tunnel past.
    const embedded = embeddedTransitionIpv4(g);
    if (embedded) return isBlockedIp(embedded);
  }
  return false;
}

/**
 * If the expanded hextets `g` are an IPv6 transition address that embeds an IPv4
 * target, return that IPv4 in dotted form; otherwise null. Recognises the NAT64
 * well-known prefix `64:ff9b::/96`, 6to4 `2002::/16`, and Teredo `2001:0000::/32`.
 * Kept local so this module stays dependency-free for the isolated plugin child.
 */
function embeddedTransitionIpv4(g: number[]): string | null {
  const v4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
  // NAT64 well-known 64:ff9b::/96 — first 96 bits fixed, last 32 = IPv4.
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return v4(g[6], g[7]);
  }
  // 6to4 2002::/16 — hextets 1,2 = IPv4.
  if (g[0] === 0x2002) return v4(g[1], g[2]);
  // Teredo 2001:0000::/32 — last 32 bits = client IPv4 XOR 0xffffffff.
  if (g[0] === 0x2001 && g[1] === 0x0000) return v4(g[6] ^ 0xffff, g[7] ^ 0xffff);
  return null;
}

/** Expand an IPv6 literal into its 8 numeric hextets, or null if not a valid IPv6. */
function expandV6(ip: string): number[] | null {
  const zone = indexOf(ip, '%');
  let host = lower(zone === -1 ? ip : slice(ip, 0, zone));
  if (indexOf(host, ':') === -1) return null;
  const dotted = exec(/^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/, host);
  if (dotted) {
    const a = +dotted[2];
    const b = +dotted[3];
    const c = +dotted[4];
    const d = +dotted[5];
    if (a > 255 || b > 255 || c > 255 || d > 255) return null;
    host = `${dotted[1]}${hex((a << 8) | b)}:${hex((c << 8) | d)}`;
  }
  const groups = [0, 0, 0, 0, 0, 0, 0, 0];
  const gap = indexOf(host, '::');
  if (gap === -1) return readGroups(host, groups, 0) === 8 ? groups : null;

  const head = readGroups(slice(host, 0, gap), groups, 0);
  if (head < 0) return null;
  const tail = slice(host, gap + 2);
  let start = tail.length ? 7 : 8;
  for (let i = 0; i < tail.length; i++) if (tail[i] === ':') start--;
  if (start <= head) return null;
  return readGroups(tail, groups, start) === 8 ? groups : null;
}

function readGroups(source: string, groups: number[], start: number): number {
  if (!source) return start;
  let from = 0;
  while (start < groups.length) {
    const next = indexOf(source, ':', from);
    const group = slice(source, from, next === -1 ? undefined : next);
    if (!exec(/^[0-9a-f]{1,4}$/, group)) return -1;
    groups[start++] = parseNumber(group, 16);
    if (next === -1) return start;
    from = next + 1;
  }
  return -1;
}

/** Build a declared-egress host matcher (exact host or `*.suffix` wildcard). */
export function makeHostAllow(egress: string[]): (host: string) => boolean {
  const patterns = egress
    .map((h) => h.trim().toLowerCase().replace(/\.$/, '')) // drop a trailing dot (FQDN trick)
    .filter((p) => p && p !== '*')
    // A wildcard must have a real multi-label suffix — reject the degenerate
    // `*.` (matched any trailing-dot host = allow-all) and whole-TLD `*.com`.
    .filter((p) => !p.startsWith('*.') || p.slice(2).includes('.'));
  return (host: string) => {
    const h = lower(host[host.length - 1] === '.' ? slice(host, 0, -1) : host);
    for (let i = 0; i < patterns.length; i++) {
      const pattern = patterns[i];
      const matches =
        pattern[0] === '*' ? h === slice(pattern, 2) || apply(stringEndsWith, h, [slice(pattern, 1)]) : h === pattern;
      if (matches) return true;
    }
    return false;
  };
}

export interface ConnectTarget {
  kind: 'local' | 'literal-ip' | 'hostname';
  host: string;
}

/**
 * Destination host of a `dgram.Socket.send(msg[, offset, length], port[, address][, cb])`
 * call, or null when no explicit address is given (Node then uses the socket's
 * connected remote or the localhost default — the connect() wrapper already
 * vetted that, and a localhost default is not an exfil vector). Only an explicit
 * address string is a target we must allowlist. Mirrors both send() overloads:
 * the (offset, length) form pushes port/address two slots right.
 */
export function dgramSendTarget(args: unknown[]): string | null {
  const offsetForm = typeof args[1] === 'number' && typeof args[2] === 'number';
  const address = args[offsetForm ? 4 : 2];
  return typeof address === 'string' ? address : null;
}

/**
 * Destination host of a `dgram.Socket.connect(port[, address][, cb])` call, or
 * null when no address is given (localhost default — not an exfil vector).
 */
export function dgramConnectTarget(args: unknown[]): string | null {
  return typeof args[1] === 'string' ? (args[1] as string) : null;
}

/**
 * Node's `net.connect()` pre-normalises its arguments into an `[options, callback]`
 * array and then calls `Socket.prototype.connect` with THAT ARRAY as the single
 * argument. undici's plain-HTTP connector takes this path; its TLS connector does
 * not — which is why HTTPS egress worked and plain HTTP silently did not.
 *
 * Unwrap it before anything reads `host`/`path`, or those come back undefined off an
 * array, every plain-HTTP request a plugin makes is misclassified as `localhost`, and
 * it is rejected with a nonsense "localhost is not in the plugin's declared hosts".
 */
export function unwrapConnectArgs(args: unknown[]): unknown[] {
  const first = args[0];
  return arrayIsArray(first) ? first : args;
}

/** Prepare one set of options for validation and connection. */
export function snapshotConnectArgs(rawArgs: unknown[]): [options: Record<PropertyKey, unknown>, callback: unknown] {
  const args = unwrapConnectArgs(rawArgs);
  const first = args[0];
  const options = createObject(null) as Record<PropertyKey, unknown>;
  let callback = args[1];
  if (first && typeof first === 'object') {
    const keys = ownKeys(first);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const descriptor = ownDescriptor(first, key);
      if (!descriptor?.enumerable) continue;
      if (!ownDescriptor(descriptor, 'value')) throw new Error('egress: socket options must use data properties');
      options[key] = descriptor.value;
    }
  } else if (typeof first === 'string' && !exec(/^\d+$/, first)) {
    options.path = first;
  } else {
    options.port = first;
    if (typeof callback === 'string') {
      options.host = callback;
      callback = args[2];
    }
  }
  if (options.path != null && typeof options.path !== 'string') throw new Error('egress: invalid socket path');
  if (options.host != null && typeof options.host !== 'string') throw new Error('egress: invalid socket host');
  if (options.port != null && typeof options.port !== 'string' && typeof options.port !== 'number') {
    throw new Error('egress: invalid socket port');
  }
  return [options, callback];
}

type SocketConnect = (this: unknown, ...args: unknown[]) => unknown;

interface NetworkPolicy {
  allowed: (host: string) => boolean;
  refuse: (host: string) => Error;
  isIp: (host: string) => boolean;
  blockPrivate: boolean;
}

interface SocketPolicy extends NetworkPolicy {
  lookup: unknown;
}

/** Use the validated copy for the actual socket operation. */
export function guardSocketConnect(connect: SocketConnect, policy: SocketPolicy): SocketConnect {
  return function (this: unknown, ...rawArgs: unknown[]): unknown {
    const args = snapshotConnectArgs(rawArgs);
    const options = args[0];
    const target = classifyConnect(args, policy.isIp);
    if (target.kind === 'local') {
      if (policy.blockPrivate)
        throw new Error(`egress: connecting to a local socket/pipe (${target.host}) is not allowed`);
      delete options.host;
      delete options.port;
      return apply(connect, this, args);
    }
    if (!policy.allowed(target.host)) throw policy.refuse(target.host);
    if (target.kind === 'literal-ip' && policy.blockPrivate && isBlockedIp(target.host)) {
      throw new Error(`egress: ${target.host} is a blocked address`);
    }
    delete options.path;
    options.host = target.host;
    if (target.kind === 'hostname') options.lookup = policy.lookup;
    return apply(connect, this, args);
  };
}

export function firstBlockedAddress(address: string | ReadonlyArray<{ address: string }>): string | undefined {
  if (typeof address === 'string') return isBlockedIp(address) ? address : undefined;
  for (let i = 0; i < address.length; i++) {
    const ip = address[i].address;
    if (isBlockedIp(ip)) return ip;
  }
  return undefined;
}

type Lookup = (
  hostname: string,
  options: LookupOptions,
  callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family: number) => void,
) => void;
type LookupCallback = (err: Error | null, address?: unknown, family?: number) => void;

export function guardDnsLookup(lookup: Lookup, blockPrivate: boolean) {
  return (hostname: string, options: unknown, callback?: LookupCallback): void => {
    const cb = typeof options === 'function' ? (options as LookupCallback) : callback;
    if (!cb) throw new Error('egress: DNS lookup requires a callback');
    const opts = typeof options === 'function' ? {} : (options as LookupOptions);
    lookup(hostname, opts, (err, address, family) => {
      if (err) return cb(err, address, family);
      const blocked = blockPrivate ? firstBlockedAddress(address) : undefined;
      if (blocked) return cb(new Error(`egress: ${hostname} resolves to a blocked address (${blocked})`));
      cb(null, address, family);
    });
  };
}

export function guardDatagramCall(
  socketCall: SocketConnect,
  targetOf: (args: unknown[]) => string | null,
  policy: NetworkPolicy,
): SocketConnect {
  return function (this: unknown, ...args: unknown[]): unknown {
    const host = targetOf(args);
    if (host !== null) {
      if (!policy.allowed(host)) throw policy.refuse(host);
      if (policy.blockPrivate && policy.isIp(host) && isBlockedIp(host)) {
        throw new Error(`egress: ${host} is a blocked address`);
      }
    }
    return apply(socketCall, this, args);
  };
}

/**
 * Classify a `net.Socket.connect(...)` argument list into what we must check:
 * a unix-socket/pipe (local, allowed), a literal IP (checked synchronously), or
 * a hostname (allowlist + a DNS-resolving guard). Mirrors Node's connect
 * overloads: connect(options[,cb]) | connect(port[,host][,cb]) | connect(path[,cb]),
 * plus the pre-normalised array form above.
 */
export function classifyConnect(rawArgs: unknown[], isIP: (s: string) => boolean): ConnectTarget {
  const args = unwrapConnectArgs(rawArgs);
  const first = args[0];
  if (first && typeof first === 'object') {
    const o = first as { host?: string; path?: string };
    if (o.path) return { kind: 'local', host: o.path };
    const host = o.host ?? 'localhost';
    return { kind: isIP(host) ? 'literal-ip' : 'hostname', host };
  }
  if (typeof first === 'string' && !exec(/^\d+$/, first)) {
    // a bare string that isn't a port number is an IPC path
    return { kind: 'local', host: first };
  }
  // connect(port[, host][, cb])
  const host = typeof args[1] === 'string' ? (args[1] as string) : 'localhost';
  return { kind: isIP(host) ? 'literal-ip' : 'hostname', host };
}
