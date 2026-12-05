export const SESSION_ACTIVITY = Symbol('SESSION_ACTIVITY');

/** Persists the activity reported by a visible WebSocket tab. */
export interface SessionActivity {
  touchLastSeen(sessionId: string, now: string): Promise<void>;
}
