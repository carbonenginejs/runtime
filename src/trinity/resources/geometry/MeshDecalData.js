// Source: trinity/trinity/Resources/TriGeometryRes.h
// Schema: format-carbon resources/MeshDecalData.json; maintained by the runtime resource layer.
//
// Declared as data rather than with decorators, so the resource tree loads from
// source without a transform. A decorated file anywhere under this folder forces
// every test importing the geometry barrel onto `npm/dist`, which is built code
// that can lag the source it is being used to check.
import { type, meta } from "#schema";
import { mat4 } from "#math";

/**
 * Data record mirroring Carbon's per-mesh decal block: an index-buffer allocation reference, a LOD mask, and the per-LOD decal ranges.
 *
 * @carbon
 */
export class MeshDecalData
{

  /**
   * m_inverseDecalMatrix (Matrix) - Carbon annotates it "used as a key".
   *
   * Two decals occupying the same volume select the same hull triangles, so
   * the built geometry is cached on the mesh and looked up by this matrix
   * (EveSpaceObjectDecal.cpp:620-631, 848-856). Without it the cache cannot be
   * consulted and every decal on a hull rebuilds - eleven times on a frigate.
   *
   * @carbon
   */
  inverseDecalMatrix = mat4.create();

  /**
   * m_indexBuffer (Tr2SuballocatedBuffer::Allocation, held by value, TriGeometryRes.h:136)
   *
   * @carbon
   */
  indexBuffer = null;

  /**
   * The index buffer reversed, drawn under a mirrored parent, as TriGeometryRes keeps a reversed copy of each mesh
   * LOD's indices (TriGeometryRes.cpp:2068-2085).
   *
   * Fix (EveSpaceObjectDecal.cpp:295-323; Carbon known defect CE-375): Carbon's decal holds only the one buffer, so a
   * decal on a mirrored part is culled.
   */
  reversedIndexBuffer = null;

  /**
   * m_lodMask (uint32_t)
   *
   * @carbon
   */
  lodMask = 0;

  /**
   * m_lods (std::vector<MeshDecalLodData>)
   *
   * @carbon
   */
  lods = [];

}

meta.decorateField(MeshDecalData, "inverseDecalMatrix", type.mat4);
meta.decorateField(MeshDecalData, "indexBuffer", type.object.embed("Tr2SuballocatedBufferAllocation"));
meta.decorateField(MeshDecalData, "reversedIndexBuffer", type.object.embed("Tr2SuballocatedBufferAllocation"));
meta.decorateField(MeshDecalData, "lodMask", type.uint32);
meta.decorateField(MeshDecalData, "lods", type.object.embed.array("MeshDecalLodData"));
meta.define("MeshDecalData")(MeshDecalData);
