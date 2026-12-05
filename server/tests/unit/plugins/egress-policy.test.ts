/**
 * Egress-policy helpers for the plugin network guard (#plugins, L1 hardening):
 * SSRF/private-IP blocking, declared-host allowlisting, and connect() arg
 * classification.
 */
import {
  isBlockedIp,
  makeHostAllow,
  classifyConnect,
  snapshotConnectArgs,
  guardSocketConnect,
  guardDnsLookup,
  guardDatagramCall,
  firstBlockedAddress,
  unwrapConnectArgs,
  dgramSendTarget,
  dgramConnectTarget,
} from '../../../src/nest/plugins/runtime/egress-policy';

import net from 'node:net';
import { describe, it, expect, vi } from 'vitest';

const isIP = (s: string) => net.isIP(s) !== 0;

describe('isBlockedIp', () => {
  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '127.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.1',
    // non-canonical IPv6 spellings must be blocked too (canonicalization)
    '0::1',
    '::ffff:a9fe:a9fe',
    '::ffff:169.254.169.254',
    '0:0:0:0:0:0:0:1',
    'fD00::1',
    '::ffff:7f00:1',
    // IPv6 transition addresses (NAT64/6to4/Teredo) embedding a blocked IPv4
    '64:ff9b::a9fe:a9fe',
    '64:ff9b::7f00:1',
    '64:ff9b::a00:1', // NAT64 → metadata / loopback / 10.x
    '2002:a9fe:a9fe::',
    '2002:7f00:1::', // 6to4 → metadata / loopback
    '2001::5601:5601', // Teredo → 169.254.169.254
  ])('blocks %s', (ip) => {
    expect(isBlockedIp(ip)).toBe(true);
  });

  it.each([
    '8.8.8.8',
    '1.1.1.1',
    '140.82.121.3',
    '172.15.0.1',
    '172.32.0.1',
    '100.63.0.1',
    '100.128.0.1',
    '2606:4700::1111',
    '2606:4700:0000:0000:0000:0000:0000:1111',
    '::ffff:8.8.8.8',
    // transition addresses to a public IPv4 are legitimate egress, not blocked
    '64:ff9b::808:808',
    '2002:808:808::',
  ])('allows public %s', (ip) => {
    expect(isBlockedIp(ip)).toBe(false);
  });

  it.each(['word', '2001::x', '2001::1::2', '2001:0:0:0:0:0:0:0:0', '2001::300.1.1.1'])(
    'rejects invalid addresses as IP literals: %s',
    (ip) => {
      expect(isBlockedIp(ip)).toBe(false);
    },
  );

  it('classifies a zoned IPv6 address after removing the interface name', () => {
    expect(isBlockedIp('[fe80::1%eth0]')).toBe(true);
  });
});

describe('makeHostAllow', () => {
  it('matches exact hosts and *.suffix wildcards, case-insensitively', () => {
    const allow = makeHostAllow(['api.example.com', '*.aviationstack.com']);
    expect(allow('api.example.com')).toBe(true);
    expect(allow('API.example.com')).toBe(true);
    expect(allow('v2.aviationstack.com')).toBe(true);
    expect(allow('aviationstack.com')).toBe(true); // apex matches *.suffix
    expect(allow('evil.com')).toBe(false);
    expect(allow('notapi.example.com')).toBe(false);
  });

  it('an empty egress list allows nothing', () => {
    const allow = makeHostAllow([]);
    expect(allow('anything.com')).toBe(false);
  });

  it('rejects degenerate wildcards that would be allow-all', () => {
    // `*.` matched any trailing-dot host; `*.com`/`*` are whole-TLD/allow-all.
    expect(makeHostAllow(['*.'])('evil.com')).toBe(false);
    expect(makeHostAllow(['*.'])('evil.com.')).toBe(false);
    expect(makeHostAllow(['*.com'])('evil.com')).toBe(false);
    expect(makeHostAllow(['*'])('evil.com')).toBe(false);
  });

  it('normalizes a trailing dot so an FQDN host cannot dodge an exact match', () => {
    const allow = makeHostAllow(['api.example.com']);
    expect(allow('api.example.com.')).toBe(true); // trailing-dot FQDN still matches
    // and the FQDN trick can't turn a real wildcard into allow-all
    expect(makeHostAllow(['*.example.com'])('sink.attacker.com.')).toBe(false);
  });
});

describe('classifyConnect', () => {
  it('treats a unix-socket path (options.path) as local', () => {
    expect(classifyConnect([{ path: '/tmp/x.sock' }], isIP)).toEqual({ kind: 'local', host: '/tmp/x.sock' });
  });

  it('treats a bare non-numeric string as a local IPC path', () => {
    expect(classifyConnect(['/run/app.sock'], isIP).kind).toBe('local');
  });

  it('classifies an options object with a hostname', () => {
    expect(classifyConnect([{ host: 'api.example.com', port: 443 }], isIP)).toEqual({
      kind: 'hostname',
      host: 'api.example.com',
    });
  });

  it('classifies an options object with a literal IP', () => {
    expect(classifyConnect([{ host: '10.0.0.5', port: 80 }], isIP)).toEqual({ kind: 'literal-ip', host: '10.0.0.5' });
  });

  it('classifies the (port, host) form', () => {
    expect(classifyConnect([443, 'example.com'], isIP)).toEqual({ kind: 'hostname', host: 'example.com' });
    expect(classifyConnect([80, '127.0.0.1'], isIP)).toEqual({ kind: 'literal-ip', host: '127.0.0.1' });
  });

  it('defaults a port-only connect to localhost', () => {
    expect(classifyConnect([8080], isIP)).toEqual({ kind: 'hostname', host: 'localhost' });
  });
});

