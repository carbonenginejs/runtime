import { afterEach } from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { EveSOFData } from "../../npm/dist/sof/index.js";

// TEST HELPER, not a runtime API.
//
// EveSOF loads its catalogue, its partial catalogue's record files and the
// documents a build inlines through blue.resMan.LoadObject, as Carbon's SOF
// loads through BeResMan. A test answers those loads from its fixtures by
// giving the installed manager this LoadObject; it is taken back after each test.

const restores = [];
afterEach(() =>
{
  while (restores.length) restores.pop()();
});

/**
 * Answers the installed manager's LoadObject with `load(path, init)` until the test ends.
 *
 * @param {(path: string, init: number) => *} load Answers one load; may return a promise.
 * @returns {{requests: string[]}} `requests` lists every path asked for, in order.
 */
export function installSofResMan(load)
{
  const resMan = blue.resMan;
  const own = Object.getOwnPropertyDescriptor(resMan, "LoadObject");
  const requests = [];
  resMan.LoadObject = async (path, init) =>
  {
    requests.push(path);
    return load(path, init);
  };
  restores.push(() =>
  {
    if (own) Object.defineProperty(resMan, "LoadObject", own);
    else delete resMan.LoadObject;
  });
  return { requests };
}

/**
 * The object resMan would build from a document's values, for a build that inlines it: EveSOF writes the
 * loaded object back as values. The classes the values name must be registered.
 *
 * @param {object|null|undefined} values Model values with `_type`, or nothing.
 * @returns {object|null} The object, or null.
 */
export function documentObject(values)
{
  return values === null || values === undefined ? null : CjsGraph.from(values._type, values);
}

/**
 * The EveSOFData resMan would build from a catalogue file, holding `values`' sections: EveSOFDataMgr.LoadData
 * refuses an object of another class, as Carbon's LoadObject<EveSOFData> does.
 *
 * @param {object} values The catalogue's sections (generic, hull, faction, ...).
 * @returns {EveSOFData} The catalogue object.
 */
export function sofCatalogue(values)
{
  return Object.assign(new EveSOFData(), values);
}
