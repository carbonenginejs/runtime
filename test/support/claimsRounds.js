// Drives the desMan's claims rounds for tests that run no blue.Tick: the scheduler starts a round only from RunWalks.

/**
 * Runs the desMan as blue.Tick would with no wait before a round, until `pending` returns false: a claims round while
 * entries wait for one, then a pending-delete pass. Fails after `limit` passes, so a change that stops entries ending
 * fails here instead of hanging the run.
 *
 * @param {import("../../npm/dist/blue/index.js").CjsBlueDesMan} desMan The desMan.
 * @param {() => boolean} pending Whether what the test waits on is still pending.
 * @param {number} [limit] The most passes to run.
 * @returns {void}
 */
export function runDesManUntil(desMan, pending, limit = 10000)
{
  for (let pass = 0; pass < limit && pending(); pass++)
  {
    if (desMan.GetClaimsWaiting() > 0) desMan.ProcessClaims();
    desMan.ProcessPendingDeletes();
  }

  if (pending()) throw new Error(`still pending after ${limit} desMan passes`);
}
