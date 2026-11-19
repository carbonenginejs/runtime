// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveBoosterSet2.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveBoosterSet2.cpp
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";

/**
 * Carbon EveBoosterSet2::SingleBoosterData (h:274-283): one booster as
 * EveBoosterSet2::Add derives it (cpp:770-782). Carbon keeps these records
 * private and unmapped. They persist here so values carry the boosters
 * (docs: non-carbon-extensions.md).
 */
@meta.define({
  "name":"EveBoosterSet2::SingleBoosterData",
  "carbon":"EveBoosterSet2::SingleBoosterData",
  members: [
    [ meta.ATTR, "transform", meta.PERSIST ],
    [ meta.ATTR, "functionality", meta.PERSIST ],
    [ meta.ATTR, "lightPosition", meta.PERSIST ],
    [ meta.ATTR, "lightRadius", meta.PERSIST ],
    [ meta.ATTR, "lightPhase", meta.PERSIST ],
    [ meta.ATTR, "atlasIndex0", meta.PERSIST ],
    [ meta.ATTR, "atlasIndex1", meta.PERSIST ]
  ]
})
export class EveBoosterSet2SingleBoosterData
{

  /** transform (Matrix): the booster's local matrix. */
  @type.mat4
  transform = mat4.create();

  /** functionality (Vector4) */
  @type.vec4
  functionality = vec4.create();

  /** lightPosition (Vector3): (0, 0, -lightOffset) through the transform. */
  @type.vec3
  lightPosition = vec3.create();

  /** lightRadius (float): the larger X/Y basis length times the light scale. */
  @type.float32
  lightRadius = 0;

  /** lightPhase (float): GenerateBoosterLightPhase, an offset into the flicker noise table. */
  @type.float32
  lightPhase = 0;

  /** atlasIndex0 (uint32_t) */
  @type.uint32
  atlasIndex0 = 0;

  /** atlasIndex1 (uint32_t) */
  @type.uint32
  atlasIndex1 = 0;

}
