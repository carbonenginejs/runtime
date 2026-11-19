import { CjsGraph } from "../global/graph/CjsGraph.js";
import { ResourceHandlerMode } from "../global/consts/resourceHandlerMode.js";

/**
 * The one selection GetResources walks: classes whose instances are resources, entered through every typed member
 * that keeps its target alive (graph plan § 2.5). That is embed, ref and refWeak: refWeak is Carbon's IROOTPTR, a
 * strong reference that Destruct does not end, and it is how a texture parameter holds its texture. A weak member
 * (Carbon's IROOTWEAKREF) is never followed, and a structure list is never entered: its items are records, not
 * objects. `CjsResManBudgetedWalk` reads its predicate, edges and member filter, so both walks enter the same
 * members.
 *
 * @type {object}
 */
export const resourceSelection = CjsGraph.compileSelection({
  matchClass: info => info.ctor.resourceHandlerMode === ResourceHandlerMode.RESOURCE,
  edges: [ "embed", "ref", "refWeak" ],
  acceptMember: member => member.iid !== "IBlueStructureList"
});

/**
 * Collects the unique resources reachable from an object, including a
 * resource root, and follows resource dependencies, since resources are graph
 * edges like any other. Replaces the supplied array's contents and returns it.
 *
 * Ours: Carbon has no such collector. It is a thin wrapper over the graph's
 * compiled selection (`CjsGraph.select`), which visits each object once and
 * prunes branches whose classes cannot reach a resource. Resources are listed in
 * the selection's traversal order.
 *
 * @param {object|null} root Root whose declared graph is visited.
 * @param {Array<*>} out Replaced output array.
 * @returns {Array<*>} The supplied output array.
 */
export function GetResources(root, out)
{
  out.length = 0;
  if (!root) return out;
  return CjsGraph.select(root, resourceSelection, out);
}
