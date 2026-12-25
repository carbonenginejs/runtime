// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionAttributeModifiers/EveDistributionModifierProcessLifetime.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { IEveDistributionModifier } from "./IEveDistributionModifier.js";
import { DistributionEntityLifeTimeEvent } from "./enums.js";

/** Ends or respawns a distributed placement with the authored lifetime event after its lifetime duration expires. */
@be.define({
  name: "EveDistributionModifierProcessLifetime",
  // EveDistributionModifierProcessLifetime.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionModifier ],
  // EveDistributionModifierProcessLifetime_Blue.cpp:23-28, in Carbon's order.
  interfaces: [ IEveDistributionModifier ],
  members: [
    [ be.ATTR, "lifetimeDuration", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "killEvent", be.READWRITE | be.PERSIST | be.ENUM, "trinity.lifetimeEvent" ]
  ]
})
@meta.ui({
  icon: "person-cane"
})
export class EveDistributionModifierProcessLifetime extends IEveDistributionModifier
{

  /**
   * m_killEvent (DistributionEntityLifeTimeEvent - enum DistributionEntityLifeTimeEvent) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionAttributeModifiers/EveDistributionModifierProcessLifetime_Blue.cpp:28); chooser LifetimeEventChooser (trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionAttributeModifiers/EveDistributionModifierProcessLifetime_Blue.cpp:6).
   */
  @type.int32
  @type.enum("trinity.lifetimeEvent")
  killEvent = 1;

  /** m_lifetimeDuration (float) [READWRITE, PERSIST] */
  @type.float32
  lifetimeDuration = -1;

  /**
   * Reports no transform effect, so this modifier alone never forces the
   * distribution into its per-frame transform reset.
   *
   * @implemented
   * @returns {boolean} Always false.
   */
  AffectsTransform()
  {
    return false;
  }

  /**
   * Returns the authored kill event once a placement's accumulated lifetime
   * passes lifetimeDuration, and DO_NOTHING otherwise or when no positive
   * duration is authored.
   *
   * @implemented
   * @carbon
   * @param {PlacementDataWithIdentifier} placement The placement whose accumulated lifetime is tested.
   * @param {number} _deltaTime The frame delta; unused.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   * @returns {number} The authored kill event, or DO_NOTHING.
   */
  ProcessDistributionModifier(placement, _deltaTime, _params)
  {
    return placement.lifeTime > this.lifetimeDuration && this.lifetimeDuration > 0
      ? this.killEvent
      : EveDistributionModifierProcessLifetime.DistributionEntityLifeTimeEvent.DO_NOTHING;
  }

  /**
   * Carbon's `DistributionEntityLifeTimeEvent` (trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/
   * DistributionAttributeModifiers/IEveDistributionModifier.h:6), the values of `killEvent`.
   */
  static DistributionEntityLifeTimeEvent = DistributionEntityLifeTimeEvent;

}
