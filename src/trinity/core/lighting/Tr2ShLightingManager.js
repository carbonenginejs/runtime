import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Tr2ShLightingManager.h
// Source: trinity/trinity/Tr2ShLightingManager.cpp
import { type } from "#schema";
import { vec3 } from "#math/vec3";
import { blue, EnumRegistrationType } from "#blue";
import { BlueList } from "#blue";
import { Tr2PointLight } from "../../eve/lights/Tr2PointLight.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";


// Secondary lighting: light from one primary source reflected off "secondary
// light sources" - spheres with an albedo colour and a radius, optionally
// self-emissive. The result is a set of spherical-harmonic coefficients packed
// the way the shader reads them.
//
// The whole computation is CPU math over CPU state, so it ports whole. Carbon's
// DirectXMath estimate intrinsics (XMVector3LengthEst, XMVectorReciprocalEst)
// become exact operations here; the difference is far below the precision the
// packed coefficients carry.

const SQRT_PI = Math.sqrt(Math.PI);

/** Carbon s_cutoffRadiusRatio (cpp:14). */
const CUTOFF_RADIUS_RATIO = 0.045 * 7;

/** ShSolver<L1> pack coefficients. */
const L1_PACK_0 = 1 / (2 * SQRT_PI);
const L1_PACK_1 = Math.sqrt(3) / (3 * SQRT_PI);

/**
 * ShSolver<L1>::s_normalizationCoefficients. Carbon writes these as unevaluated
 * products; they are reproduced in the same form so every factor stays checkable
 * against the source instead of collapsing into an opaque literal.
 */
const L1_NORMALIZATION = Object.freeze([
  2 * SQRT_PI * 0.282094791773878140 * Math.sqrt(0.3141593e1),
  2 / 3 * Math.sqrt(3 * Math.PI) * -0.488602511902919920 * (Math.sqrt(3) * Math.sqrt(0.3141593e1) / 2),
  2 / 3 * Math.sqrt(3 * Math.PI) * 0.488602511902919920 * (Math.sqrt(3) * Math.sqrt(0.3141593e1) / 2),
  2 / 3 * Math.sqrt(3 * Math.PI) * -0.488602511902919920 * (Math.sqrt(3) * Math.sqrt(0.3141593e1) / 2)
]);

/** ShSolver<L2> pack coefficients. */
const L2_PACK_0 = 1 / (2 * SQRT_PI);
const L2_PACK_1 = Math.sqrt(3) / (3 * SQRT_PI);
const L2_PACK_2 = Math.sqrt(15) / (8 * SQRT_PI);
const L2_PACK_3 = Math.sqrt(5) / (16 * SQRT_PI);
const L2_PACK_4 = 0.5 * L2_PACK_2;

/** ShSolver<L2>::s_normalizationCoefficients. */
const L2_NORMALIZATION = Object.freeze([
  2 * SQRT_PI * 0.282094791773878140 * Math.sqrt(0.3141593e1),
  2 / 3 * Math.sqrt(3 * Math.PI) * -0.488602511902919920 * (Math.sqrt(3) * Math.sqrt(0.3141593e1) / 2),
  2 / 3 * Math.sqrt(3 * Math.PI) * 0.488602511902919920 * (Math.sqrt(3) * Math.sqrt(0.3141593e1) / 2),
  2 / 3 * Math.sqrt(3 * Math.PI) * -0.488602511902919920 * (Math.sqrt(3) * Math.sqrt(0.3141593e1) / 2),
  2 / 5 * Math.sqrt(5 * Math.PI) * 0.546274215296039590 * (-Math.sqrt(5) * Math.sqrt(0.3141593e1) / 2),
  2 / 5 * Math.sqrt(5 * Math.PI) * -1.092548430592079200 * (-Math.sqrt(5) * Math.sqrt(0.3141593e1) / 2),
  2 / 5 * Math.sqrt(5 * Math.PI) * -0.315391565252520050 * (-Math.sqrt(5) * Math.sqrt(0.3141593e1) / 2),
  2 / 5 * Math.sqrt(5 * Math.PI) * -1.092548430592079200 * (-Math.sqrt(5) * Math.sqrt(0.3141593e1) / 2),
  2 / 5 * Math.sqrt(5 * Math.PI) * 0.546274215296039590 * (-Math.sqrt(5) * Math.sqrt(0.3141593e1) / 2)
]);


