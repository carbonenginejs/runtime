import { ClassInfo } from "../global/blueexposure/ClassInfo.js";
import { ResourceHandlerMode } from "../global/consts/resourceHandlerMode.js";
import { BlueClasses } from "./exposure/BlueClasses.js";

/**
 * Collects the unique resources reachable from an object, including a
 * resource root, and follows resource dependencies, since resources are graph
 * edges like any other. Replaces the supplied array's contents and returns it.
 *
 * Ours: Carbon has no such collector. The walk is the shape of Carbon's Find
 * functions (`FindInterface`, Find.cpp:352-396): an explicit stack, each object
 * visited once, children from `BlueClasses.enumerateChildren__OnChild` (the static body
 * of `blue.EnumerateChildren`; importing the `blue` instance here would be an
 * import cycle, since the holder's resource manager imports this module). Resources are listed
 * in that visit order.
 *
 * @param {object|null} root Root whose declared graph is visited.
 * @param {Array<*>} out] Replaced output array.
 * @returns {Array<*>} The supplied output array.
 */
export function GetResources(root, out)
{
  out.length = 0;
  if (!root) return out;

  const stack = [ root ];
  const seen = new Set();
  while (stack.length)
  {
    const obj = stack.pop();
    if (seen.has(obj)) continue;
    seen.add(obj);

    if (obj.constructor.resourceHandlerMode === ResourceHandlerMode.RESOURCE) out.push(obj);

    // Ours, for the resource watch and keep-alive: every reachable resource, also those only our members hold
    // (a light's profile, a mesh's low-resolution geometry), so it walks our rows as well as Carbon's.
    BlueClasses.enumerateChildren__OnChild(obj, child => stack.push(child), ClassInfo.typedOrigins);
  }
  return out;
}
