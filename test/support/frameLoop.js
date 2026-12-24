import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
// TEST HELPER, not a runtime API.
//
// The host's frame loop. Prepares run only in resMan's per-frame Update, as
// Carbon's BlueResMan::Update; an application ticks it through blue.Tick
// (Graphene's demoFramePump), whose scheduler also runs resMan's byte-cache
// housekeeping and file watch each frame. A test that awaits a load without
// ticking itself imports this module, which runs those for the installed
// manager every millisecond until the file's tests finish. A test that drives
// them itself, on its own clock, holds the loop for its duration.
import { after } from "node:test";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";


let held = 0;

const frame = setInterval(() =>
{
  // A test may install a stub manager; only a real one is ticked.
  if (held === 0 && BeClasses.DynamicCast(blue.resMan, BlueResMan))
  {
    blue.resMan.Update();
    blue.resMan.HousekeepCaches();
    blue.resMan.UpdateWatched();
  }
}, 1);
after(() => clearInterval(frame));

/**
 * Stops the frame loop for one test, which then calls Update (or Wait), and the jobs it needs, itself.
 *
 * @param {import("node:test").TestContext} t The test, whose end resumes the loop.
 * @returns {void}
 */
export function HoldFrameLoop(t)
{
  held += 1;
  t.after(() => { held -= 1; });
}
