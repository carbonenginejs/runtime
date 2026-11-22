// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightAttributeModifierNoise.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { blue, CcpTime } from "#blue";
import { EveSmartLightBaseAttributeModifier } from "./EveSmartLightBaseAttributeModifier.js";
import { IEveSmartLightGroupAttributeModifier } from "./IEveSmartLightGroupAttributeModifier.js";
import { perlin1DCarbon } from "#math/noise";

/** EveSmartLightAttributeModifierNoise (eve/smartLights/attributeModifiers) - generated from schema shapeHash 60b52eeb.... */
@be.define({
  name: "EveSmartLightAttributeModifierNoise",
  // EveSmartLightAttributeModifierNoise.h:9-11: the C++ base list, in Carbon's order.
  inherit: [ EveSmartLightBaseAttributeModifier, IEveSmartLightGroupAttributeModifier ],
  // EveSmartLightAttributeModifierNoise_Blue.cpp:10-18, in Carbon's order.
  interfaces: [ IEveSmartLightGroupAttributeModifier ],
  members: [
    [ be.ATTR, "noiseAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseFrequency", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "noiseOctaves", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveSmartLightBaseAttributeModifier
})
export class EveSmartLightAttributeModifierNoise extends IEveSmartLightGroupAttributeModifier
{

  /** m_noiseAmplitude (float) [READWRITE, PERSIST] */

  @type.float32
  noiseAmplitude = 0;

  /** m_noiseFrequency (float) [READWRITE, PERSIST] */

  @type.float32
  noiseFrequency = 1;

  /** m_noiseOctaves (uint32_t) [READWRITE, PERSIST] */

  @type.uint32
  noiseOctaves = 1;

  /**
   * Advances the crossfade state machine by the frame delta
   * (EveSmartLightAttributeModifierNoise.cpp:14-17).
   *
   * @implemented
   * @carbon
   */

  UpdateSyncronous(updateContext, _params, activationMultiplier)
  {
    this.UpdateActivationStrength(activationMultiplier, updateContext.GetDeltaT());
  }

  /**
   * Scales the attribute by a Perlin-noise brightness pulse
   * (EveSmartLightAttributeModifierNoise.cpp:19-30), sampled at Blue's frame time
   * in seconds, read here as Carbon reads TimeAsDouble( BeOS->GetCurrentFrameTime() ).
   * PerlinNoise1D(x, 2, 2, n) maps to the shared perlin1DCarbon port.
   *
   * @implemented
   * @carbon
   */

  ProcessAttributeModifier(attribute, placement, _entityPosition, _entityDirection, modifierStrength)
  {
    const activationStrength = this.GetActivationStrength(placement) * modifierStrength;
    const activationAdjustedAmplitude = activationStrength * this.noiseAmplitude;

    if (activationAdjustedAmplitude > 0)
    {
      const noise = perlin1DCarbon(CcpTime.timeAsDouble(blue.os.GetCurrentFrameTime()) * this.noiseFrequency, 2, 2, this.noiseOctaves);
      const noisifiedBrightness = ((noise + 1) / 2) * activationAdjustedAmplitude;
      const scale = 1 + activationStrength * (noisifiedBrightness - 1);
      attribute[0] *= scale;
      attribute[1] *= scale;
      attribute[2] *= scale;
    }
  }

}
