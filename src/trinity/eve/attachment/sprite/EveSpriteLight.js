// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSet.cpp
import { DictReader } from "#blue/formats/graph/DictReader";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";


/**
 * The light one sprite contributes, carrying the blink rate, phase and scale
 * range that modulate its radius, plus its light profile and the bone matrix
 * resolved for it each frame.
 */
@meta.carbon("EveSpriteLight")
export class EveSpriteLight
{
  @meta.mapAttribute(meta.PERSISTONLY)
  @type.object.embed("LightData")
  lightData = new LightData();

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.float32
  blinkPhase = 0;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.float32
  blinkRate = 0;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.float32
  minScale = 0;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.float32
  maxScale = 0;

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
   * Builds a sprite light from a SOF-authored description, taking the light
   * profile path from the description or, failing that, from the light data's
   * texture path.
   */
  static FromSOF(value)
  {
    const values = value ?? {};
    const light = new EveSpriteLight();
    new DictReader({ declarations: true, initialize: false }).ReadInto(light, {
      ...values,
      lightProfilePath: String(values.lightProfilePath ?? values.lightData?.texturePath ?? "")
    }, null);
    return light;
  }
}
