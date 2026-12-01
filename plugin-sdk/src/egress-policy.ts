/**
 * The plugin network guard, mirrored from the host so `dev` blocks exactly what a
 * real TREK blocks.
 *
 * In production the plugin child wraps fetch/net/dns/dgram and allows ONLY the hosts
 * granted as `http:outbound:<host>` permissions — with no such grant, all outbound is
 * blocked. The dev server had no guard at all, so a plugin calling an undeclared host
 * worked perfectly in dev and was refused the moment it was installed. This closes
 * that gap.
 *
 * The pure helpers below (isBlockedIp, makeHostAllow, classifyConnect, …) are copied
 * VERBATIM from the server's runtime/egress-policy.ts — trek-plugin-sdk ships
 * standalone and cannot import across the package boundary. test/permissions-parity.test.ts
 * fails if the two drift.
 *
 * What is deliberately NOT mirrored: the host also locks its wrappers
 * non-configurable and disables process.binding, to contain a HOSTILE plugin in a
 * dedicated child. Dev runs YOUR code in the CLI's own process, where a plugin
 * escaping the guard is not a threat anyone needs defending from — and locking the
 * globals would make the guard un-restorable for tests. Dev's job here is fidelity,
 * not containment.
 */
import net from 'node:net';
import dns from 'node:dns';
import dgram from 'node:dgram';

// ---------------------------------------------------------------------------
// Pure policy helpers — kept byte-identical to the server's egress-policy.ts.
// ---------------------------------------------------------------------------

const apply = Reflect.apply;
const stringSlice = String.prototype.slice;
const stringIndexOf = String.prototype.indexOf;
const stringLower = String.prototype.toLowerCase;
const stringEndsWith = String.prototype.endsWith;
const regexExec = RegExp.prototype.exec;
const numberToString = Number.prototype.toString;
const parseInt = Number.parseInt;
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
    groups[start++] = parseInt(group, 16);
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

// ---------------------------------------------------------------------------
// The dev-server guard.
// ---------------------------------------------------------------------------

/** Undo an installEgressGuard(), restoring the real fetch/net/dns/dgram. */
export type RestoreEgress = () => void;

const DNS_METHODS = [
  'lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCaa', 'resolveCname',
  'resolveMx', 'resolveNaptr', 'resolveNs', 'resolvePtr', 'resolveSoa', 'resolveSrv', 'resolveTxt',
];

/**
 * Restrict outbound network to `hosts` — the plugin's `http:outbound:<host>` grants.
 * With no hosts, ALL outbound is blocked, exactly as in production. `*.example.com`
 * wildcards match any subdomain.
 *
 * Safe to install process-wide here: the dev server itself makes no Node-side
 * outbound call (its only fetch() calls live in browser-side template strings) and
 * the mock host is pure fixtures — so the only caller that can trip this guard is
 * the plugin, which is the point.
 *
 * `TREK_PLUGIN_ALLOW_PRIVATE_EGRESS=on` permits private/loopback targets — the SAME
 * variable production honours, so a plugin developed against a self-hosted sibling
 * service uses one lever in both places.
 */
