// A test that installs a new BlueOS keeps Blue's scheduler: its managers, walks and settings are registered once,
// when Blue is composed (src/blue/index.js), on blue.os.scheduler.
import { blue, BlueOS } from "../../npm/dist/blue/index.js";

/**
 * A new BlueOS holding Blue's existing scheduler.
 *
 * @returns {BlueOS} The OS.
 */
export function freshOS()
{
  const os = new BlueOS();
  os.scheduler = blue.os.scheduler;
  return os;
}
