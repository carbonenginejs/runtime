// The graph's handlers for members that hold objects, or lists, maps and vectors of values. A leaf value has none:
// its row's BlueVariable converts and compares it (CjsGraph.value*). Until E2 replaces these with Carbon's own walks.
import { CjsGraphTypeArray } from "./CjsGraphTypeArray.js";
import { CjsGraphTypeInvalid } from "./CjsGraphTypeInvalid.js";
import { CjsGraphTypeIRoot } from "./CjsGraphTypeIRoot.js";
import { CjsGraphTypeList } from "./CjsGraphTypeList.js";
import { CjsGraphTypeMap } from "./CjsGraphTypeMap.js";
import { CjsGraphTypeObject } from "./CjsGraphTypeObject.js";
import { CjsGraphTypeValues } from "./CjsGraphTypeValues.js";
import { CjsGraphTypeValuesMap } from "./CjsGraphTypeValuesMap.js";

export {
  CjsGraphTypeArray, CjsGraphTypeInvalid, CjsGraphTypeIRoot, CjsGraphTypeList, CjsGraphTypeMap, CjsGraphTypeObject,
  CjsGraphTypeValues, CjsGraphTypeValuesMap
};

/** The handlers, built on first use: the object handlers and CjsGraph import each other. */
let handlers = null;

/**
 * The one handler of a name (CjsGraph._handlerOf names them by the row's type).
 *
 * @param {string} name The handler's name.
 * @returns {object} The handler.
 */
export function getGraphHandler(name)
{
  handlers ??= {
    array: new CjsGraphTypeArray(), invalid: new CjsGraphTypeInvalid(), iroot: new CjsGraphTypeIRoot(),
    list: new CjsGraphTypeList(), map: new CjsGraphTypeMap(), object: new CjsGraphTypeObject(),
    values: new CjsGraphTypeValues(), valuesMap: new CjsGraphTypeValuesMap()
  };

  return handlers[name];
}
