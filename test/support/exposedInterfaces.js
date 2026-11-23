// The interfaces a class's exposure maps, read from the npm/dist copy's records (exposedInterfacesOf.js).
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { exposedInterfacesOf } from "./exposedInterfacesOf.js";

/**
 * The classes a class's exposure maps, in QueryThisInterface's order, from the npm/dist copy; empty for a class with
 * no record in its ancestry.
 *
 * @type {(Constructor: Function) => Set<Function>}
 */
export const exposedInterfaces = exposedInterfacesOf(CjsGraph, ClassInfo);