export function installEgressGuard(hosts: string[]): RestoreEgress {
  const allowed = makeHostAllow(hosts);
  const blockPrivate = (process.env.TREK_PLUGIN_ALLOW_PRIVATE_EGRESS ?? '').toLowerCase() !== 'on';
  const isIP = net.isIP;

  // Name the fix in the error. Production can only say "not declared"; dev knows the
  // author is looking at the manifest right now, so it says what to add.
  const refuse = (host: string): Error =>
    new Error(
      `egress: ${host} is not in the plugin's declared hosts — ` +
        `add "http:outbound:${host}" to permissions (and "${host}" to egress) in trek-plugin.json`,
    );

  const restores: RestoreEgress[] = [];

  const realFetch = globalThis.fetch;
  if (typeof realFetch === 'function') {
    globalThis.fetch = ((input: unknown, init?: unknown) => {
      const url = typeof input === 'string' ? input : (input as { url?: string })?.url ?? String(input);
      let host: string;
      try {
        host = new URL(url).hostname.replace(/^\[/, '').replace(/\]$/, '');
      } catch {
        return Promise.reject(new Error('egress: invalid url'));
      }
      if (!allowed(host)) return Promise.reject(refuse(host));
      return (realFetch as (i: unknown, n: unknown) => Promise<unknown>)(input, init);
    }) as typeof fetch;
    restores.push(() => { globalThis.fetch = realFetch; });
  }

  // Capture the real resolver before the dns module is gated below, so the connect
  // guard keeps resolving even though direct dns.* calls are refused.
  const realLookup = dns.lookup.bind(dns);

  // Resolve, then refuse a name that lands on a blocked address — the DNS-rebinding
  // backstop, so a declared host can't point at localhost.
  const guardedLookup = (
    hostname: string,
    options: unknown,
    cb: (err: Error | null, address?: unknown, family?: number) => void,
  ): void => {
    const opts = typeof options === 'function' ? {} : options;
    if (typeof options === 'function') cb = options as typeof cb;
    realLookup(hostname, opts as dns.LookupOptions, (err, address, family) => {
      if (err) return cb(err, address as unknown, family);
      const list = arrayIsArray(address) ? address : [{ address: address as string }];
      for (let i = 0; i < list.length; i++) {
        const ip = list[i].address;
        if (blockPrivate && isBlockedIp(ip)) {
          return cb(new Error(`egress: ${hostname} resolves to a blocked address (${ip})`));
        }
      }
      cb(null, address as unknown, family);
    });
  };

  const proto = net.Socket.prototype as unknown as { connect: (...a: unknown[]) => unknown };
  const realConnect = proto.connect;
  proto.connect = function (this: unknown, ...rawArgs: unknown[]): unknown {
    const args = snapshotConnectArgs(rawArgs);
    const options = args[0];
    const target = classifyConnect(args, (s) => isIP(s) !== 0);
    if (target.kind === 'local') {
      if (blockPrivate) throw new Error(`egress: connecting to a local socket/pipe (${target.host}) is not allowed`);
      delete options.host;
      delete options.port;
      return apply(realConnect, this, args);
    }
    if (!allowed(target.host)) throw refuse(target.host);
    if (target.kind === 'literal-ip' && blockPrivate && isBlockedIp(target.host)) {
      throw new Error(`egress: ${target.host} is a blocked address`);
    }
    delete options.path;
    options.host = target.host;
    if (target.kind === 'hostname') options.lookup = guardedLookup;
    return apply(realConnect, this, args);
  };
  restores.push(() => { proto.connect = realConnect; });

  // UDP: a TCP-only guard would leave a plugin's syslog/statsd channel wide open in
  // dev and blocked in prod — the exact asymmetry this exists to kill.
  const guardDatagram = (host: string | null): void => {
    if (host === null) return;
    if (!allowed(host)) throw refuse(host);
    if (blockPrivate && isIP(host) !== 0 && isBlockedIp(host)) {
      throw new Error(`egress: ${host} is a blocked address`);
    }
  };
  const dgramProto = dgram.Socket.prototype as unknown as {
    send: (...a: unknown[]) => unknown;
    connect: (...a: unknown[]) => unknown;
  };
  const realSend = dgramProto.send;
  dgramProto.send = function (this: unknown, ...args: unknown[]): unknown {
    guardDatagram(dgramSendTarget(args));
    return apply(realSend, this, args);
  };
  const realDgramConnect = dgramProto.connect;
  dgramProto.connect = function (this: unknown, ...args: unknown[]): unknown {
    guardDatagram(dgramConnectTarget(args));
    return apply(realDgramConnect, this, args);
  };
  restores.push(() => { dgramProto.send = realSend; dgramProto.connect = realDgramConnect; });

  // Gate the resolver family: a forward lookup for an undeclared NAME is a DNS-tunnel
  // exfiltration channel even when no socket is ever opened.
  //
  // A literal IP is exempt — it carries no name to tunnel data in, and reaching it is
  // still barred by the connect guard + isBlockedIp. This is not just pedantry: Node
  // resolves the bind address through dns.lookup when a server listens on a host, so
  // gating literal IPs makes the dev server unable to bind its own 127.0.0.1 listener.
  // (The host's child never calls listen(), which is why it can gate them.)
  const gateDnsMethods = (obj: Record<string, unknown> | undefined): void => {
    if (!obj) return;
    for (const name of DNS_METHODS) {
      const real = obj[name];
      if (typeof real !== 'function') continue;
      obj[name] = function (this: unknown, hostname: unknown, ...rest: unknown[]): unknown {
        if (typeof hostname === 'string' && isIP(hostname) === 0 && !allowed(hostname)) {
          const err = new Error(`egress: DNS lookup for ${hostname} is not in the plugin's declared hosts`);
          const cb = rest.find((a) => typeof a === 'function') as ((e: Error) => void) | undefined;
          if (cb) return cb(err);
          return Promise.reject(err);
        }
        return apply(real, this, [hostname, ...rest]);
      };
      restores.push(() => { obj[name] = real; });
    }
  };
  gateDnsMethods(dns as unknown as Record<string, unknown>);
  gateDnsMethods(dns.promises as unknown as Record<string, unknown>);
  gateDnsMethods((dns as unknown as { Resolver?: { prototype: Record<string, unknown> } }).Resolver?.prototype);
  gateDnsMethods((dns.promises as unknown as { Resolver?: { prototype: Record<string, unknown> } })?.Resolver?.prototype);

  return () => { for (const r of restores.reverse()) r(); };
}
