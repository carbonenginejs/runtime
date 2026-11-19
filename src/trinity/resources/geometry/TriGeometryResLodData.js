// Source: trinity/trinity/Resources/TriGeometryRes.h
// Schema: format-carbon resources/TriGeometryResLodData.json; maintained by the runtime resource layer.
import { CjsSchema, type, meta } from "#schema";

/**
 * Data record mirroring Carbon's per-LOD geometry block: mesh reference, naming and screen-size selection data, vertex/primitive counts, UV densities, areas, and buffer-allocation references.
 *
 * @carbon
 */
export class TriGeometryResLodData
{

  /** m_mesh (TriGeometryResMeshData*) */
  mesh = null;

  /** m_grannyMeshIndex (int32_t) */
  grannyMeshIndex = 0;

  /** m_name (std::string) */
  name = "";

  /** m_originalLodIndex (int32_t) */
  originalLodIndex = 0;

  /** m_maxScreenSize (float) */
  maxScreenSize = 0;

  /** m_vertexCount (unsigned int) */
  vertexCount = 0;

  /** m_primitiveCount (unsigned int) */
  primitiveCount = 0;

  /** m_uvDensities (std::vector<float>) */
  uvDensities = [];

  /** m_areas (TrackableStdVector<TriGeometryResAreaData>) */
  areas = null;

  /** m_allocationsValid (bool) */
  allocationsValid = false;

  /** m_vertexAllocation (Tr2SuballocatedBuffer::Allocation) */
  vertexAllocation = null;

  /** m_indexAllocation (Tr2SuballocatedBuffer::Allocation) */
  indexAllocation = null;

  /** m_morphTargetAllocation (Tr2SuballocatedBuffer::Allocation) */
  morphTargetAllocation = null;

  /** m_morphTargetNames (std::vector<std::string>) */
  morphTargetNames = [];

  /** m_morphTargetDeformationAmounts (std::vector<float>) */
  morphTargetDeformationAmounts = [];

  /** m_isBakedMorphTarget (std::vector<bool>) */
  isBakedMorphTarget = [];

  /** m_morphVertexDeclaration (unsigned int) */
  morphVertexDeclaration = 0;

  /** m_bytesPerMorphTargetVertex (unsigned int) */
  bytesPerMorphTargetVertex = 0;

  /** m_reversedIndicesValid (bool) */
  reversedIndicesValid = false;

  /** m_reversedIndexAllocation (Tr2SuballocatedBuffer::Allocation) */
  reversedIndexAllocation = null;

  /**
   * Ours: the edge-list allocation wireframe draws use, built on the first
   * wireframe draw (TriGeometryResAllocations.CreateLodWireframeIndices). Carbon
   * draws wireframe through the fill-mode render state and needs none.
   */
  wireframeIndexAllocation = null;

}

CjsSchema.decorateField(TriGeometryResLodData, "mesh", type.object.ref.weak("TriGeometryResMeshData"));
CjsSchema.decorateField(TriGeometryResLodData, "grannyMeshIndex", type.int32);
CjsSchema.decorateField(TriGeometryResLodData, "name", type.string);
CjsSchema.decorateField(TriGeometryResLodData, "originalLodIndex", type.int32);
CjsSchema.decorateField(TriGeometryResLodData, "maxScreenSize", type.float32);
CjsSchema.decorateField(TriGeometryResLodData, "vertexCount", type.uint32);
CjsSchema.decorateField(TriGeometryResLodData, "primitiveCount", type.uint32);
CjsSchema.decorateField(TriGeometryResLodData, "uvDensities", type.float32.array());
CjsSchema.decorateField(TriGeometryResLodData, "areas", type.object.embed.array("TriGeometryResAreaData"));
CjsSchema.decorateField(TriGeometryResLodData, "allocationsValid", type.boolean);
CjsSchema.decorateField(TriGeometryResLodData, "vertexAllocation", type.object.embed("Tr2SuballocatedBufferAllocation"));
CjsSchema.decorateField(TriGeometryResLodData, "indexAllocation", type.object.embed("Tr2SuballocatedBufferAllocation"));
CjsSchema.decorateField(TriGeometryResLodData, "morphTargetAllocation", type.object.embed("Tr2SuballocatedBufferAllocation"));
CjsSchema.decorateField(TriGeometryResLodData, "morphTargetNames", type.string.array());
CjsSchema.decorateField(TriGeometryResLodData, "morphTargetDeformationAmounts", type.float32.array());
CjsSchema.decorateField(TriGeometryResLodData, "isBakedMorphTarget", type.boolean.array());
CjsSchema.decorateField(TriGeometryResLodData, "morphVertexDeclaration", type.uint32);
CjsSchema.decorateField(TriGeometryResLodData, "bytesPerMorphTargetVertex", type.uint32);
CjsSchema.decorateField(TriGeometryResLodData, "reversedIndicesValid", type.boolean);
CjsSchema.decorateField(TriGeometryResLodData, "reversedIndexAllocation", type.object.embed("Tr2SuballocatedBufferAllocation"));
meta.define("TriGeometryResLodData")(TriGeometryResLodData);
