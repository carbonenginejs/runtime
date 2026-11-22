// Source: trinity/trinity/Resources/TriGrannyRes.h
// Schema: format-carbon resources/Tr2GrannyIntersectionResult.json; maintained by the runtime resource layer.
import { exposure as be } from "#be";
import { type, meta } from "#schema";
import { IRoot } from "#blue";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";

/** Data record mirroring Carbon's Granny intersection-query result: hit position, normal, UV, bone index, and mesh/area indices with per-field presence flags. */
export class Tr2GrannyIntersectionResult
{

  /** m_result.position (Vector3) [READWRITE] */
  position = vec3.create();

  /** m_result.hasPosition (bool) [READWRITE] */
  hasPosition = false;

  /** m_result.normal (Vector3) [READWRITE] */
  normal = vec3.create();

  /** m_result.hasNormal (bool) [READWRITE] */
  hasNormal = false;

  /** m_result.uv (Vector2) [READWRITE] */
  uv = vec2.create();

  /** m_result.hasUv (bool) [READWRITE] */
  hasUv = false;

  /** m_result.boneIndex (int32_t) [READWRITE] */
  boneIndex = 0;

  /** m_result.hasBoneIndex (bool) [READWRITE] */
  hasBoneIndex = false;

  /** m_result.meshIndex (int32_t) [READWRITE] */
  meshIndex = 0;

  /** m_result.areaIndex (int32_t) [READWRITE] */
  areaIndex = 0;

}

meta.decorateField(Tr2GrannyIntersectionResult, "position", type.vec3);
meta.decorateField(Tr2GrannyIntersectionResult, "hasPosition", type.boolean);
meta.decorateField(Tr2GrannyIntersectionResult, "normal", type.vec3);
meta.decorateField(Tr2GrannyIntersectionResult, "hasNormal", type.boolean);
meta.decorateField(Tr2GrannyIntersectionResult, "uv", type.vec2);
meta.decorateField(Tr2GrannyIntersectionResult, "hasUv", type.boolean);
meta.decorateField(Tr2GrannyIntersectionResult, "boneIndex", type.int32);
meta.decorateField(Tr2GrannyIntersectionResult, "hasBoneIndex", type.boolean);
meta.decorateField(Tr2GrannyIntersectionResult, "meshIndex", type.int32);
meta.decorateField(Tr2GrannyIntersectionResult, "areaIndex", type.int32);
be.define({
  name: "Tr2GrannyIntersectionResult",
  // TriGrannyRes.h:25-26: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "position", be.READWRITE ],
    [ be.ATTR, "hasPosition", be.READWRITE ],
    [ be.ATTR, "normal", be.READWRITE ],
    [ be.ATTR, "hasNormal", be.READWRITE ],
    [ be.ATTR, "uv", be.READWRITE ],
    [ be.ATTR, "hasUv", be.READWRITE ],
    [ be.ATTR, "boneIndex", be.READWRITE ],
    [ be.ATTR, "hasBoneIndex", be.READWRITE ],
    [ be.ATTR, "meshIndex", be.READWRITE ],
    [ be.ATTR, "areaIndex", be.READWRITE ]
  ]
})(Tr2GrannyIntersectionResult);
