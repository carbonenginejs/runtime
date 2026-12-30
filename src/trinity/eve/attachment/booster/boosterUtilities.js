import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveBoosterUtilities.h
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveBoosterUtilities.cpp
//
// Shared booster helpers used by EveBoosterSet2 (attachment side) and
// EveChildBoosterSet (child side). Carbon keeps these as free functions in
// Eve/SpaceObject/Utils/; the runtime has no utils grab-bag, so they live
// with the booster family they serve.
//
// The light-flicker noise table is a LAZY module singleton on purpose: it
// matches Carbon's function-local-static initialization semantics
// (EveBoosterUtilities.cpp:139-146) - do not "fix" it into an eager init or
// a per-set table.
import { vec3 } from "#math/vec3";
import { BOOSTER_LIGHT_NOISE_SIZE, GenerateBoosterLightPhase } from "#utils/boosterLightPhase";
import { SharedGeometryBuffer } from "../../../core/mesh/TriGeometryResAllocations.js";
import { Tr2ProceduralBuffer } from "../../../core/Tr2ProceduralBuffer.js";

const LIGHT_NOISE_SIZE = BOOSTER_LIGHT_NOISE_SIZE;
const LIGHT_NOISE = new Float32Array(LIGHT_NOISE_SIZE);
let lightNoiseInitialized = false;

const FLARE_POSITION_SCRATCH = vec3.create();
const LIGHT_POSITION_SCRATCH = vec3.create();
const LIGHT_COLOR_SCRATCH = new Float32Array(4);

// The shared procedural vertex-buffer identities and CPU vertex data
// (EveBoosterUtilities.cpp:23-104). The box is 6 quads of 4 vertices; the star
// is 4 crossed quads with texcoords. Carbon's non-child box variant shares
// these positions and leaves its texcoords uninitialized.
export const CHILD_BOOSTER_BOX_BUFFER_NAME = "ChildBoosterBoxVB";
export const BOOSTER_BOX_BUFFER_NAME = "BoosterBoxVB";
export const BOOSTER_STAR_BUFFER_NAME = "BoosterStarVB";

export const BOOSTER_BOX_POSITIONS = Object.freeze([
  -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
  -1, -1, -1, -1, 1, -1, 1, 1, -1, 1, -1, -1,
  -1, -1, 0, -1, 1, 0, -1, 1, -1, -1, -1, -1,
  1, -1, 0, 1, -1, -1, 1, 1, -1, 1, 1, 0,
  -1, -1, 0, -1, -1, -1, 1, -1, -1, 1, -1, 0,
  -1, 1, 0, 1, 1, 0, 1, 1, -1, -1, 1, -1
]);

/** The star buffer's 16 vertices as [x, y, z, u, v] tuples (cpp:62-89). */
export const BOOSTER_STAR_VERTICES = (() =>
{
  const vertices = [];
  for (let index = 0; index < 16; index += 4)
  {
    const t = (index * Math.PI) / 16;
    const x = Math.cos(t) * 0.5;
    const y = Math.sin(t) * 0.5;
    vertices.push(-x, -y, 0, 1, 1);
    vertices.push(-x, -y, -1, 1, 0);
    vertices.push(x, y, -1, 0, 0);
    vertices.push(x, y, 0, 0, 1);
  }
  return vertices;
})();

/**
 * Carbon's GetBoxVB<Vertex> (cpp:23-58): the box positions in a vertex of
 * `floatsPerVertex` floats - five for EveBoosterVertex (position, texcoord),
 * three for EveChildBoosterVertex. Carbon leaves the texcoords uninitialized;
 * they are zero here, and the booster VS never reads them.
 */
function GetBoxVB(floatsPerVertex, renderContext)
{
  const vertices = new Float32Array(24 * floatsPerVertex);
  for (let vertex = 0; vertex < 24; vertex++)
  {
    vertices[vertex * floatsPerVertex] = BOOSTER_BOX_POSITIONS[vertex * 3];
    vertices[vertex * floatsPerVertex + 1] = BOOSTER_BOX_POSITIONS[vertex * 3 + 1];
    vertices[vertex * floatsPerVertex + 2] = BOOSTER_BOX_POSITIONS[vertex * 3 + 2];
  }
  return SharedGeometryBuffer(renderContext).Allocate(floatsPerVertex * 4, 24, vertices, renderContext);
}

/** Carbon GetStarVB (cpp:62-87): 16 EveBoosterVertex records. */
function GetStarVB(renderContext)
{
  return SharedGeometryBuffer(renderContext).Allocate(20, 16, new Float32Array(BOOSTER_STAR_VERTICES), renderContext);
}

/**
 * Carbon MakeChildBoosterBoxBuffer (cpp:91-94).
 *
 * @returns {Tr2ProceduralBuffer} A procedural buffer that builds the child booster box.
 */
export function MakeChildBoosterBoxBuffer()
{
  return new Tr2ProceduralBuffer(CHILD_BOOSTER_BOX_BUFFER_NAME, renderContext => GetBoxVB(3, renderContext));
}

/**
 * Carbon MakeBoosterBoxBuffer (cpp:96-99).
 *
 * @returns {Tr2ProceduralBuffer} A procedural buffer that builds the booster box.
 */
export function MakeBoosterBoxBuffer()
{
  return new Tr2ProceduralBuffer(BOOSTER_BOX_BUFFER_NAME, renderContext => GetBoxVB(5, renderContext));
}

