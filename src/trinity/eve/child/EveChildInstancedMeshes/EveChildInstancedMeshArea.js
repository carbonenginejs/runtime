// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h
//   struct MeshArea, nested in EveChildInstancedMeshes (line 73); flattened for
//   JS. Our name drops the donor's plural, so it reads as though Carbon had an
//   EveChildInstancedMesh type. It does not; renaming is blocked because SOF
//   writes this className into DNA documents as a string.
import { meta, type } from "#schema";


/**
 * One shader area of an instanced mesh: the effect, its batch type, the area
 * range within the mesh, its cached effect hash and the mesh-group handle it is
 * registered under.
 * The name stays because it is the SOF-persisted `_type` (EveSOF.js:2884), and SOF's layout is the sanctioned divergence.
 */
@meta.define({
  "name":"EveChildInstancedMeshes::MeshArea",
  "carbon":"EveChildInstancedMeshes::MeshArea",
  members: [
    [ meta.ATTR, "effect", meta.PERSIST ],
    [ meta.ATTR, "batchType", meta.PERSIST ],
    [ meta.ATTR, "areaIndex", meta.PERSIST ],
    [ meta.ATTR, "areaCount", meta.PERSIST ],
    [ meta.ATTR, "alphaCutout", meta.PERSIST ],
    [ meta.ATTR, "reversed", meta.PERSIST ],
    [ meta.ATTR, "effectHash", meta.READ ]
  ]
})
export class EveChildInstancedMeshArea
{

  /** Carbon: effect (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h:78).
   */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** MeshArea::batchType (TriBatchType) */
  @type.uint32
  batchType = 0;

  /** MeshArea::areaIndex (uint32_t) */
  @type.uint32
  areaIndex = 0;

  /** MeshArea::areaCount (uint32_t) */
  @type.uint32
  areaCount = 1;

  /** Carbon MeshArea::alphaCutout (h:78) - one-sided cutout areas are ignored
   * for backface classification when raycasting occluders. */
  @type.boolean
  alphaCutout = false;

  /** Carbon MeshArea::reversed (h:79) - winding-reversed areas flip the
   * backface test during occluder raycasts. */
  @type.boolean
  reversed = false;

  /** MeshArea::effectHash (uint64_t) */
  @type.uint64
  effectHash = 0;

  /** Carbon MeshArea::meshGroupHandle (EveChildInstancedMeshes.h:85) - an
   * opaque manager registration handle; runtime state, not persisted. */
  meshGroupHandle = null;
}
