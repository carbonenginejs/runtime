// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.cpp
import { DictReader } from "#blue/formats/graph/DictReader";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The light one haze item contributes, carrying its booster-gain influence flag,
 * light profile and the bone matrix resolved for it each frame.
 */
@meta.carbon("EveHazeSetLight")
export class EveHazeSetLight
{
  @meta.mapAttribute(meta.PERSISTONLY)
  @type.object.embed("LightData")
  lightData = new LightData();

  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.uint32
  index = 0;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.boolean
  boosterGainInfluence = false;

  @type.mat4
  boneMatrix = mat4.create();

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Builds a haze light from a SOF-authored description, taking the light
   * profile path from the description or, failing that, from the light data's
   * texture path.
   */
  static FromSOF(value)
  {
    const values = value ?? {};
    const light = new EveHazeSetLight();
    new DictReader({ declarations: true, initialize: false }).ReadInto(light, {
      ...values,
      lightProfilePath: String(values.lightProfilePath ?? values.lightData?.texturePath ?? "")
    }, null);
    return light;
  }
}
