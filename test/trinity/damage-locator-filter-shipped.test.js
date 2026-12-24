// Damage-locator filtering on a shipped hull (EveSpaceObject2.cpp:2000-2130): the abc1_t1 hull's .gr2 geometry is the
// occluder of its own SOF damage locators. A .gr2 geometry's ray caster walks the resident meshes (TriGeometryRes
// PrepareRayCaster), so the hull keeps its occluder where Carbon, which makes ray casters only for .cmf geometry, drops
// it. Each locator casts one ray per opaque area along its +Y axis; the shipped locators all face out of the hull, so
// none is occluded or backfacing and all 35 stay enabled, while the same rays cast inward all hit the hull.
//
// Real content from tools-core (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); skips when it is not running.
import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/index.js";
import { EveLocatorSets, EveSpaceObject2, Tr2Mesh, Tr2MeshArea } from "../../npm/dist/trinity/index.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { configureResourceManager } from "../support/configuredResMan.js";
import "../support/frameLoop.js";

const SERVER = process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510";

/**
 * The abc1_t1 hull's SOF record, or the reason to skip.
 *
 * @returns {Promise<{record: object}|{skip: string}>} The record or the skip reason.
 */
async function Hull()
{
  try
  {
    const answer = await fetch(`${SERVER}/eve/latest/sof/hulls/abc1_t1`, { signal: AbortSignal.timeout(60000) });
    if (!answer.ok) return { skip: `tools-core answered ${answer.status}` };
    return { record: await answer.json() };
  }
  catch (error)
  {
    return { skip: `needs tools-core at ${SERVER} (${error.message})` };
  }
}

const hull = await Hull();

let previous;
afterEach(() => { if (previous) { blue.resMan.Clear(); blue.resMan = previous; } });

test("abc1_t1's .gr2 hull filters its damage locators", { skip: hull.skip ?? false, timeout: 300000 }, async () =>
{
  const record = hull.record;
  previous = blue.resMan;
  await configureResourceManager(new BlueResMan());
  blue.resMan.SetSource({
    async Read(path)
    {
      const answer = await fetch(`${SERVER}/eve/latest/resources/${path.replace("res:/", "")}`, { signal: AbortSignal.timeout(120000) });
      return answer.ok ? new Uint8Array(await answer.arrayBuffer()) : null;
    }
  });

  const geometry = new TriGeometryRes();
  geometry.Initialize(record.geometryResFilePath, "gr2");
  await blue.resMan.Ready(geometry);

  const mesh = new Tr2Mesh();
  for (const opaque of record.opaqueAreas)
  {
    const area = new Tr2MeshArea();
    area.index = opaque.index;
    area.count = opaque.count;
    mesh.opaqueAreas.push(area);
  }
  mesh.SetGeometryRes(geometry);

  const object = new EveSpaceObject2();
  object.mesh = mesh;
  object.SetBoundingSphereInformation(record.boundingSphere);
  const damage = new EveLocatorSets();
  damage.SetName("damage");
  const locators = record.locatorSets.find(set => set.name === "damage").locators;
  damage.Append(locators.map(locator => ({ position: locator.position, direction: locator.rotation, boneIndex: locator.boneIndex })));
  object.locatorSets.push(damage);

  const cast = [];
  const walk = geometry.GetIntersectionPoints.bind(geometry);
  geometry.GetIntersectionPoints = (...args) => { cast.push(args[3]); return walk(...args); };

  object.RunDamageLocatorFilter();
  for (let frame = 0; frame < 100 && object._damageFilterState !== 0; frame++)
  {
    object.UpdateDamageLocatorFilter();
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.equal(object._damageFilterState, 0, "the filter finished");

  assert.equal(cast.length, locators.length * record.opaqueAreas.length, "one ray per locator and opaque area");
  assert.deepEqual(object._damageLocatorEnabled, locators.map(() => true));

  let inward = 0;
  for (const locator of locators)
  {
    const direction = vec3.transformQuat(vec3.create(), [ 0, 1, 0 ], locator.rotation);
    const origin = vec3.scaleAndAdd(vec3.create(), locator.position, direction, 0.1);
    const back = vec3.negate(vec3.create(), direction);
    if (record.opaqueAreas.some(area => walk(origin, back, {}, area.index, Infinity))) inward++;
  }
  assert.equal(inward, locators.length, "every locator sits on the hull");
});
