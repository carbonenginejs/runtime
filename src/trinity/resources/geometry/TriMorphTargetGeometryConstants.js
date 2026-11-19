// Source: trinity/trinity/Resources/TriGeometryRes.h
// Schema: format-carbon resources/TriMorphTargetGeometryConstants.json; maintained by the runtime resource layer.
import { CjsSchema, type, meta } from "#schema";

/**
 * Data record mirroring Carbon's morph-target geometry constants: vertex-buffer stride, position/tangent offsets and types, and vertex count.
 *
 * @carbon
 */
export class TriMorphTargetGeometryConstants
{

  /**
   * vertexBufferStride (uint32_t). Carbon leaves it unset (TriGeometryRes.h:91).
   *
   * @carbon
   */
  vertexBufferStride = 0;

  /**
   * positionOffset (uint32_t). Carbon leaves it unset (TriGeometryRes.h:93).
   *
   * @carbon
   */
  positionOffset = 0;

  /**
   * positionType (uint32_t). Carbon leaves it unset (TriGeometryRes.h:94).
   *
   * @carbon
   */
  positionType = 0;

  /**
   * tangentOffset (uint32_t). Carbon leaves it unset (TriGeometryRes.h:96).
   *
   * @carbon
   */
  tangentOffset = 0;

  /**
   * tangentType (uint32_t). Carbon leaves it unset (TriGeometryRes.h:97).
   *
   * @carbon
   */
  tangentType = 0;

  /**
   * vertexCount (uint32_t). Carbon leaves it unset (TriGeometryRes.h:99).
   *
   * @carbon
   */
  vertexCount = 0;

}

CjsSchema.decorateField(TriMorphTargetGeometryConstants, "vertexBufferStride", type.uint32);
CjsSchema.decorateField(TriMorphTargetGeometryConstants, "positionOffset", type.uint32);
CjsSchema.decorateField(TriMorphTargetGeometryConstants, "positionType", type.uint32);
CjsSchema.decorateField(TriMorphTargetGeometryConstants, "tangentOffset", type.uint32);
CjsSchema.decorateField(TriMorphTargetGeometryConstants, "tangentType", type.uint32);
CjsSchema.decorateField(TriMorphTargetGeometryConstants, "vertexCount", type.uint32);
meta.define("TriMorphTargetGeometryConstants")(TriMorphTargetGeometryConstants);