describe('snapshotConnectArgs', () => {
  it('copies own options and preserves the callback for the normalized overload', () => {
    const callback = () => {};
    const original = { host: 'api.example.com', port: 443, family: 4 };
    const [copy, actualCallback] = snapshotConnectArgs([[original, callback]]);
    expect(copy).toEqual(original);
    expect(copy).not.toBe(original);
    expect(Object.getPrototypeOf(copy)).toBeNull();
    expect(actualCallback).toBe(callback);
  });

  it('normalizes positional TCP and local socket overloads', () => {
    const callback = () => {};
    expect(snapshotConnectArgs([443, 'api.example.com', callback])).toEqual([
      { port: 443, host: 'api.example.com' },
      callback,
    ]);
    expect(snapshotConnectArgs([443, callback])).toEqual([{ port: 443 }, callback]);
    expect(snapshotConnectArgs(['/run/app.sock', callback])).toEqual([{ path: '/run/app.sock' }, callback]);
  });

  it('rejects option accessors without invoking them', () => {
    const options = {
      get host() {
        throw new Error('host accessor was called');
      },
    };
    expect(() => snapshotConnectArgs([options])).toThrow('socket options must use data properties');
  });

  it.each([{ path: false }, { host: 2 }, { port: {} }])('rejects non-primitive destinations', (options) => {
    expect(() => snapshotConnectArgs([options])).toThrow('invalid socket');
  });
});

describe('guardSocketConnect', () => {
  const allowed = makeHostAllow(['api.example.com', '127.0.0.1']);
  const refuse = (host: string) => new Error(`Not declared: ${host}`);
  const lookup = () => {};
  const policy = { allowed, refuse, isIp: isIP, blockPrivate: true, lookup };

  it('passes a detached, checked option record to the socket', () => {
    const socket = vi.fn();
    const connect = guardSocketConnect(socket, policy);
    const options = { host: 'api.example.com', port: 443 };
    connect(options);

    expect(socket).toHaveBeenCalledWith({ host: 'api.example.com', port: 443, lookup }, undefined);
    expect(socket.mock.calls[0][0]).not.toBe(options);
  });

  it('does not call the socket for a disallowed hostname, address or path', () => {
    const socket = vi.fn();
    const connect = guardSocketConnect(socket, policy);
    expect(() => connect(443, 'other.example.com')).toThrow('Not declared');
    expect(() => connect(443, '127.0.0.1')).toThrow('blocked address');
    expect(() => connect('/run/app.sock')).toThrow('local socket');
    expect(socket).not.toHaveBeenCalled();
  });

  it('keeps an opted-in local connection local', () => {
    const socket = vi.fn();
    const connect = guardSocketConnect(socket, { ...policy, blockPrivate: false });
    connect({ path: '/run/app.sock', host: 'api.example.com', port: 443 });
    expect(socket).toHaveBeenCalledWith({ path: '/run/app.sock' }, undefined);
  });
});

describe('firstBlockedAddress', () => {
  it('checks both supported resolver results', () => {
    expect(firstBlockedAddress('127.0.0.1')).toBe('127.0.0.1');
    expect(firstBlockedAddress('203.0.113.1')).toBeUndefined();
    expect(firstBlockedAddress([{ address: '203.0.113.1' }, { address: '127.0.0.1' }])).toBe('127.0.0.1');
    expect(firstBlockedAddress([{ address: '203.0.113.1' }])).toBeUndefined();
  });
});

describe('guardDnsLookup', () => {
  it('forwards a vetted answer to the callback-only overload', () => {
    const lookup = guardDnsLookup((hostname, options, done) => {
      expect(hostname).toBe('api.example.com');
      expect(options).toEqual({});
      done(null, '203.0.113.1', 4);
    }, true);
    const done = vi.fn();
    lookup('api.example.com', done);
    expect(done).toHaveBeenCalledWith(null, '203.0.113.1', 4);
  });

  it('rejects a blocked result in an address list', () => {
    const addresses = [{ address: '127.0.0.1', family: 4 }];
    const lookup = guardDnsLookup((_host, _options, done) => done(null, addresses, 4), true);
    const done = vi.fn();
    lookup('api.example.com', { all: true }, done);
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('blocked address') }));
  });

  it('forwards resolver errors', () => {
    const error = new Error('Resolver unavailable');
    const lookup = guardDnsLookup((_host, _options, done) => done(error, '', 0), true);
    const done = vi.fn();
    lookup('api.example.com', {}, done);
    expect(done).toHaveBeenCalledWith(error, '', 0);
  });
});

