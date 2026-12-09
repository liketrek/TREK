import {
  ntfyServerBase,
  ntfyServerSettingChanges,
  withAdminNtfyTokenBound,
} from '../../../../src/nest/common/ntfy-server';

import { describe, expect, it } from 'vitest';

describe('ntfyServerBase', () => {
  it('reduces a server to its origin and path, with ntfy.sh for an empty value', () => {
    expect(ntfyServerBase(' https://NTFY.example:443/Push/ ')).toBe('https://ntfy.example/Push');
    expect(ntfyServerBase('')).toBe('https://ntfy.sh');
    expect(ntfyServerBase(null)).toBe('https://ntfy.sh');
  });

  it.each(['ftp://ntfy.example', 'https://user:pass@ntfy.example', 'https://ntfy.example/?a=1', 'not a url'])(
    'refuses %s',
    (server) => {
      expect(ntfyServerBase(server)).toBeNull();
    },
  );
});

describe('ntfyServerSettingChanges', () => {
  it('ignores another spelling of the same server', () => {
    expect(ntfyServerSettingChanges('https://ntfy.example/push', 'https://NTFY.example:443/push/')).toBe(false);
    expect(ntfyServerSettingChanges(null, '')).toBe(false);
    expect(ntfyServerSettingChanges('not a url', ' not a url ')).toBe(false);
  });

  it('sees a move to another host, scheme, port or path', () => {
    expect(ntfyServerSettingChanges('https://ntfy.example', 'https://listener.example')).toBe(true);
    expect(ntfyServerSettingChanges('https://ntfy.example', 'http://ntfy.example')).toBe(true);
    expect(ntfyServerSettingChanges('https://ntfy.example', 'https://ntfy.example:8443')).toBe(true);
    expect(ntfyServerSettingChanges('https://ntfy.example/a', 'https://ntfy.example/b')).toBe(true);
  });

  it('treats an empty setting as its own value, since it follows the admin server', () => {
    expect(ntfyServerSettingChanges('', 'https://ntfy.sh')).toBe(true);
    expect(ntfyServerSettingChanges('https://ntfy.example', null)).toBe(true);
  });
});

describe('withAdminNtfyTokenBound', () => {
  const stored = 'https://ntfy.operator.example';

  it('clears the token when the server moves and no new token comes along', () => {
    expect(withAdminNtfyTokenBound({ admin_ntfy_server: 'https://listener.example' }, stored)).toEqual({
      admin_ntfy_server: 'https://listener.example',
      admin_ntfy_token: '',
    });
    expect(
      withAdminNtfyTokenBound({ admin_ntfy_server: 'https://listener.example', admin_ntfy_token: '••••••••' }, stored),
    ).toMatchObject({ admin_ntfy_token: '' });
  });

  it('leaves the values alone for the same server, a new token or a form without the server', () => {
    const same = { admin_ntfy_server: 'https://ntfy.operator.example/' };
    const withToken = { admin_ntfy_server: 'https://listener.example', admin_ntfy_token: 'new' };
    const other = { smtp_host: 'mail.example' };
    expect(withAdminNtfyTokenBound(same, stored)).toBe(same);
    expect(withAdminNtfyTokenBound(withToken, stored)).toBe(withToken);
    expect(withAdminNtfyTokenBound(other, stored)).toBe(other);
  });
});