/**
 * Resolve a value Carbon holds by POINTER, so a source that changes after
 * registration is still read at its current value. A number is a snapshot; a
 * length-1 array is this repository's float-pointer convention; a function is
 * evaluated on every pass.
 */
function readFloat(value)
{
  if (typeof value === "function")
  {
    return Number(value()) || 0;
  }
  if (typeof value === "number")
  {
    return value;
  }

  return value ? Number(value[0]) || 0 : 0;
}


/**
 * Computes the spherical-harmonic coefficients that approximate secondary
 * lighting - a primary light reflected off nearby spheres - for any receiver
 * position in the scene.
 */
@be.define({
  name: "Tr2ShLightingManager",
  // Tr2ShLightingManager.h:21-22: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2ShLightingManager_Blue.cpp:20-39, in Carbon's order.
  members: [
    [ be.ATTR, "primaryIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "secondaryIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "quality", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2ShLightingManager.Quality" ],
    [ be.ATTR, "lights", be.READ | be.PERSIST ]
  ]
})

export class Tr2ShLightingManager extends IRoot
{

  /**
   * m_quality (Quality - enum Quality) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2ShLightingManager_Blue.cpp:33); chooser Tr2ShLightingManagerQualityChooser (trinity/trinity/Tr2ShLightingManager_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.Tr2ShLightingManager.Quality")
  quality = 1;

  /** m_lights (PTr2PointLightVector) [READ, PERSIST] */
  @type.list("Tr2PointLight")
  lights = new BlueList();

  /** m_primaryIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  primaryIntensity = 1;

  /** m_secondaryIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  secondaryIntensity = 1;

  /**
   * m_sunDirection - normalized, set through UpdateWithDirectionalLight.
   *
   * @carbon
   */
  @type.vec3
  _sunDirection = vec3.fromValues(0, 1, 0);

  /**
   * m_sunColor.
   *
   * @carbon
   */
  @type.vec3
  _sunColor = vec3.create();

  /**
   * m_sources - the registered secondary light sources, read live.
   *
   * @carbon
   */
  @type.array({ kind: "rawStruct", className: "Tr2ShLightingManager::Source" })
  _sources = [];

  /**
   * m_sourceData - the processed run UpdateSourceData rebuilds.
   *
   * @carbon
   */
  @type.array({ kind: "rawStruct", className: "Tr2ShLightingManager::SourceData" })
  _sourceData = [];

  /**
   * Carbon's SH order. The generated shell carried a four-member
   * LOW/MEDIUM/HIGH/COUNT enum that belongs to a different class of the same
   * enum name; Carbon declares exactly two orders here
   * (Tr2ShLightingManager.h:34-38) and constructs at L2.
   *
   * @carbon
   */
  static Quality = {
    L1: 0,
    L2: 1
  };

  /**
   * PACKED_COEFFICIENT_COUNT (h:51) - packed vec4s per receiver.
   *
   * @carbon
   */
  static PACKED_COEFFICIENT_COUNT = 7;

  /**
   * Registers a sphere that reflects the primary light. Carbon stores POINTERS
   * and reads them on every pass, so the values must stay live here too: pass
   * the caller's own vectors rather than copies, and a length-1 array or a
   * getter for the radius.
   *
   * @implemented
   * @param {Float32Array} position - the sphere centre, read live
   * @param {number|Array|Function} radius - the sphere radius, read live
   * @param {Float32Array} albedo - reflected colour
   * @param {Float32Array} emissive - self-emissive colour
   * @returns {boolean} true once registered
   * Carbon declaration: Tr2ShLightingManager::RegisterSecondaryLightSource (trinity/trinity/Tr2ShLightingManager.h:40).
   * @carbon
   */
  RegisterSecondaryLightSource(position, radius, albedo, emissive)
  {
    this._sources.push({ position, radius, albedo, emissive });

    return true;
  }

  /**
   * Removes the source registered with this exact position vector; Carbon keys
   * the erase on the pointer, so identity is the match here too.
   *
   * @implemented
   * @param {Float32Array} position - the vector passed to the register call
   * @returns {boolean} false when no source holds that vector
   * @carbon
   */
  UnregisterSecondaryLightSource(position)
  {
    const index = this._sources.findIndex((source) => source.position === position);

    if (index === -1)
    {
      return false;
    }
    this._sources.splice(index, 1);

    return true;
  }

  /**
   * Sets the primary light and rebuilds the processed source run (cpp:396-403).
   *
   * @implemented
   * @param {Float32Array} direction - primary light direction, normalized here
   * @param {Float32Array} color - primary light colour
   * @returns {boolean} true
   * @carbon
   */
  UpdateWithDirectionalLight(direction, color)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2ShLightingManager::UpdateWithDirectionalLight");
    vec3.copy(this._sunColor, color);
    vec3.normalize(this._sunDirection, direction);
    this.UpdateSourceData();
    TelemetryZone.end(zone);

    return true;
  }

  /**
   * Rebuilds the processed source run from the registered spheres and point
   * lights (cpp:355-394). A sphere with a non-positive radius contributes
   * nothing and is skipped; a point light contributes emissive only, and is
   * never culled by the caller's cutoff radius.
   *
   * @implemented
   * @returns {number} the processed source count
   * @carbon
   */
  UpdateSourceData()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2ShLightingManager::UpdateSourceData");
    // Carbon clears m_sourceData and pushes back into the capacity it kept; the records here are refilled in
    // place, and only a longer run than any before makes new ones.
    const sourceData = this._sourceData;
    let count = 0;

    const maxLight = vec3.maxComponentCarbon(this._sunColor);

    for (let i = 0; i < this._sources.length; i++)
    {
      const source = this._sources[i];
      const radius = readFloat(source.radius);

      if (radius <= 0)
      {
        continue;
      }

      const data = Tr2ShLightingManager._sourceRecord(sourceData, count++);
      vec3.copy(data.position, source.position);
      data.radius = radius;
      vec3.scale(data.albedo, source.albedo, this.secondaryIntensity);
      data.cutoffMultiplier = 1;
      vec3.scale(data.emissive, source.emissive, this.secondaryIntensity);
      data.maxColorComponent = Math.max(vec3.maxComponentCarbon(data.albedo) * maxLight, vec3.maxComponentCarbon(data.emissive));
    }

    // Carbon calls GetLight on every m_lights entry (cpp:424-431); ours
    // returns Carbon's three out-params as one record (Tr2Light.GetLight).
    const lightScratch = Tr2ShLightingManager._lightScratch;
    for (let i = 0; i < this.lights.length; i++)
    {
      const light = this.lights[i];
      const { position, radius, color } = light.GetLight(lightScratch);

      const data = Tr2ShLightingManager._sourceRecord(sourceData, count++);
      vec3.copy(data.position, position);
      data.radius = radius;
      vec3.zero(data.albedo);
      data.cutoffMultiplier = 0;
      vec3.scale(data.emissive, color, this.primaryIntensity);
      data.maxColorComponent = vec3.maxComponentCarbon(data.emissive);
    }

    sourceData.length = count;
    TelemetryZone.end(zone);
    return count;
  }

  /**
   * The record at `index` of the source run, made the first time the run is that long.
   *
   * @param {Array<object>} sourceData The run.
   * @param {number} index The record's place.
   * @returns {object} A SourceData record: position, radius, albedo, cutoffMultiplier, emissive, maxColorComponent.
   */
  static _sourceRecord(sourceData, index)
  {
    return sourceData[index] ?? (sourceData[index] = { position: vec3.create(), radius: 0, albedo: vec3.create(), cutoffMultiplier: 0, emissive: vec3.create(), maxColorComponent: 0 }); // alloc: a run longer than any before
  }

  /**
   * Evaluates the packed coefficients for one receiver (cpp:405-419).
   *
   * @implemented
   * @param {Float32Array} position - receiver position
   * @param {number} intensity - overall scale, usually a distance fade
   * @param {number} cutoffRadius - spheres smaller than this are skipped
   * @param {Float32Array} out - seven packed vec4s, 28 floats
   * @returns {Float32Array} out
   * @carbon
   */
  GetLighting(position, intensity, cutoffRadius, out)
  {
    const order = this.quality === Tr2ShLightingManager.Quality.L2 ? 3 : 2;

    return this._CalculateSecondaryLighting(position, intensity, cutoffRadius, out, order);
  }

  /**
   * Carbon CalculateSecondaryLighting<Order> (private, cpp:305-352), adapted: the template order is the `order` argument. Accumulates every
   * visible source's contribution into `order * order` RGB coefficients, then
   * normalizes and packs them.
   *
   * @adapted JavaScript has no templates or SIMD estimate intrinsics: the order is an argument, and the length and
   *   reciprocal are exact. The W lanes Carbon's skip test reads are the named members radius and maxColorComponent.
   *   Answers out where Carbon returns nothing.
   * @param {Float32Array} position - receiver position
   * @param {number} intensity - overall scale
   * @param {number} cutoffRadius - sphere cull radius
   * @param {Float32Array} out - 28 floats
   * @param {number} order - 2 for L1, 3 for L2
   * @returns {Float32Array} out
   * @carbon
   */
  _CalculateSecondaryLighting(position, intensity, cutoffRadius, out, order)
  {
    const count = order * order;
    const sh = Tr2ShLightingManager._shScratch.fill(0);
    const basis = Tr2ShLightingManager._basisScratch;
    const direction = Tr2ShLightingManager._directionScratch;

    for (let i = 0; i < this._sourceData.length; i++)
    {
      const source = this._sourceData[i];
      if (source.radius < cutoffRadius * source.cutoffMultiplier)
      {
        continue;
      }

      vec3.subtract(direction, source.position, position);

      const distance = vec3.length(direction);
      const oneOverDistance = 1 / distance;

      vec3.scale(direction, direction, oneOverDistance);

      // Carbon's skip test reads the W LANE of vectors loaded as float4 from
      // packed struct members, so the values it actually compares are the
      // members that FOLLOW position and emissive in the struct: radius and
      // maxColorComponent (cpp:330-338). A source is skipped when its apparent
      // brightness falls below the cutoff ratio, when the receiver sits within
      // one unit of it, or when the distance is infinite (XMVectorIsInfinite; a NaN distance passes, cpp:333-338).
      const apparentBrightness = source.radius * oneOverDistance * source.maxColorComponent;

      if (distance === Infinity || apparentBrightness < CUTOFF_RADIUS_RATIO || distance < 1)
      {
        continue;
      }

      if (order === 3)
      {
        Tr2ShLightingManager._EvalSphericalLightL2(direction, distance, source.radius, basis);
      }
      else
      {
        Tr2ShLightingManager._EvalSphericalLightL1(direction, distance, source.radius, basis);
      }

      // The albedo term is lit by the primary light through a wrapped dot
      // product, so a sphere facing away still reflects a little; the emissive
      // term is added unlit.
      const dot = vec3.dot(this._sunDirection, direction) * 0.5 + 0.5;

      for (let channel = 0; channel < 3; channel++)
      {
        const color = dot * source.albedo[channel] * this._sunColor[channel] + source.emissive[channel];

        for (let index = 0; index < count; index++)
        {
          sh[index * 3 + channel] += basis[index] * color;
        }
      }
    }

    const normalization = order === 3 ? L2_NORMALIZATION : L1_NORMALIZATION;

    for (let index = 0; index < count; index++)
    {
      const scale = normalization[index] * intensity;

      sh[index * 3] *= scale;
      sh[index * 3 + 1] *= scale;
      sh[index * 3 + 2] *= scale;
    }

    return order === 3
      ? Tr2ShLightingManager._PackL2(sh, out)
      : Tr2ShLightingManager._PackL1(sh, out);
  }

  /**
   * ShSolver<L1>::SHEvalSphericalLight (cpp:29-53): the solid angle a sphere of
   * `radius` subtends at `distance`, projected onto the four L1 basis
   * functions. A receiver inside the sphere sees the whole hemisphere.
   * @param {Float32Array} direction - unit direction to the source
   * @param {number} distance - distance to the source centre
   * @param {number} radius - source radius
   * @param {Float64Array} out - four basis values
   * @see Sloan 2008, Stupid Spherical Harmonics (SH) Tricks (REFERENCES.md)
   */
  static _EvalSphericalLightL1(direction, distance, radius, out)
  {
    let o0 = 1;
    let o1 = 1;

    if (distance > radius)
    {
      o1 = (radius / distance) * (radius / distance);
      o0 = 1 - Math.sqrt(1 - o1);
    }

    out[0] = o0;
    out[1] = direction[1] * o1;
    out[2] = direction[2] * o1;
    out[3] = direction[0] * o1;
  }

  /**
   * ShSolver<L2>::SHEvalSphericalLight (cpp:100-140): the same solid angle
   * against the nine L2 basis functions, through Carbon's cap integral.
   * @param {Float32Array} direction - unit direction to the source
   * @param {number} distance - distance to the source centre
   * @param {number} radius - source radius
   * @param {Float64Array} out - nine basis values
   */
  static _EvalSphericalLightL2(direction, distance, radius, out)
  {
    let sinAngle = 1;
    let cosAngle = 0;

    if (distance > radius)
    {
      sinAngle = radius / distance;
      cosAngle = Math.sqrt(1 - sinAngle * sinAngle);
    }

    // ComputeCapInt (cpp:174-179).
    const cap0 = -cosAngle + 1;
    const cap1 = sinAngle * sinAngle;
    const cap2 = cosAngle * (cosAngle * cosAngle - 1);

    // EvalBasis (cpp:181-192).
    const x = direction[0];
    const y = direction[1];
    const z = direction[2];

    out[0] = 1 * cap0;
    out[1] = y * cap1;
    out[2] = z * cap1;
    out[3] = x * cap1;
    out[4] = (x * y + y * x) * cap2;
    out[5] = (z * y) * cap2;
    out[6] = (3 * (z * z) - 1) * cap2;
    out[7] = (z * x) * cap2;
    out[8] = (x * x - y * y) * cap2;
  }

  /**
   * ShSolver<L1>::PackCoefficients (cpp:62-72). L1 fills only the FIRST THREE
   * packed vec4s; Carbon leaves the remaining four untouched, so a caller that
   * wants them clear zeroes the destination first, as EveSpaceObject2 does.
   * @param {Float64Array} sh - normalized coefficients, RGB interleaved
   * @param {Float32Array} out - 28 floats
   * @returns {Float32Array} out
   */
  static _PackL1(sh, out)
  {
    for (let channel = 0; channel < 3; channel++)
    {
      out[channel * 4] = -L1_PACK_1 * sh[3 * 3 + channel];
      out[channel * 4 + 1] = -L1_PACK_1 * sh[1 * 3 + channel];
      out[channel * 4 + 2] = L1_PACK_1 * sh[2 * 3 + channel];
      out[channel * 4 + 3] = L1_PACK_0 * sh[0 * 3 + channel];
    }

    return out;
  }

  /**
   * ShSolver<L2>::PackCoefficients (cpp:148-169) - all seven vec4s, the last
   * carrying a constant 1 in its w lane.
   * @param {Float64Array} sh - normalized coefficients, RGB interleaved
   * @param {Float32Array} out - 28 floats
   * @returns {Float32Array} out
   */
  static _PackL2(sh, out)
  {
    for (let channel = 0; channel < 3; channel++)
    {
      out[channel * 4] = -L2_PACK_1 * sh[3 * 3 + channel];
      out[channel * 4 + 1] = -L2_PACK_1 * sh[1 * 3 + channel];
      out[channel * 4 + 2] = L2_PACK_1 * sh[2 * 3 + channel];
      out[channel * 4 + 3] = L2_PACK_0 * sh[0 * 3 + channel] - L2_PACK_3 * sh[6 * 3 + channel];
    }

    for (let channel = 0; channel < 3; channel++)
    {
      const base = (channel + 3) * 4;

      out[base] = L2_PACK_2 * sh[4 * 3 + channel];
      out[base + 1] = -L2_PACK_2 * sh[5 * 3 + channel];
      out[base + 2] = 3 * L2_PACK_3 * sh[6 * 3 + channel];
      out[base + 3] = -L2_PACK_2 * sh[7 * 3 + channel];
    }

    out[24] = L2_PACK_4 * sh[8 * 3];
    out[25] = L2_PACK_4 * sh[8 * 3 + 1];
    out[26] = L2_PACK_4 * sh[8 * 3 + 2];
    out[27] = 1;

    return out;
  }

  static _directionScratch = vec3.create();

  /** _CalculateSecondaryLighting's coefficients and basis, sized for L2 (Carbon's stack arrays, cpp:305-352). */
  static _shScratch = new Float64Array(27); // alloc: made once for the class
  static _basisScratch = new Float64Array(9); // alloc: made once for the class

  /** UpdateSourceData's GetLight out-record, copied into the run. */
  static _lightScratch = { position: vec3.create(), radius: 0, color: vec3.create() };
}

// Registered as Carbon registers it (trinity/trinity/Tr2ShLightingManager_Blue.cpp:16).
blue.enums.Create("trinity.Tr2ShLightingManager.Quality", Tr2ShLightingManager.Quality, {
  exposedName: "ShQuality", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "L1", value: Tr2ShLightingManager.Quality.L1, description: "" },
    { name: "L2", value: Tr2ShLightingManager.Quality.L2, description: "" }
  ]
});