/**
 * Carbon MakeBoosterStarBuffer (cpp:101-104).
 *
 * @returns {Tr2ProceduralBuffer} A procedural buffer that builds the booster star.
 */
export function MakeBoosterStarBuffer()
{
  return new Tr2ProceduralBuffer(BOOSTER_STAR_BUFFER_NAME, GetStarVB);
}

export { CreateBoosterFlares } from "#utils/boosterFlares";

/**
 * The flicker factor for one booster light at one time
 * (EveBoosterUtilities.cpp:148-163): two noise samples around the phased
 * time, lerped with C truncation (Math.trunc, not floor) picking the
 * samples, spanning [1 - amplitude, 1 + amplitude].
 *
 * @param {number} phase The booster's light phase.
 * @param {number} amplitude The flicker amplitude.
 * @param {number} frequency The flicker frequency.
 * @param {number} animationTime The animation clock.
 * @returns {number} The flicker factor, from 1 - amplitude to 1 + amplitude.
 */
export function ComputeBoosterLightFlicker(phase, amplitude, frequency, animationTime)
{
  if (!lightNoiseInitialized)
  {
    lightNoiseInitialized = true;
    for (let index = 0; index < LIGHT_NOISE_SIZE; index++)
    {
      LIGHT_NOISE[index] = carbonRandom.triFloatRandom01();
    }
  }
  const phased = (phase + animationTime) * frequency;
  const p0 = LIGHT_NOISE[Math.trunc(phased) % LIGHT_NOISE_SIZE];
  const p1 = LIGHT_NOISE[(Math.trunc(phased) + 1) % LIGHT_NOISE_SIZE];
  const t = phased - Math.floor(phased);
  return 1 + amplitude * 2 * (p0 * (1 - t) + p1 * t) - amplitude;
}

// GenerateBoosterLightPhase lives in #utils/boosterLightPhase, shared with SOF.
export { GenerateBoosterLightPhase };

/**
 * Adds one point light per booster item (EveBoosterUtilities.h:46-67): the
 * radius and colour blend from normal to warp values by warpIntensity,
 * scale by the set intensity, and flicker per item. Carbon reads the
 * animation clock from the renderer global; callers thread it explicitly.
 *
 * @param {Tr2LightManager} lightManager - manager receiving the point light
 * @param {Array<object>} items - records with lightPhase, lightPosition, lightRadius
 * @param {Float32Array} transform - lifts item light positions to world
 * @param {number} intensity - the set's overall intensity
 * @param {number} warpIntensity - 0..1 warp blend
 * @param {Object} params - {lightRadius, lightColor, lightWarpRadius,
 *   lightWarpColor, lightFlickerAmplitude, lightFlickerFrequency}
 * @param {number} animationTime - the frame's animation clock
 */
export function AddBoosterLights(lightManager, items, transform, intensity, warpIntensity, params, animationTime)
{
  const warp = Math.min(Math.max(warpIntensity, 0), 1);
  let radiusFactor = params.lightRadius * (1 - warp) + params.lightWarpRadius * warp;
  radiusFactor *= intensity;
  for (let channel = 0; channel < 4; channel++)
  {
    LIGHT_COLOR_SCRATCH[channel] =
      params.lightColor[channel] * (1 - warp) + params.lightWarpColor[channel] * warp;
  }
  for (let i = 0; i < items.length; i++)
  {
    const item = items[i];
    const flicker = ComputeBoosterLightFlicker(
      item.lightPhase, params.lightFlickerAmplitude, params.lightFlickerFrequency, animationTime);
    vec3.transformMat4(LIGHT_POSITION_SCRATCH, item.lightPosition, transform);
    lightManager.AddPointLight(
      LIGHT_POSITION_SCRATCH,
      item.lightRadius * radiusFactor,
      [
        LIGHT_COLOR_SCRATCH[0] * flicker,
        LIGHT_COLOR_SCRATCH[1] * flicker,
        LIGHT_COLOR_SCRATCH[2] * flicker,
        LIGHT_COLOR_SCRATCH[3] * flicker
      ]
    );
  }
}

/**
 * Pads a booster set's exact exhaust-point bounding sphere to contain the
 * glow (EveBoosterUtilities.cpp:170-181). The ORDER is load-bearing: offset
 * the LOCAL centre back along -Z by half the ORIGINAL radius, THEN transform
 * the centre, THEN write w as twice the ORIGINAL radius.
 *
 * @param {Float32Array} out - vec4 receiving the padded world sphere
 * @param {Float32Array} boosterBoundingSphere - the exact local sphere
 * @param {Float32Array} transform - lifts the centre to world space
 * @returns {Float32Array} out
 */
export function PadBoosterBoundingSphere(out, boosterBoundingSphere, transform)
{
  const radius = boosterBoundingSphere[3];
  vec3.set(FLARE_POSITION_SCRATCH,
    boosterBoundingSphere[0],
    boosterBoundingSphere[1],
    boosterBoundingSphere[2] - 0.5 * radius);
  vec3.transformMat4(FLARE_POSITION_SCRATCH, FLARE_POSITION_SCRATCH, transform);
  out[0] = FLARE_POSITION_SCRATCH[0];
  out[1] = FLARE_POSITION_SCRATCH[1];
  out[2] = FLARE_POSITION_SCRATCH[2];
  out[3] = 2 * radius;
  return out;
}
