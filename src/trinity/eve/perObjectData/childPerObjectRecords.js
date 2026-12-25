// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildMesh.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildContainer.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildBehaviorSystem.cpp
//
// The per-object record pair every space-object CHILD keeps.
//
// Carbon declares an identical `EveSpaceObjectVSData m_vsData` /
// `EveSpaceObjectPSData m_psData` pair on EveChildMesh, EveChildContainer and
// EveChildBehaviorSystem, constructs them the same way, and fills them with the
// same three-step block: inherit the parent's structs, rebase the clip data by
// the child's own translation, then stamp the child's transforms. The block is
// shared here rather than copied four times; the records themselves stay owned
// by each class, as Carbon has them.
import { mat4 } from "#math/mat4";

import { RawData } from "../../core/rawData/RawData.js";


const INVERSE_SCRATCH = mat4.create();

/** Carbon fills the whole field then overwrites x/y, so the tail is 0. */
const DEFAULT_SHIP_DATA = Object.freeze([ 0, 1, 0, 1 ]);

/** m_psData.screenSize default (EveChildMesh.cpp:65). */
const DEFAULT_SCREEN_SIZE = Object.freeze([ 0.5, 0.5, 0.5, 1 ]);

// The fields the per-frame steps write, at their offsets, as Carbon assigns m_vsData / m_psData fields.
const VS_CLIP_DATA = RawData.FieldOffset("EveSpaceObjectVSData", "clipData");
const VS_WORLD = RawData.FieldOffset("EveSpaceObjectVSData", "worldTransform");
const VS_WORLD_LAST = RawData.FieldOffset("EveSpaceObjectVSData", "worldTransformLast");
const VS_INV_WORLD = RawData.FieldOffset("EveSpaceObjectVSData", "invWorldTransform");
const PS_CLIP_SPHERE_CENTER = RawData.FieldOffset("EveSpaceObjectPSData", "clipSphereCenter");
const PS_WORLD = RawData.FieldOffset("EveSpaceObjectPSData", "worldTransform");
const PS_WORLD_LAST = RawData.FieldOffset("EveSpaceObjectPSData", "worldTransformLast");
const PS_INV_WORLD = RawData.FieldOffset("EveSpaceObjectPSData", "invWorldTransform");


/**
 * A child's persistent record pair, with Carbon's constructor defaults applied:
 * shipData.y and .w are 1, and the PS record starts at a half screen size.
 * @returns {{vs: RawData, ps: RawData}}
 */
export function createChildPerObjectRecords()
{
  const vs = RawData.create("EveSpaceObjectVSData");
  const ps = RawData.create("EveSpaceObjectPSData");

  vs.Set("shipData", DEFAULT_SHIP_DATA);
  ps.Set("shipData", DEFAULT_SHIP_DATA);
  ps.Set("screenSize", DEFAULT_SCREEN_SIZE);

  return { vs, ps };
}


/**
 * Inherit the parent hull's per-object values, then move the clip data
 * inversely to the child's own translation so the clip sphere stays put in
 * world space (EveChildMesh.cpp:996-1029).
 *
 * @param {{vs: RawData, ps: RawData}} records - the child's own pair
 * @param {IEveSpaceObject2|null} parent - params.spaceObjectParent
 * @param {Float32Array} translation - the child's local translation
 * @returns {boolean} false when there is no space-object parent
 */
export function inheritParentPerObjectData(records, parent, translation)
{
  // Carbon null-checks the pointer only (EveChildMesh.cpp:996-998).
  if (!parent)
  {
    return false;
  }

  parent.GetPerObjectStructs(records.vs, records.ps);

  const vs = records.vs.GetData(), ps = records.ps.GetData();
  vs[VS_CLIP_DATA] = vs[VS_CLIP_DATA] - translation[0];
  vs[VS_CLIP_DATA + 1] = vs[VS_CLIP_DATA + 1] - translation[1];
  vs[VS_CLIP_DATA + 2] = vs[VS_CLIP_DATA + 2] - translation[2];
  ps[PS_CLIP_SPHERE_CENTER] = ps[PS_CLIP_SPHERE_CENTER] - translation[0];
  ps[PS_CLIP_SPHERE_CENTER + 1] = ps[PS_CLIP_SPHERE_CENTER + 1] - translation[1];
  ps[PS_CLIP_SPHERE_CENTER + 2] = ps[PS_CLIP_SPHERE_CENTER + 2] - translation[2];
  records.vs.Invalidate();
  records.ps.Invalidate();

  return true;
}


/**
 * Stamp the child's own transforms into both records (EveChildMesh.cpp:1048-1054).
 *
 * Carbon writes `invWorldTransform = Inverse( m_vsData.worldTransform )` - the
 * inverse of the ALREADY-TRANSPOSED matrix. By carbon-math-conventions F2 that
 * equals Transpose(Inverse(W)), so inverting the LOGICAL transform and letting
 * SetAndTranspose encode it produces the same bytes with one transpose less.
 *
 * @param {{vs: RawData, ps: RawData}} records - the child's own pair
 * @param {Float32Array} worldTransform - logical world transform
 * @param {Float32Array} lastWorldTransform - logical previous world transform
 */
export function stampChildTransforms(records, worldTransform, lastWorldTransform)
{
  if (!mat4.invert(INVERSE_SCRATCH, worldTransform))
  {
    mat4.identity(INVERSE_SCRATCH);
  }

  const vs = records.vs.GetData(), ps = records.ps.GetData();
  RawData.WriteTransposed(vs, VS_WORLD, worldTransform);
  RawData.WriteTransposed(vs, VS_WORLD_LAST, lastWorldTransform);
  RawData.WriteTransposed(vs, VS_INV_WORLD, INVERSE_SCRATCH);
  RawData.WriteTransposed(ps, PS_WORLD, worldTransform);
  RawData.WriteTransposed(ps, PS_WORLD_LAST, lastWorldTransform);
  RawData.WriteTransposed(ps, PS_INV_WORLD, INVERSE_SCRATCH);
  records.vs.Invalidate();
  records.ps.Invalidate();
}
