// Source: trinity/trinity/Eve/SpaceObject/Utils/EveBoosterUtilities.cpp:106-131
// Both SOF values and live Trinity sets need the same flare positions and random draw.
// SOF cannot import Trinity, so this sits beside GenerateBoosterLightPhase in global utils.
import { random as carbonRandom } from "#math/random";
import { vec3 } from "#math/vec3";

const FLARE_POSITION_SCRATCH = vec3.create();
const FLARE_DIRECTION_SCRATCH = vec3.create();
const FLARE_SPRITE_SCRATCH = vec3.create();

/**
 * Adds the three flare sprites Carbon authors per booster - the glow, the
 * symmetric halo and the separately scaled X/Y halo - placed at increasing
 * distances back along the booster's -Z axis and sharing one random blink
 * seed; the axis is shortened for boosters below scale 3
 * (EveBoosterUtilities.cpp:106-131).
 *
 * @param {Object} glows - the EveSpriteSet receiving the flares
 * @param {Float32Array} transform - the booster's local transform
 * @param {Object} params - {glowScale, glowColor, warpGlowColor,
 *   symHaloScale, haloScaleX, haloScaleY, haloColor, warpHaloColor}
 */
export function CreateBoosterFlares(glows, transform, params)
{
  vec3.set(FLARE_POSITION_SCRATCH, transform[12], transform[13], transform[14]);
  vec3.set(FLARE_DIRECTION_SCRATCH, transform[8], transform[9], transform[10]);
  const scale = Math.max(
    Math.sqrt(transform[0] * transform[0] + transform[1] * transform[1] + transform[2] * transform[2]),
    Math.sqrt(transform[4] * transform[4] + transform[5] * transform[5] + transform[6] * transform[6])
  );
  // Carbon normalizes unconditionally; a zero direction is kept zero here
  // rather than going NaN (established adaptation).
  if (vec3.squaredLength(FLARE_DIRECTION_SCRATCH))
  {
    vec3.normalize(FLARE_DIRECTION_SCRATCH, FLARE_DIRECTION_SCRATCH);
  }
  if (scale < 3)
  {
    vec3.scale(FLARE_DIRECTION_SCRATCH, FLARE_DIRECTION_SCRATCH, scale / 3);
  }

  const seed = carbonRandom.triFloatRandom01() * 0.7;
  AddBoosterFlare(glows, FLARE_POSITION_SCRATCH, FLARE_DIRECTION_SCRATCH, 2.5, seed, seed,
    scale * params.glowScale, scale * params.glowScale, params.glowColor, params.warpGlowColor);
  AddBoosterFlare(glows, FLARE_POSITION_SCRATCH, FLARE_DIRECTION_SCRATCH, 3, seed, 1 + seed,
    scale * params.symHaloScale, scale * params.symHaloScale, params.haloColor, params.warpHaloColor);
  AddBoosterFlare(glows, FLARE_POSITION_SCRATCH, FLARE_DIRECTION_SCRATCH, 3.01, seed, 1 + seed,
    scale * params.haloScaleX, scale * params.haloScaleY, params.haloColor, params.warpHaloColor);
}

/** Adds one flare sprite offset back along the booster direction. */
function AddBoosterFlare(glows, position, direction, distance, blinkRate, blinkPhase, minScale, maxScale, color, warpColor)
{
  vec3.scaleAndAdd(FLARE_SPRITE_SCRATCH, position, direction, -distance);
  glows.Add__Blink(FLARE_SPRITE_SCRATCH, blinkRate, blinkPhase, minScale, maxScale, 0, color, warpColor);
}
