// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSet.cpp
import { CjsGraph } from "../../../../global/graph/CjsGraph.js";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The light one sprite contributes, carrying the blink rate, phase and scale
 * range that modulate its radius, plus its light profile and the bone matrix
 * resolved for it each frame.
 *
 * @carbon
 */
@meta.define({
  name: "EveSpriteLight",
  members: [
    [ meta.ATTR, "lightData", meta.PERSISTONLY ],
    [ meta.ATTR, "blinkPhase", meta.PERSISTONLY ],
    [ meta.ATTR, "blinkRate", meta.PERSISTONLY ],
    [ meta.ATTR, "minScale", meta.PERSISTONLY ],
    [ meta.ATTR, "maxScale", meta.PERSISTONLY ],
    [ meta.ATTR, "index", meta.PERSISTONLY ],
    [ meta.ATTR, "boneMatrix", meta.PERSISTONLY ],
    [ meta.ATTR, "lightProfilePath", meta.PERSISTONLY ]
  ]
})
export class EveSpriteLight
{
  /** @carbon */
  @type.object.embed("LightData")
  lightData = new LightData();

  /** @carbon */
  @type.float32
  blinkPhase = 0;

  /** @carbon */
  @type.float32
  blinkRate = 0;

  /** @carbon */
  @type.float32
  minScale = 0;

  /** @carbon */
  @type.float32
  maxScale = 0;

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
   * Builds a sprite light from a SOF-authored description, taking the light
   * profile path from the description or, failing that, from the light data's
   * texture path.
   *
   * @adapted Carbon's field constructor (EveSpriteSet.cpp:46-54); ours takes the SOF bag and writes it through the graph.
   */
  static FromSOF(value)
  {
    const values = value ?? {};
    const light = new EveSpriteLight();
    CjsGraph.set(light, {
      ...values,
      lightProfilePath: String(values.lightProfilePath ?? values.lightData?.texturePath ?? "")
    });
    return light;
  }
}
