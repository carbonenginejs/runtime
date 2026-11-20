import { CjsGraph } from "../global/graph/CjsGraph.js";
import { ResourceHandlerMode } from "../global/consts/resourceHandlerMode.js";

/**
 * The one plan GetResources walks: classes whose instances are resources, entered through every typed member that
 * keeps its target alive (graph plan § 2.5). That is embed, ref and refWeak: refWeak is Carbon's IROOTPTR, a strong
 * reference that Destruct does not end, and it is how a texture parameter holds its texture. A weak member (Carbon's
 * IROOTWEAKREF) is never followed, and a structure list is never entered: its items are records, not objects.
 *
 * @type {object}
 */
const resourceSelection = CjsGraph.compileSelection({
  matchClass: info => info.ctor.resourceHandlerMode === ResourceHandlerMode.RESOURCE,
  edges: [ "embed", "ref", "refWeak" ],
  acceptMember: member => member.iid !== "IBlueStructureList"
});

/**
 * The array the running GetResources fills; Collect pushes into it, so no closure is made per call.
 * @type {?Array<*>}
 */
let collecting = null;

/**
 * The plan's visitor: one resource, into the array being filled.
 * @param {object} resource A matched resource.
 * @returns {void}
 */
function Collect(resource)
{
  collecting.push(resource);
}

/**
 * Collects the unique resources reachable from an object, including a
 * resource root, and follows resource dependencies, since resources are graph
 * edges like any other. Replaces the supplied array's contents and returns it.
 *
 * Ours: Carbon has no such collector. It is `CjsGraph.select` with the resource
 * plan, which visits each object once and skips branches whose classes cannot
 * reach a resource. Resources are listed in the walk's order.
 *
 * @param {object|null} root Root whose declared graph is visited.
 * @param {Array<*>} out Replaced output array.
 * @returns {Array<*>} The supplied output array.
 */
export function GetResources(root, out)
{
  out.length = 0;
  if (!root) return out;

  // A getter or visitor may run a GetResources of its own; the outer array is restored after it.
  const outer = collecting;
  collecting = out;
  try
  {
    CjsGraph.select(root, resourceSelection, Collect);
  }
  finally
  {
    collecting = outer;
  }
  return out;
}
