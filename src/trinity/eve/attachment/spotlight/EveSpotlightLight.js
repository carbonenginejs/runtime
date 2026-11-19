// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpotlightSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpotlightSet.cpp
import { CjsGraph } from "../../../../global/graph/CjsGraph.js";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The spot light one spotlight item contributes, carrying its booster-gain
 * influence flag, light profile and the bone matrix resolved for it each frame.
 *
 * @carbon
 */
@meta.define({
  name: "EveSpotlightLight",
  members: [
    [ meta.ATTR, "lightData", meta.PERSISTONLY ],
    [ meta.ATTR, "boosterGainInfluence", meta.PERSISTONLY ],
    [ meta.ATTR, "index", meta.PERSISTONLY ],
    [ meta.ATTR, "lightProfilePath", meta.PERSISTONLY ]
  ]
})
export class EveSpotlightLight
{
  /** @carbon */
  @type.object.embed("LightData")
  lightData = new LightData();

  /** @carbon */
  @type.mat4
  boneMatrix = mat4.create();

  /** @carbon */
  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  /** @carbon */
  @type.boolean
  boosterGainInfluence = false;

  /** @carbon */
  @type.uint32
  index = 0;

  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Builds a spotlight light from a SOF-authored description, taking the light
   * profile path from the description or, failing that, from the light data's
   * texture path.
   *
   * @adapted Carbon's field constructor (EveSpotlightSet.cpp:67-73); ours takes the SOF bag and writes it through the graph.
   */
  static FromSOF(value)
  {
    const values = value ?? {};
    const light = new EveSpotlightLight();
    CjsGraph.set(light, {
      ...values,
      lightProfilePath: String(values.lightProfilePath ?? values.lightData?.texturePath ?? "")
    });
    return light;
  }
}