describe('guardDatagramCall', () => {
  it('passes permitted and implicit targets to the socket', () => {
    const socket = vi.fn();
    const send = guardDatagramCall(socket, dgramSendTarget, {
      allowed: makeHostAllow(['api.example.com']),
      refuse: (host) => new Error(`Not declared: ${host}`),
      isIp: isIP,
      blockPrivate: true,
    });
    const data = Buffer.from('data');
    send(data, 443, 'api.example.com');
    send(data);
    expect(socket.mock.calls).toEqual([[data, 443, 'api.example.com'], [data]]);
  });

  it('rejects undeclared and blocked datagram targets before calling the socket', () => {
    const socket = vi.fn();
    const connect = guardDatagramCall(socket, dgramConnectTarget, {
      allowed: makeHostAllow(['127.0.0.1']),
      refuse: (host) => new Error(`Not declared: ${host}`),
      isIp: isIP,
      blockPrivate: true,
    });
    expect(() => connect(443, 'other.example.com')).toThrow('Not declared');
    expect(() => connect(443, '127.0.0.1')).toThrow('blocked address');
    expect(socket).not.toHaveBeenCalled();
  });
});

describe('dgramSendTarget', () => {
  const msg = Buffer.from('x');
  it('reads the address from send(msg, port, address)', () => {
    expect(dgramSendTarget([msg, 53, 'attacker.com'])).toBe('attacker.com');
  });
  it('reads the address from the send(msg, offset, length, port, address) form', () => {
    expect(dgramSendTarget([msg, 0, 1, 53, 'attacker.com'])).toBe('attacker.com');
  });
  it('is null when no explicit address is given (connected / localhost default)', () => {
    expect(dgramSendTarget([msg, 53])).toBeNull();
    expect(dgramSendTarget([msg])).toBeNull();
    expect(dgramSendTarget([msg, 0, 1, 53])).toBeNull();
  });
  it('ignores a trailing callback in the address slot', () => {
    expect(dgramSendTarget([msg, 53, () => {}])).toBeNull();
  });
});

describe('dgramConnectTarget', () => {
  it('reads the address from connect(port, address)', () => {
    expect(dgramConnectTarget([53, 'attacker.com'])).toBe('attacker.com');
  });
  it('is null for connect(port) or connect(port, cb)', () => {
    expect(dgramConnectTarget([53])).toBeNull();
    expect(dgramConnectTarget([53, () => {}])).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Node's pre-normalised connect args (the plain-HTTP egress bug)
// ─────────────────────────────────────────────────────────────────────────────
//
// net.connect() normalises its arguments into an [options, callback] array and calls
// Socket.prototype.connect with THAT ARRAY as the single argument. undici's plain-HTTP
// connector goes through this path; its TLS connector does not.
//
// Before unwrapConnectArgs, `host` read as undefined off the array and classifyConnect
// fell back to 'localhost' — so EVERY plain-HTTP request a plugin made was misclassified
// and refused with "localhost is not in the plugin's declared hosts", no matter which
// host it had declared. It only escaped notice because the sole shipped egress plugin
// uses HTTPS.

describe('unwrapConnectArgs (pre-normalised connect args)', () => {
  // Exactly what undici's plain-HTTP connector produces.
  const normalised = [[{ highWaterMark: 65536, localAddress: null, port: '18080', host: 'gotify.example.com' }, null]];

  it('unwraps the [options, cb] array Node passes as a single argument', () => {
    expect(unwrapConnectArgs(normalised)[0]).toEqual(
      expect.objectContaining({ host: 'gotify.example.com', port: '18080' }),
    );
  });

  it('leaves a conventional argument list alone', () => {
    expect(unwrapConnectArgs([{ host: 'a.example.com', port: 443 }])).toEqual([{ host: 'a.example.com', port: 443 }]);
    expect(unwrapConnectArgs([443, 'a.example.com'])).toEqual([443, 'a.example.com']);
  });

  it('classifyConnect reads the REAL host out of it, not the localhost fallback', () => {
    expect(classifyConnect(normalised, isIP)).toEqual({ kind: 'hostname', host: 'gotify.example.com' });
  });

  it('a normalised literal-IP target is still classified as an IP (so the private-IP block applies)', () => {
    expect(classifyConnect([[{ port: 80, host: '169.254.169.254' }, null]], isIP)).toEqual({
      kind: 'literal-ip',
      host: '169.254.169.254',
    });
  });

  it('a normalised unix-socket target is still classified as local', () => {
    expect(classifyConnect([[{ path: '/var/run/docker.sock' }, null]], isIP)).toEqual({
      kind: 'local',
      host: '/var/run/docker.sock',
    });
  });

  it('an undeclared host in normalised form is still refused by the allow-list', () => {
    const allow = makeHostAllow(['gotify.example.com']);
    const target = classifyConnect([[{ port: 80, host: 'evil.example.com' }, null]], isIP);
    expect(allow(target.host)).toBe(false);
  });
});
