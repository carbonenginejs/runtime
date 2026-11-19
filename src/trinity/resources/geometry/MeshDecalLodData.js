// Source: trinity/trinity/Resources/TriGeometryRes.h
// Schema: format-carbon resources/MeshDecalLodData.json; maintained by the runtime resource layer.
import { CjsSchema, type, meta } from "#schema";

/**
 * Data record mirroring Carbon's per-LOD decal range, holding the start index and primitive count for one decal LOD.
 *
 * @carbon
 */
export class MeshDecalLodData
{

  /**
   * m_startIndex (uint32_t)
   *
   * @carbon
   */
  startIndex = 0;

  /**
   * m_primitiveCount (uint32_t)
   *
   * @carbon
   */
  primitiveCount = 0;

}

CjsSchema.decorateField(MeshDecalLodData, "startIndex", type.uint32);
CjsSchema.decorateField(MeshDecalLodData, "primitiveCount", type.uint32);
meta.define("MeshDecalLodData")(MeshDecalLodData);
