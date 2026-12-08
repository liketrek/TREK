/** OpenCode's own host; OpenCode Go and Zen answer under it at more than one path. */
const OPENCODE_HOST = 'opencode.ai';

function isOpenCodeHost(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname === OPENCODE_HOST;
  } catch {
    return false;
  }
}

/**
 * The session header OpenCode routes a conversation by. It refuses a chat
 * request without one (400 MissingSessionID, #3322), so a request to its host
 * names the session it belongs to, the same value for every request of one
 * conversation. Any other server gets nothing extra.
 */
export function openCodeSessionHeaders(baseUrl: string, session: string): Record<string, string> {
  return isOpenCodeHost(baseUrl) ? { 'x-opencode-session': session } : {};
}
