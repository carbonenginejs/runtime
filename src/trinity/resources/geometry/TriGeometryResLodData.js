// Source: trinity/trinity/Resources/TriGeometryRes.h
// Schema: format-carbon resources/TriGeometryResLodData.json; maintained by the runtime resource layer.
import { type, meta } from "#schema";

/**
 * Data record mirroring Carbon's per-LOD geometry block: mesh reference, naming and screen-size selection data, vertex/primitive counts, UV densities, areas, and buffer-allocation references.
 *
 * @carbon
 */
export class TriGeometryResLodData
{

  /**
   * m_mesh (TriGeometryResMeshData*)
   *
   * @carbon
   */
  mesh = null;

  /**
   * m_grannyMeshIndex (int32_t)
   *
   * @carbon
   */
  grannyMeshIndex = 0;

  /**
   * m_name (std::string)
   *
   * @carbon
   */
  name = "";

  /**
   * m_originalLodIndex (int32_t)
   *
   * @carbon
   */
  originalLodIndex = 0;

  /**
   * m_maxScreenSize (float)
   *
   * @carbon
   */
  maxScreenSize = 0;

  /**
   * m_vertexCount (unsigned int)
   *
   * @carbon
   */
  vertexCount = 0;

  /**
   * m_primitiveCount (unsigned int)
   *
   * @carbon
   */
  primitiveCount = 0;

  /**
   * m_uvDensities (std::vector<float>)
   *
   * @carbon
   */
  uvDensities = [];

  /**
   * m_areas (TrackableStdVector<TriGeometryResAreaData>)
   *
   * @carbon
   */
  areas = null;

  /**
   * m_allocationsValid (bool)
   *
   * @carbon
   */
  allocationsValid = false;

  /**
   * m_vertexAllocation (Tr2SuballocatedBuffer::Allocation)
   *
   * @carbon
   */
  vertexAllocation = null;

  /**
   * m_indexAllocation (Tr2SuballocatedBuffer::Allocation)
   *
   * @carbon
   */
  indexAllocation = null;

  /**
   * m_morphTargetAllocation (Tr2SuballocatedBuffer::Allocation)
   *
   * @carbon
   */
  morphTargetAllocation = null;

  /**
   * m_morphTargetNames (std::vector<std::string>)
   *
   * @carbon
   */
  morphTargetNames = [];

  /**
   * m_morphTargetDeformationAmounts (std::vector<float>)
   *
   * @carbon
   */
  morphTargetDeformationAmounts = [];

  /**
   * m_isBakedMorphTarget (std::vector<bool>)
   *
   * @carbon
   */
  isBakedMorphTarget = [];

  /**
   * m_morphVertexDeclaration (unsigned int)
   *
   * @carbon
   */
  morphVertexDeclaration = 0;

  /**
   * m_bytesPerMorphTargetVertex (unsigned int)
   *
   * @carbon
   */
  bytesPerMorphTargetVertex = 0;

  /**
   * m_reversedIndicesValid (bool)
   *
   * @carbon
   */
  reversedIndicesValid = false;

  /**
   * m_reversedIndexAllocation (Tr2SuballocatedBuffer::Allocation)
   *
   * @carbon
   */
  reversedIndexAllocation = null;

  /**
   * Ours: the edge-list allocation wireframe draws use, built on the first
   * wireframe draw (TriGeometryResAllocations.CreateLodWireframeIndices). Carbon
   * draws wireframe through the fill-mode render state and needs none.
   */
  wireframeIndexAllocation = null;

}

meta.decorateField(TriGeometryResLodData, "mesh", type.object.ref.weak("TriGeometryResMeshData"));
meta.decorateField(TriGeometryResLodData, "grannyMeshIndex", type.int32);
meta.decorateField(TriGeometryResLodData, "name", type.string);
meta.decorateField(TriGeometryResLodData, "originalLodIndex", type.int32);
meta.decorateField(TriGeometryResLodData, "maxScreenSize", type.float32);
meta.decorateField(TriGeometryResLodData, "vertexCount", type.uint32);
meta.decorateField(TriGeometryResLodData, "primitiveCount", type.uint32);
meta.decorateField(TriGeometryResLodData, "uvDensities", type.float32.array());
meta.decorateField(TriGeometryResLodData, "areas", type.object.embed.array("TriGeometryResAreaData"));
meta.decorateField(TriGeometryResLodData, "allocationsValid", type.boolean);
meta.decorateField(TriGeometryResLodData, "vertexAllocation", type.object.embed("Tr2SuballocatedBufferAllocation"));
meta.decorateField(TriGeometryResLodData, "indexAllocation", type.object.embed("Tr2SuballocatedBufferAllocation"));
meta.decorateField(TriGeometryResLodData, "morphTargetAllocation", type.object.embed("Tr2SuballocatedBufferAllocation"));
meta.decorateField(TriGeometryResLodData, "morphTargetNames", type.string.array());
meta.decorateField(TriGeometryResLodData, "morphTargetDeformationAmounts", type.float32.array());
meta.decorateField(TriGeometryResLodData, "isBakedMorphTarget", type.boolean.array());
meta.decorateField(TriGeometryResLodData, "morphVertexDeclaration", type.uint32);
meta.decorateField(TriGeometryResLodData, "bytesPerMorphTargetVertex", type.uint32);
meta.decorateField(TriGeometryResLodData, "reversedIndicesValid", type.boolean);
meta.decorateField(TriGeometryResLodData, "reversedIndexAllocation", type.object.embed("Tr2SuballocatedBufferAllocation"));
meta.define("TriGeometryResLodData")(TriGeometryResLodData);
