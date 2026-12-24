import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { vec4 } from "#math/vec4";
import { EveSOFDataBoosterShape } from "./EveSOFDataBoosterShape.js";

/** Combines normal and warp booster colors, scales, shapes, textures, and light settings. */
@be.define({
  name: "EveSOFDataBooster",
  // EveSOFData.h:1806-1807: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue.cpp:223-252, in Carbon's order.
  members: [
    [ be.ATTR, "scale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "glowColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "warpGlowColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "glowScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "haloColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "warpHalpColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "haloScaleX", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "haloScaleY", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "symHaloScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "trailColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "trailSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shape0", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shape1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "warpShape0", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "warpShape1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shapeAtlasResPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "gradient0ResPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "gradient1ResPath", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shapeAtlasHeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shapeAtlasCount", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightWarpRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightFlickerAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightFlickerFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightWarpColor", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataBooster extends IRoot
{

  /**
   * Four-component scale control forwarded to the booster effect; component meanings follow that shader.
   * @type {Float32Array}
   */
  @type.vec4
  scale = vec4.fromValues(1, 1, 1, 1);

  /**
   * Normal-flight glow color forwarded to the booster sprites.
   * @type {Float32Array}
   */
  @type.color
  glowColor = vec4.create();

  /**
   * Warp-flight glow color forwarded to the booster sprites.
   * @type {Float32Array}
   */
  @type.color
  warpGlowColor = vec4.create();

  /**
   * Size multiplier for the booster glow sprite.
   * @type {number}
   */
  @type.float32
  glowScale = 1;

  /**
   * Normal-flight halo color for the booster sprites.
   * @type {Float32Array}
   */
  @type.color
  haloColor = vec4.create();

  /**
   * Warp-flight halo color; native exposure preserves this typo while its member is m_warpHaloColor.
   * @type {Float32Array}
   */
  @type.color
  warpHalpColor = vec4.create();

  /**
   * Horizontal size multiplier for the booster halo.
   * @type {number}
   */
  @type.float32
  haloScaleX = 1;

  /**
   * Vertical size multiplier for the booster halo.
   * @type {number}
   */
  @type.float32
  haloScaleY = 1;

  /**
   * Size multiplier for the symmetric booster halo.
   * @type {number}
   */
  @type.float32
  symHaloScale = 1;

  /**
   * Color of the trail behind the booster.
   * @type {Float32Array}
   */
  @type.color
  trailColor = vec4.create();

  /**
   * Four-component trail-size control forwarded to the trail effect without unit conversion.
   * @type {Float32Array}
   */
  @type.vec4
  trailSize = vec4.create();

  /**
   * First normal-flight plume shape; constructed independently by default, while authored references may be null.
   * @type {EveSOFDataBoosterShape|null}
   */
  @type.object.ref("EveSOFDataBoosterShape")
  shape0 = new EveSOFDataBoosterShape();

  /**
   * Second normal-flight plume shape; constructed independently by default, while authored references may be null.
   * @type {EveSOFDataBoosterShape|null}
   */
  @type.object.ref("EveSOFDataBoosterShape")
  shape1 = new EveSOFDataBoosterShape();

  /**
   * First warp-flight plume shape; constructed independently by default, while authored references may be null.
   * @type {EveSOFDataBoosterShape|null}
   */
  @type.object.ref("EveSOFDataBoosterShape")
  warpShape0 = new EveSOFDataBoosterShape();

  /**
   * Second warp-flight plume shape; constructed independently by default, while authored references may be null.
   * @type {EveSOFDataBoosterShape|null}
   */
  @type.object.ref("EveSOFDataBoosterShape")
  warpShape1 = new EveSOFDataBoosterShape();

  /**
   * Resource path of the booster shape-atlas texture; a string rather than a held resource.
   * @type {string}
   */
  @type.path("TriTextureRes")
  shapeAtlasResPath = "";

  /**
   * Resource path of the first booster gradient texture.
   * @type {string}
   */
  @type.path("TriTextureRes")
  gradient0ResPath = "";

  /**
   * Resource path of the second booster gradient texture.
   * @type {string}
   */
  @type.path("TriTextureRes")
  gradient1ResPath = "";

  /**
   * Unsigned atlas-height parameter packed into ShapeAtlasSize; no unit conversion is performed here.
   * @type {number}
   */
  @type.uint32
  shapeAtlasHeight = 0;

  /**
   * Unsigned number of shape-atlas entries packed into ShapeAtlasSize.
   * @type {number}
   */
  @type.uint32
  shapeAtlasCount = 0;

  /**
   * Offset used to place the booster light relative to its locator; no distance-unit conversion occurs here.
   * @type {number}
   */
  @type.float32
  lightOffset = 0;

  /**
   * Normal-flight booster-light radius in the consumer scene-distance convention.
   * @type {number}
   */
  @type.float32
  lightRadius = 0;

  /**
   * Warp-flight booster-light radius in the consumer scene-distance convention.
   * @type {number}
   */
  @type.float32
  lightWarpRadius = 0;

  /**
   * Amplitude of booster-light flickering forwarded to the light setup.
   * @type {number}
   */
  @type.float32
  lightFlickerAmplitude = 0;

  /**
   * Frequency control for booster-light flickering; no hertz conversion is established by this record.
   * @type {number}
   */
  @type.float32
  lightFlickerFrequency = 0;

  /**
   * Normal-flight booster-light color.
   * @type {Float32Array}
   */
  @type.color
  lightColor = vec4.create();

  /**
   * Warp-flight booster-light color.
   * @type {Float32Array}
   */
  @type.color
  lightWarpColor = vec4.create();

  /**
   * Merges scalar, vector, resource-path, light, and four shape values from base
   * and optional booster overrides into a reusable instance. This is a JS-only
   * helper; zero overrides are accepted while null/undefined/empty strings fall back.
   * @param {EveSOFDataBooster|null} base Optional base record.
   * @param {EveSOFDataBooster|null} overrides Optional override record.
   * @param {EveSOFDataBooster|null} [out=null] Reused result or newly constructed booster.
   * @returns {EveSOFDataBooster} The output record.
   */
  static combine(base, overrides, out = null)
  {
    out ??= new this();
    if (!base && !overrides) return out;
    base ??= out;
    for (let i = 0; i < VECTOR_VALUE_NAMES.length; i++)
    {
      const name = VECTOR_VALUE_NAMES[i];
      vec4.copy(out[name], selectValue(base, overrides, name));
    }
    for (let i = 0; i < SCALAR_VALUE_NAMES.length; i++)
    {
      const name = SCALAR_VALUE_NAMES[i];
      out[name] = selectValue(base, overrides, name);
    }
    out.shape0 = EveSOFDataBoosterShape.combine(base.shape0, overrides ? overrides.shape0 : null, out.shape0);
    out.shape1 = EveSOFDataBoosterShape.combine(base.shape1, overrides ? overrides.shape1 : null, out.shape1);
    out.warpShape0 = EveSOFDataBoosterShape.combine(base.warpShape0, overrides ? overrides.warpShape0 : null, out.warpShape0);
    out.warpShape1 = EveSOFDataBoosterShape.combine(base.warpShape1, overrides ? overrides.warpShape1 : null, out.warpShape1);
    return out;
  }

}

/** Selects a non-null, defined, nonempty-string override; JS composition helper.
 * @param {object} base Fallback record.
 * @param {object|null} overrides Optional override record.
 * @param {string} name Field to select.
 * @returns {*} Override or base field, without cloning.
 */
/** The vector members combine copies, each from the override or the base. */
const VECTOR_VALUE_NAMES = [
  "scale",
  "glowColor",
  "warpGlowColor",
  "haloColor",
  "warpHalpColor",
  "trailColor",
  "trailSize",
  "lightColor",
  "lightWarpColor"
];

/** The scalar and path members combine takes, each from the override or the base. */
const SCALAR_VALUE_NAMES = [
  "glowScale",
  "haloScaleX",
  "haloScaleY",
  "symHaloScale",
  "shapeAtlasResPath",
  "gradient0ResPath",
  "gradient1ResPath",
  "shapeAtlasHeight",
  "shapeAtlasCount",
  "lightOffset",
  "lightRadius",
  "lightWarpRadius",
  "lightFlickerAmplitude",
  "lightFlickerFrequency"
];

function selectValue(base, overrides, name)
{
  const value = overrides ? overrides[name] : null;
  return value !== null && value !== undefined && value !== "" ? value : base[name];
}

// Native IRoot-only data: self query, no initialization or update contract.
