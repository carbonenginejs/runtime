// Source: trinity/trinity/Resources/TriGeometryRes.h
// Schema: format-carbon resources/TriGeometryResMeshData.json; maintained by the runtime resource layer.
import { type, meta } from "#schema";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";

/**
 * Data record mirroring Carbon's per-mesh geometry block: name, vertex layout facts, bounds, joint bindings, audio geometry, decals, and the LOD list.
 *
 * @carbon
 */
export class TriGeometryResMeshData
{

  /**
   * m_name (std::string)
   *
   * @carbon
   */
  name = "";

  /**
   * m_vertexDeclarationHandle (unsigned int)
   *
   * @carbon
   */
  vertexDeclarationHandle = 0;

  /**
   * m_bytesPerVertex (unsigned int)
   *
   * @carbon
   */
  bytesPerVertex = 0xffffffff;

  /**
   * m_minBounds (Vector3)
   *
   * @carbon
   */
  minBounds = vec3.create();

  /**
   * m_maxBounds (Vector3)
   *
   * @carbon
   */
  maxBounds = vec3.create();

  /**
   * m_boundingSphere (Vector4)
   *
   * @carbon
   */
  boundingSphere = vec4.create();

  /**
   * m_jointBindings (TrackableStdVector<TriJointBinding>)
   *
   * @carbon
   */
  jointBindings = null;

  /**
   * m_audioGeometry (std::unique_ptr<AudioGeometryResData>)
   *
   * @carbon
   */
  audioGeometry = null;

  /**
   * m_decals (std::vector<std::shared_ptr<MeshDecalData>>)
   *
   * @carbon
   */
  decals = [];

  /**
   * m_lodMask (uint32_t)
   *
   * @carbon
   */
  lodMask = 0;

  /**
   * m_lods (TrackableStdVector<std::unique_ptr<TriGeometryResLodData>>)
   *
   * @carbon
   */
  lods = null;

}

meta.decorateField(TriGeometryResMeshData, "name", type.string);
meta.decorateField(TriGeometryResMeshData, "vertexDeclarationHandle", type.uint32);
meta.decorateField(TriGeometryResMeshData, "bytesPerVertex", type.uint32);
meta.decorateField(TriGeometryResMeshData, "minBounds", type.vec3);
meta.decorateField(TriGeometryResMeshData, "maxBounds", type.vec3);
meta.decorateField(TriGeometryResMeshData, "boundingSphere", type.vec4);
meta.decorateField(TriGeometryResMeshData, "jointBindings", type.object.embed.array("TriJointBinding"));
meta.decorateField(TriGeometryResMeshData, "audioGeometry", type.object.embed("AudioGeometryResData"));
meta.decorateField(TriGeometryResMeshData, "decals", type.array("MeshDecalData"));
meta.decorateField(TriGeometryResMeshData, "lodMask", type.uint32);
meta.decorateField(TriGeometryResMeshData, "lods", type.array("TriGeometryResLodData"));
meta.define("TriGeometryResMeshData")(TriGeometryResMeshData);
