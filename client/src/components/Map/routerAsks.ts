/**
 * How many questions a router has answered in this tab: OSRM, a Valhalla (the relay
 * included) or a plugin's route provider. A route the cache answers adds nothing.
 *
 * The rounds that pace their requests (the whole trip's route, the road trip rail)
 * compare this before and after a leg to tell a leg that went out from one the cache
 * answered. They used to go by how long the leg took, and a leg read back from the
 * device after a reload often takes longer than that guess allowed on a page busy
 * drawing the map, so every leg waited out a request's pause and the trip filled in
 * as slowly as one never routed before (#3228).
 */
let answered = 0;

/**
 * Whether a failed question still reached a router: an axios error that carries the
 * router's reply. A fetch that throws never got one (offline, an unknown host, a refused
 * connection, a question given up).
 */
function cameBackWithAnswer(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'response' in err && Boolean(err.response);
}

/**
 * Waits for a question to a router and notes it once the router answered, whatever it
 * said, a refusal or a rate limit included. A question that never reached one adds
 * nothing, so a round that cannot reach any router (offline above all) ends at once
 * instead of waiting a request's pause after every leg.
 */
export async function routerAnswer<T>(question: Promise<T>): Promise<T> {
  try {
    const answer = await question;
    answered += 1;
    return answer;
  } catch (err) {
    if (cameBackWithAnswer(err)) answered += 1;
    throw err;
  }
}

/** Questions a router has answered so far; only the difference between two readings means anything. */
export function routerAsks(): number {
  return answered;
}
