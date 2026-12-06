/**
 * Auth gate — a single boolean the sync layer checks before touching the
 * offline DB. It lets logout disable all background sync (flush / syncAll /
 * periodic triggers) *before* awaiting the DB swap, so an in-flight loop can't
 * re-seed the database after the user has logged out.
 *
 * Kept separate from authStore to avoid an import cycle
 * (authStore → tripSyncManager → authStore).
 */
let _authed = false
let accountId: number | null = null
let accountRevision = 0
const accountListeners = new Set<(previous: number | null) => void>()

export function setAuthed(value: boolean): void {
  _authed = value
}

export function isAuthed(): boolean {
  return _authed
}

export function setSessionAccount(userId: number | null): void {
  if (accountId === userId) return
  const previous = accountId
  accountId = userId
  accountRevision += 1
  for (const listener of accountListeners) listener(previous)
}

/** Checks that work still belongs to the session that started it. */
export function trackAccountRequest(): () => boolean {
  const revision = accountRevision
  return () => revision === accountRevision
}

/** Checks both the active sync gate and the starting session. */
export function trackSyncSession(): () => boolean {
  const isCurrent = trackAccountRequest()
  return () => isAuthed() && isCurrent()
}

export function onSessionAccountChange(listener: (previous: number | null) => void): void {
  accountListeners.add(listener)
}
