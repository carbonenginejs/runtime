// Source: trinity/trinity/Resources/TriGeometryRes.h
// Schema: format-carbon resources/AudioGeometryResData.json; maintained by Trinity geometry.
import { CjsSchema, type, meta } from "#schema";
import { vec3 } from "#math/vec3";

/**
 * Data record mirroring Carbon's per-mesh audio-geometry block: an id plus the vertices, indices, and min/max bounds consumed by audio occlusion.
 *
 * @carbon
 */
export class AudioGeometryResData
{

  /**
   * m_id (uint64_t)
   *
   * @carbon
   */
  id = 0;

  /**
   * m_vertices (std::vector<Vector3>)
   *
   * @carbon
   */
  vertices = [];

  /**
   * m_indices (std::vector<uint32_t>)
   *
   * @carbon
   */
  indices = [];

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
   * s_nextId (static std::atomic<uint64_t>)
   *
   * @carbon
   */
  s_nextId = null;

}

CjsSchema.decorateField(AudioGeometryResData, "id", type.uint64);
CjsSchema.decorateField(AudioGeometryResData, "vertices", type.vec3.array());
CjsSchema.decorateField(AudioGeometryResData, "indices", type.uint32.array());
CjsSchema.decorateField(AudioGeometryResData, "minBounds", type.vec3);
CjsSchema.decorateField(AudioGeometryResData, "maxBounds", type.vec3);
CjsSchema.decorateField(AudioGeometryResData, "s_nextId", type.rawStruct("static std::atomic<uint64_t>"));
meta.define("AudioGeometryResData")(AudioGeometryResData);
