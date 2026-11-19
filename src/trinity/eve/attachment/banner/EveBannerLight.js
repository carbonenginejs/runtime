// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveBannerSet.cpp
import { CjsGraph } from "../../../../global/graph/CjsGraph.js";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The light one banner contributes, carrying its saturation, light profile and
 * the bone matrix resolved for it each frame.
 *
 * @carbon
 */
@meta.define({
  name: "EveBannerLight",
  members: [
    [ meta.ATTR, "lightData", meta.PERSISTONLY ],
    [ meta.ATTR, "saturation", meta.PERSISTONLY ],
    [ meta.ATTR, "index", meta.PERSISTONLY ],
    [ meta.ATTR, "boneMatrix", meta.PERSISTONLY ],
    [ meta.ATTR, "lightProfilePath", meta.PERSISTONLY ]
  ]
})
export class EveBannerLight
{
  /** @carbon */
  @type.object.embed("LightData")
  lightData = new LightData();

  /** @carbon */
  @type.float32
  saturation = 1;

  /** @carbon */
  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  /** @carbon */
  @type.uint32
  index = 0;

  /** @carbon */
  @type.mat4
  boneMatrix = mat4.create();

  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Builds a banner light from a SOF-authored description, taking the light
   * profile path from the description or, failing that, from the light data's
   * texture path.
   *
   * @adapted Carbon's field constructor (EveBannerSet.cpp:55-61); ours takes the SOF bag and writes it through the graph.
   */
  static FromSOF(value)
  {
    const values = value ?? {};
    const light = new EveBannerLight();
    CjsGraph.set(light, {
      ...values,
      lightProfilePath: String(values.lightProfilePath ?? values.lightData?.texturePath ?? "")
    });
    return light;
  }
}
