// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.cpp
import { DictReader } from "#blue/formats/graph/DictReader";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The light one banner contributes, carrying its saturation, light profile and
 * the bone matrix resolved for it each frame.
 */
@meta.carbon("EveBannerLight")
export class EveBannerLight
{
  @meta.mapAttribute(meta.PERSISTONLY)
  @type.object.embed("LightData")
  lightData = new LightData();

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.float32
  saturation = 1;

  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.uint32
  index = 0;

  @type.mat4
  boneMatrix = mat4.create();

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Builds a banner light from a SOF-authored description, taking the light
   * profile path from the description or, failing that, from the light data's
   * texture path.
   */
  static FromSOF(value)
  {
    const values = value ?? {};
    const light = new EveBannerLight();
    new DictReader({ declarations: true, initialize: false }).ReadInto(light, {
      ...values,
      lightProfilePath: String(values.lightProfilePath ?? values.lightData?.texturePath ?? "")
    }, null);
    return light;
  }
}
