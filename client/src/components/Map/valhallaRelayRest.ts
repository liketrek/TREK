/**
 * Where the TREK routing relay's rest outlives the page. Without it every reload, every
 * new tab and every reopened app put the first day it routed to a relay that had just said
 * it could not answer, and that day waited for the refusal again before its kept road
 * showed (#3228). The relay is the instance's, so its rest holds for every tab of this
 * device and ends when it would have; a device that cannot store it simply asks again.
 */
const RELAY_REST_KEY = 'trek_valhalla_relay_rest';

/** Until when the relay rests, as kept on this device; 0 when it does not. */
export function keptRelayRest(): number {
  try {
    const until = Number(localStorage.getItem(RELAY_REST_KEY));
    return Number.isFinite(until) && until > Date.now() ? until : 0;
  } catch {
    // No storage here (a private window, a blocked origin): the relay is asked again.
    return 0;
  }
}

/** Keeps the relay's rest on this device until then; 0 forgets it. */
export function keepRelayRest(until: number): void {
  try {
    if (until > 0) localStorage.setItem(RELAY_REST_KEY, String(until));
    else localStorage.removeItem(RELAY_REST_KEY);
  } catch {
    // No storage here: the rest holds for this page only.
  }
}
