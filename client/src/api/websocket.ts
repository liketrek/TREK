// Singleton WebSocket manager for real-time collaboration

import { useServerVersionStore } from '../store/serverVersionStore'

type WebSocketListener = (event: Record<string, unknown>) => void
type RefetchCallback = (tripId: string) => void

let socket: WebSocket | null = null
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let reconnectDelay = 1000
const MAX_RECONNECT_DELAY = 30000
const listeners = new Set<WebSocketListener>()
const activeTrips = new Set<string>()

/**
 * Studio books this tab has open, so presence survives a reconnect.
 *
 * Same reasoning as `activeTrips`: the server forgets the room when the socket
 * dies, and without rejoining, everyone else keeps showing a pointer for
 * somebody who is no longer there.
 */
const activeBooks = new Set<string>()
let shouldReconnect = false
let refetchCallback: RefetchCallback | null = null
let mySocketId: string | null = null
let connecting = false
// Bumped by disconnect(): a connect that was still waiting for its token when
// the user logged out must not open a socket afterwards.
let generation = 0
/** Hook run before refetchCallback on reconnect. Awaited so mutations land first. */
let preReconnectHook: (() => Promise<void>) | null = null

export function getSocketId(): string | null {
  return mySocketId
}

/** Trip ids the app currently has open (joined). Used to re-hydrate the active
 *  trip's store after the network comes back via the `online` event. */
export function getActiveTrips(): string[] {
  return Array.from(activeTrips)
}

export function setRefetchCallback(fn: RefetchCallback | null): void {
  refetchCallback = fn
}

/**
 * Register a hook that runs (and is awaited) before the refetch callback
 * fires on WS reconnect.  Use this to flush the mutation queue so queued
 * local writes reach the server before the app reads back canonical state.
 * Pass null to clear.
 */
export function setPreReconnectHook(fn: (() => Promise<void>) | null): void {
  preReconnectHook = fn
}

function getWsUrl(wsToken: string): string {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${protocol}://${location.host}/ws?token=${wsToken}`
}

async function fetchWsToken(started: number): Promise<string | null> {
  try {
    const resp = await fetch('/api/auth/ws-token', {
      method: 'POST',
      credentials: 'include',
    })
    if (resp.status === 401) {
      // Session expired, stop reconnecting. A late answer to a session that has
      // been signed out says nothing about the one signed in since.
      if (started === generation) shouldReconnect = false
      return null
    }
    if (!resp.ok) return null
    const { token } = await resp.json()
    return token as string
  } catch {
    return null
  }
}

function handleMessage(event: MessageEvent): void {
  try {
    const parsed = JSON.parse(event.data)
    if (parsed.type === 'welcome') {
      mySocketId = parsed.socketId
      useServerVersionStore.getState().note(parsed.version)
      return
    }
    listeners.forEach(fn => {
      try { fn(parsed) } catch (err: unknown) { console.error('WebSocket listener error:', err) }
    })
  } catch (err: unknown) {
    console.error('WebSocket message parse error:', err)
  }
}

function scheduleReconnect(): void {
  if (reconnectTimer) return
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    if (shouldReconnect) {
      void connectInternal(true)
    }
  }, reconnectDelay)
  reconnectDelay = Math.min(reconnectDelay * 2, MAX_RECONNECT_DELAY)
}

async function connectInternal(_isReconnect = false): Promise<void> {
  if (connecting) return
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return
  }

  connecting = true
  const started = generation
  const wsToken = await fetchWsToken(started)
  // Logged out while the token was on its way: opening now would leave a socket
  // authenticated as the previous user, which the next login would reuse. The
  // flag is left alone too, it may belong to that login's own request by now.
  if (started !== generation) return
  connecting = false
  if (!shouldReconnect) return

  if (!wsToken) {
    if (shouldReconnect) scheduleReconnect()
    return
  }

  const url = getWsUrl(wsToken)
  socket = new WebSocket(url)

  socket.onopen = () => {
    reconnectDelay = 1000
    sendPresence()
    activeBooks.forEach(journeyId => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'book:join', journeyId }))
      }
    })
    if (activeTrips.size > 0) {
      activeTrips.forEach(tripId => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'join', tripId }))
        }
      })
      if (refetchCallback) {
        const doRefetch = () => {
          activeTrips.forEach(tripId => {
            try { refetchCallback!(tripId) } catch (err: unknown) {
              console.error('Failed to refetch trip data on reconnect:', err)
            }
          })
        }
        // Flush queued mutations first so local writes land before server read-back.
        // If the hook fails, still refetch to keep the UI correct.
        if (preReconnectHook) {
          void preReconnectHook().catch(console.error).then(doRefetch)
        } else {
          doRefetch()
        }
      }
    }
  }

  socket.onmessage = handleMessage

  socket.onclose = () => {
    socket = null
    if (shouldReconnect) {
      scheduleReconnect()
    }
  }

  socket.onerror = () => {
    // onclose will fire after onerror, reconnect handled there
  }
}

/**
 * Tells the server whether this tab is in front. Online, in the admin's user
 * list, means a tab someone is looking at, not one left open in the
 * background, and while one is in front the server keeps the account's
 * last activity current.
 */
function sendPresence(): void {
  if (!socket || socket.readyState !== WebSocket.OPEN || typeof document === 'undefined') return
  socket.send(JSON.stringify({ type: 'presence', visible: document.visibilityState === 'visible' }))
}

/**
 * The network came back or the tab became visible: a socket waiting out its
 * backoff (up to 30 s) reconnects now. Does nothing while logged out or while
 * a socket is open or opening.
 */
export function reconnectNow(): void {
  if (!shouldReconnect) return
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return
  connect()
}

export function connect(): void {
  shouldReconnect = true
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', sendPresence)
  reconnectDelay = 1000
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  void connectInternal(false)
}

export function disconnect(): void {
  shouldReconnect = false
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', sendPresence)
  generation++
  // A token request still out belongs to the old generation and is ignored when
  // it answers, so it must not hold back the next login's connect.
  connecting = false
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  activeTrips.clear()
  activeBooks.clear()
  if (socket) {
    socket.onclose = null
    socket.close()
    socket = null
  }
}

export function joinTrip(tripId: number | string): void {
  activeTrips.add(String(tripId))
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'join', tripId: String(tripId) }))
  }
}

export function leaveTrip(tripId: number | string): void {
  activeTrips.delete(String(tripId))
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'leave', tripId: String(tripId) }))
  }
}

/**
 * Open a Studio book — presence and pointers, for as long as the editor is up.
 */
export function joinBook(journeyId: number | string): void {
  activeBooks.add(String(journeyId))
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'book:join', journeyId: String(journeyId) }))
  }
}

export function leaveBook(journeyId: number | string): void {
  activeBooks.delete(String(journeyId))
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'book:leave', journeyId: String(journeyId) }))
  }
}

/**
 * Where this tab's pointer is, in millimetres on the spread.
 *
 * Dropped silently when the socket is not open. A pointer is worth nothing a
 * moment later, so there is nothing to queue and nothing to retry — the next
 * one is along in a tenth of a second.
 */
export function sendBookCursor(
  journeyId: number | string,
  spreadIndex: number,
  x: number | null,
  y: number | null,
): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) return
  socket.send(JSON.stringify({ type: 'book:cursor', journeyId: String(journeyId), spreadIndex, x, y }))
}

export function addListener(fn: WebSocketListener): void {
  listeners.add(fn)
}

export function removeListener(fn: WebSocketListener): void {
  listeners.delete(fn)
}
