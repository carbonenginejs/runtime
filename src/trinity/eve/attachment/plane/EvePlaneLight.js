// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.cpp
import { DictReader } from "#blue/formats/graph/DictReader";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { LightData } from "../../lights/LightData.js";
import { FadeType } from "../EveSpaceObjectAttachmentUtils.js";


/**
 * The light one plane contributes, carrying its saturation, blink rate and
 * phase, fade type, light profile and the bone matrix resolved for it each
 * frame.
 */
@meta.carbon("EvePlaneLight")
export class EvePlaneLight
{
  static FadeType = FadeType;

  static FT_NONE = 0;
  static FT_BLINK = 1;
  static FT_FADEIN = 2;
  static FT_FADEOUT = 3;
  static FT_FADEINOUT = 4;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.object.embed("LightData")
  lightData = new LightData();

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.float32
  saturation = 1;

  @type.object.ref("Tr2LightProfileRes")
  lightProfile = null;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.int32
  @type.enum("trinity.FadeType")
  fadeType = EvePlaneLight.FT_NONE;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.float32
  blinkPhase = 0;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.float32
  blinkRate = 0;

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.uint32
  index = 0;

  @type.mat4
  boneMatrix = mat4.create();

  @meta.mapAttribute(meta.PERSISTONLY)
  @type.wpath("Tr2LightProfileRes")
  lightProfilePath = "";

  /**
   * Builds a plane light from a SOF-authored description, taking the light
   * profile path from the description or, failing that, from the light data's
   * texture path.
   */
  static FromSOF(value)
  {
    const values = value ?? {};
    const light = new EvePlaneLight();
    new DictReader({ declarations: true, initialize: false }).ReadInto(light, {
      ...values,
      lightProfilePath: String(values.lightProfilePath ?? values.lightData?.texturePath ?? "")
    }, null);
    return light;
  }
}
