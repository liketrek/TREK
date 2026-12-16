// FE-MAILINGEST-API-001
import { describe, expect, it, vi } from 'vitest';

vi.mock('./client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  postMultipart: vi.fn(async () => ({ duplicate: false })),
}));

import apiClient, { postMultipart } from './client';
import { mailIngestApi } from './mailIngest';

describe('mailIngestApi.upload', () => {
  it('FE-MAILINGEST-API-001: sends the .eml as a multipart form, never through the JSON post', async () => {
    const file = new File(['From: a@b.c\r\n\r\nhi'], 'booking.eml', { type: 'message/rfc822' });
    expect(await mailIngestApi.upload(file)).toEqual({ duplicate: false });
    const [url, form] = vi.mocked(postMultipart).mock.calls[0];
    expect(url).toBe('/mail-ingest/upload');
    expect((form as FormData).get('file')).toBe(file);
    expect(apiClient.post).not.toHaveBeenCalled();
  });
});

describe('Gmail discovery stream', () => {
  it('sends the selected month with a focused scan', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: '' });
    await mailIngestApi.gmailDiscover(undefined, undefined, '2025-11');
    expect(apiClient.post).toHaveBeenLastCalledWith('/mail-ingest/gmail/history/discover/stream', { month: '2025-11' }, expect.any(Object));
  });

  it('delivers fragmented events during download and ignores heartbeat lines', async () => {
    const receive = vi.fn();
    const signal = new AbortController().signal;
    vi.mocked(apiClient.post).mockImplementationOnce(async (_url, _body, config) => {
      const progress = (responseText: string) => config?.onDownloadProgress?.({
        event: { target: { responseText } },
      } as never);
      progress('{"type":"phase","phase":"fl');
      expect(receive).not.toHaveBeenCalled();
      progress('{"type":"phase","phase":"flights"}\n\n{"type":');
      expect(receive).toHaveBeenCalledExactlyOnceWith({ type: 'phase', phase: 'flights' });
      return { data: '{"type":"phase","phase":"flights"}\n\n{"type":"complete"}\n' };
    });
    await mailIngestApi.gmailDiscover(receive, signal);
    expect(receive.mock.calls).toEqual([[{ type: 'phase', phase: 'flights' }], [{ type: 'complete' }]]);
    expect(apiClient.post).toHaveBeenLastCalledWith(expect.any(String), {}, expect.objectContaining({ timeout: 600_000, signal, adapter: 'xhr' }));
  });

  it('rejects failures raised by stream validation', async () => {
    const failure = new Error('Invalid event');
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: '{"type":"invalid"}\n' });
    await expect(mailIngestApi.gmailDiscover(() => { throw failure; })).rejects.toBe(failure);
  });
});
