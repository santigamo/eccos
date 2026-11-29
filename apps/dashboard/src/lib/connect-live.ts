/**
 * What the console has actually observed of one Embedded Signup attempt, each
 * fact with the moment it was seen. Nothing here is estimated: Meta's window is
 * opaque.
 *
 * - `openedAt`: the browser handed us Meta's window, or Meta's window posted a session event.
 * - `finishedAt`: Meta's FINISH session event, or `FB.login` returned a code.
 * - `connected`: the exchange registered the number (provisioning answered).
 */
export type ConnectLive = {
  launchedAt?: number;
  openedAt?: number;
  finishedAt?: number;
  connected?: { at: number; phone: string };
};

/** A step's state in a stepper: done, the current one, or still to come. */
export type LiveState = "done" | "now" | "next";
