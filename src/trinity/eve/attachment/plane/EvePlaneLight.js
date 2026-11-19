// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.cpp
import { CjsGraph } from "../../../../global/graph/CjsGraph.js";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";
import { FadeType } from "../EveSpaceObjectAttachmentUtils.js";


/**
 * The light one plane contributes, carrying its saturation, blink rate and
 * phase, fade type, light profile and the bone matrix resolved for it each
 * frame.
 *
 * @carbon
 */
@meta.define({
  name: "EvePlaneLight",
  members: [
    [ meta.ATTR, "lightData", meta.PERSISTONLY ],
    [ meta.ATTR, "saturation", meta.PERSISTONLY ],
    [ meta.ATTR, "fadeType", meta.PERSISTONLY ],
    [ meta.ATTR, "blinkPhase", meta.PERSISTONLY ],
    [ meta.ATTR, "blinkRate", meta.PERSISTONLY ],
    [ meta.ATTR, "index", meta.PERSISTONLY ],
    [ meta.ATTR, "boneMatrix", meta.PERSISTONLY ],
    [ meta.ATTR, "lightProfilePath", meta.PERSISTONLY ]
  ]
})
export class EvePlaneLight
{
  static FadeType = FadeType;

  static FT_NONE = 0;
  static FT_BLINK = 1;
  static FT_FADEIN = 2;
  static FT_FADEOUT = 3;
  static FT_FADEINOUT = 4;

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
  @type.int32
  @type.enum("trinity.FadeType")
  fadeType = EvePlaneLight.FT_NONE;

  /** @carbon */
  @type.float32
  blinkPhase = 0;

  /** @carbon */
  @type.float32
  blinkRate = 0;

  /** @carbon */
  @type.uint32
  index = 0;

  /** @carbon */
  @type.mat4
  boneMatrix = mat4.create();

  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Builds a plane light from a SOF-authored description, taking the light
   * profile path from the description or, failing that, from the light data's
   * texture path.
   *
   * @adapted Carbon's field constructor (EvePlaneSet.cpp:29-37); ours takes the SOF bag and writes it through the graph.
   */
  static FromSOF(value)
  {
    const values = value ?? {};
    const light = new EvePlaneLight();
    CjsGraph.set(light, {
      ...values,
      lightProfilePath: String(values.lightProfilePath ?? values.lightData?.texturePath ?? "")
    });
    return light;
  }
}
