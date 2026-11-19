// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveHazeSet.cpp
import { CjsGraph } from "../../../../global/graph/CjsGraph.js";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The light one haze item contributes, carrying its booster-gain influence flag,
 * light profile and the bone matrix resolved for it each frame.
 *
 * @carbon
 */
@meta.define({
  name: "EveHazeSetLight",
  members: [
    [ meta.ATTR, "lightData", meta.PERSISTONLY ],
    [ meta.ATTR, "index", meta.PERSISTONLY ],
    [ meta.ATTR, "boosterGainInfluence", meta.PERSISTONLY ],
    [ meta.ATTR, "boneMatrix", meta.PERSISTONLY ],
    [ meta.ATTR, "lightProfilePath", meta.PERSISTONLY ]
  ]
})
export class EveHazeSetLight
{
  /** @carbon */
  @type.object.embed("LightData")
  lightData = new LightData();

  /** @carbon */
  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  /** @carbon */
  @type.uint32
  index = 0;

  /** @carbon */
  @type.boolean
  boosterGainInfluence = false;

  /** @carbon */
  @type.mat4
  boneMatrix = mat4.create();

  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Builds a haze light from a SOF-authored description, taking the light
   * profile path from the description or, failing that, from the light data's
   * texture path.
   *
   * @adapted Carbon's field constructor (EveHazeSet.cpp:44-50); ours takes the SOF bag and writes it through the graph.
   */
  static FromSOF(value)
  {
    const values = value ?? {};
    const light = new EveHazeSetLight();
    CjsGraph.set(light, {
      ...values,
      lightProfilePath: String(values.lightProfilePath ?? values.lightData?.texturePath ?? "")
    });
    return light;
  }
}
