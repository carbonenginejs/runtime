import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInheritProperties.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInheritProperties.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInheritProperties_Blue.cpp
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";


const COLOR_PROPERTIES = Object.freeze([
  "Primary",
  "Secondary",
  "Tertiary",
  "Black",
  "White",
  "Yellow",
  "Orange",
  "Red",
  "Blue",
  "Green",
  "Cyan",
  "Fire",
  "Hull",
  "Glass",
  "Reactor",
  "Darkhull",
  "Booster",
  "Killmark",
  "PrimaryLight",
  "SecondaryLight",
  "TertiaryLight",
  "WhiteLight",
  "PrimaryHologram",
  "SecondaryHologram",
  "TertiaryHologram",
  "State0",
  "State1",
  "State2",
  "State3",
  "StateVulnerable",
  "StateInvulnerable",
  "PrimaryForcefield",
  "SecondaryForcefield",
  "PrimaryBanner",
  "PrimaryFx",
  "SecondaryFx",
  "PrimarySpotlight",
  "SecondarySpotlight",
  "TertiarySpotlight",
  "PrimaryBillboard",
  "PrimaryWarpFx",
  "PrimaryAttackFx",
  "PrimarySiegeFx",
  "PrimaryDockedFx"
]);


/**
 * The SOF colour set a space object hands down to its children: one colour per
 * named material slot (Primary, Hull, Booster, State0, ...) in a fixed order.
 */
// Self-map: EveChildInheritProperties_Blue.cpp:13-14 (EXPOSURE_BEGIN / MAP_INTERFACE).

@be.define({
  name: "EveChildInheritProperties",
  // EveChildInheritProperties.h:9-10: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "Primary", be.READ ],
    [ be.ATTR, "Secondary", be.READ ],
    [ be.ATTR, "Tertiary", be.READ ],
    [ be.ATTR, "Black", be.READ ],
    [ be.ATTR, "White", be.READ ],
    [ be.ATTR, "Yellow", be.READ ],
    [ be.ATTR, "Orange", be.READ ],
    [ be.ATTR, "Red", be.READ ],
    [ be.ATTR, "Blue", be.READ ],
    [ be.ATTR, "Green", be.READ ],
    [ be.ATTR, "Cyan", be.READ ],
    [ be.ATTR, "Fire", be.READ ],
    [ be.ATTR, "Hull", be.READ ],
    [ be.ATTR, "Glass", be.READ ],
    [ be.ATTR, "Reactor", be.READ ],
    [ be.ATTR, "Darkhull", be.READ ],
    [ be.ATTR, "Booster", be.READ ],
    [ be.ATTR, "Killmark", be.READ ],
    [ be.ATTR, "PrimaryLight", be.READ ],
    [ be.ATTR, "SecondaryLight", be.READ ],
    [ be.ATTR, "TertiaryLight", be.READ ],
    [ be.ATTR, "WhiteLight", be.READ ],
    [ be.ATTR, "PrimarySpotlight", be.READ ],
    [ be.ATTR, "SecondarySpotlight", be.READ ],
    [ be.ATTR, "TertiarySpotlight", be.READ ],
    [ be.ATTR, "PrimaryHologram", be.READ ],
    [ be.ATTR, "SecondaryHologram", be.READ ],
    [ be.ATTR, "TertiaryHologram", be.READ ],
    [ be.ATTR, "State0", be.READ ],
    [ be.ATTR, "State1", be.READ ],
    [ be.ATTR, "State2", be.READ ],
    [ be.ATTR, "State3", be.READ ],
    [ be.ATTR, "StateVulnerable", be.READ ],
    [ be.ATTR, "StateInvulnerable", be.READ ],
    [ be.ATTR, "PrimaryForcefield", be.READ ],
    [ be.ATTR, "SecondaryForcefield", be.READ ],
    [ be.ATTR, "PrimaryBanner", be.READ ],
    [ be.ATTR, "PrimaryBillboard", be.READ ],
    [ be.ATTR, "PrimaryFx", be.READ ],
    [ be.ATTR, "SecondaryFx", be.READ ],
    [ be.ATTR, "PrimaryWarpFx", be.READ ],
    [ be.ATTR, "PrimaryAttackFx", be.READ ],
    [ be.ATTR, "PrimarySiegeFx", be.READ ],
    [ be.ATTR, "PrimaryDockedFx", be.READ ],
    [ meta.ATTR, "Primary", meta.PERSIST ],
    [ meta.ATTR, "Secondary", meta.PERSIST ],
    [ meta.ATTR, "Tertiary", meta.PERSIST ],
    [ meta.ATTR, "Black", meta.PERSIST ],
    [ meta.ATTR, "White", meta.PERSIST ],
    [ meta.ATTR, "Yellow", meta.PERSIST ],
    [ meta.ATTR, "Orange", meta.PERSIST ],
    [ meta.ATTR, "Red", meta.PERSIST ],
    [ meta.ATTR, "Blue", meta.PERSIST ],
    [ meta.ATTR, "Green", meta.PERSIST ],
    [ meta.ATTR, "Cyan", meta.PERSIST ],
    [ meta.ATTR, "Fire", meta.PERSIST ],
    [ meta.ATTR, "Hull", meta.PERSIST ],
    [ meta.ATTR, "Glass", meta.PERSIST ],
    [ meta.ATTR, "Reactor", meta.PERSIST ],
    [ meta.ATTR, "Darkhull", meta.PERSIST ],
    [ meta.ATTR, "Booster", meta.PERSIST ],
    [ meta.ATTR, "Killmark", meta.PERSIST ],
    [ meta.ATTR, "PrimaryLight", meta.PERSIST ],
    [ meta.ATTR, "SecondaryLight", meta.PERSIST ],
    [ meta.ATTR, "TertiaryLight", meta.PERSIST ],
    [ meta.ATTR, "WhiteLight", meta.PERSIST ],
    [ meta.ATTR, "PrimarySpotlight", meta.PERSIST ],
    [ meta.ATTR, "SecondarySpotlight", meta.PERSIST ],
    [ meta.ATTR, "TertiarySpotlight", meta.PERSIST ],
    [ meta.ATTR, "PrimaryHologram", meta.PERSIST ],
    [ meta.ATTR, "SecondaryHologram", meta.PERSIST ],
    [ meta.ATTR, "TertiaryHologram", meta.PERSIST ],
    [ meta.ATTR, "State0", meta.PERSIST ],
    [ meta.ATTR, "State1", meta.PERSIST ],
    [ meta.ATTR, "State2", meta.PERSIST ],
    [ meta.ATTR, "State3", meta.PERSIST ],
    [ meta.ATTR, "StateVulnerable", meta.PERSIST ],
    [ meta.ATTR, "StateInvulnerable", meta.PERSIST ],
    [ meta.ATTR, "PrimaryForcefield", meta.PERSIST ],
    [ meta.ATTR, "SecondaryForcefield", meta.PERSIST ],
    [ meta.ATTR, "PrimaryBanner", meta.PERSIST ],
    [ meta.ATTR, "PrimaryBillboard", meta.PERSIST ],
    [ meta.ATTR, "PrimaryFx", meta.PERSIST ],
    [ meta.ATTR, "SecondaryFx", meta.PERSIST ],
    [ meta.ATTR, "PrimaryWarpFx", meta.PERSIST ],
    [ meta.ATTR, "PrimaryAttackFx", meta.PERSIST ],
    [ meta.ATTR, "PrimarySiegeFx", meta.PERSIST ],
    [ meta.ATTR, "PrimaryDockedFx", meta.PERSIST ]
  ]
})
export class EveChildInheritProperties extends IRoot
{
  /**
   * Inherited SOF Primary colour, stored as a four-component vector.
   * Carbon Primary exposure (EveChildInheritProperties_Blue.cpp:19).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Primary = vec4.create();

  /**
   * Inherited SOF Secondary colour, stored as a four-component vector.
   * Carbon Secondary exposure (EveChildInheritProperties_Blue.cpp:20).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Secondary = vec4.create();

  /**
   * Inherited SOF Tertiary colour, stored as a four-component vector.
   * Carbon Tertiary exposure (EveChildInheritProperties_Blue.cpp:21).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Tertiary = vec4.create();

  /**
   * Inherited SOF Black colour, stored as a four-component vector.
   * Carbon Black exposure (EveChildInheritProperties_Blue.cpp:22).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Black = vec4.create();

  /**
   * Inherited SOF White colour, stored as a four-component vector.
   * Carbon White exposure (EveChildInheritProperties_Blue.cpp:23).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  White = vec4.create();

  /**
   * Inherited SOF Yellow colour, stored as a four-component vector.
   * Carbon Yellow exposure (EveChildInheritProperties_Blue.cpp:24).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Yellow = vec4.create();

  /**
   * Inherited SOF Orange colour, stored as a four-component vector.
   * Carbon Orange exposure (EveChildInheritProperties_Blue.cpp:25).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Orange = vec4.create();

  /**
   * Inherited SOF Red colour, stored as a four-component vector.
   * Carbon Red exposure (EveChildInheritProperties_Blue.cpp:26).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Red = vec4.create();

  /**
   * Inherited SOF Blue colour, stored as a four-component vector.
   * Carbon Blue exposure (EveChildInheritProperties_Blue.cpp:27).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Blue = vec4.create();

  /**
   * Inherited SOF Green colour, stored as a four-component vector.
   * Carbon Green exposure (EveChildInheritProperties_Blue.cpp:28).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Green = vec4.create();

  /**
   * Inherited SOF Cyan colour, stored as a four-component vector.
   * Carbon Cyan exposure (EveChildInheritProperties_Blue.cpp:29).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Cyan = vec4.create();

  /**
   * Inherited SOF Fire colour, stored as a four-component vector.
   * Carbon Fire exposure (EveChildInheritProperties_Blue.cpp:30).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Fire = vec4.create();

  /**
   * Inherited SOF Hull colour, stored as a four-component vector.
   * Carbon Hull exposure (EveChildInheritProperties_Blue.cpp:31).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Hull = vec4.create();

  /**
   * Inherited SOF Glass colour, stored as a four-component vector.
   * Carbon Glass exposure (EveChildInheritProperties_Blue.cpp:32).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Glass = vec4.create();

  /**
   * Inherited SOF Reactor colour, stored as a four-component vector.
   * Carbon Reactor exposure (EveChildInheritProperties_Blue.cpp:33).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Reactor = vec4.create();

  /**
   * Inherited SOF Darkhull colour, stored as a four-component vector.
   * Carbon Darkhull exposure (EveChildInheritProperties_Blue.cpp:34).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Darkhull = vec4.create();

  /**
   * Inherited SOF Booster colour, stored as a four-component vector.
   * Carbon Booster exposure (EveChildInheritProperties_Blue.cpp:35).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Booster = vec4.create();

  /**
   * Inherited SOF Killmark colour, stored as a four-component vector.
   * Carbon Killmark exposure (EveChildInheritProperties_Blue.cpp:36).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  Killmark = vec4.create();

  /**
   * Inherited SOF PrimaryLight colour, stored as a four-component vector.
   * Carbon PrimaryLight exposure (EveChildInheritProperties_Blue.cpp:37).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimaryLight = vec4.create();

  /**
   * Inherited SOF SecondaryLight colour, stored as a four-component vector.
   * Carbon SecondaryLight exposure (EveChildInheritProperties_Blue.cpp:38).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  SecondaryLight = vec4.create();

  /**
   * Inherited SOF TertiaryLight colour, stored as a four-component vector.
   * Carbon TertiaryLight exposure (EveChildInheritProperties_Blue.cpp:39).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  TertiaryLight = vec4.create();

  /**
   * Inherited SOF WhiteLight colour, stored as a four-component vector.
   * Carbon WhiteLight exposure (EveChildInheritProperties_Blue.cpp:40).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  WhiteLight = vec4.create();

  /**
   * Inherited SOF PrimarySpotlight colour, stored as a four-component vector.
   * Carbon PrimarySpotlight exposure (EveChildInheritProperties_Blue.cpp:41).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimarySpotlight = vec4.create();

  /**
   * Inherited SOF SecondarySpotlight colour, stored as a four-component vector.
   * Carbon SecondarySpotlight exposure (EveChildInheritProperties_Blue.cpp:42).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  SecondarySpotlight = vec4.create();

  /**
   * Inherited SOF TertiarySpotlight colour, stored as a four-component vector.
   * Carbon TertiarySpotlight exposure (EveChildInheritProperties_Blue.cpp:43).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  TertiarySpotlight = vec4.create();

  /**
   * Inherited SOF PrimaryHologram colour, stored as a four-component vector.
   * Carbon PrimaryHologram exposure (EveChildInheritProperties_Blue.cpp:44).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimaryHologram = vec4.create();

  /**
   * Inherited SOF SecondaryHologram colour, stored as a four-component vector.
   * Carbon SecondaryHologram exposure (EveChildInheritProperties_Blue.cpp:45).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  SecondaryHologram = vec4.create();

  /**
   * Inherited SOF TertiaryHologram colour, stored as a four-component vector.
   * Carbon TertiaryHologram exposure (EveChildInheritProperties_Blue.cpp:46).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  TertiaryHologram = vec4.create();

  /**
   * Inherited SOF State0 colour, stored as a four-component vector.
   * Carbon State0 exposure (EveChildInheritProperties_Blue.cpp:47).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  State0 = vec4.create();

  /**
   * Inherited SOF State1 colour, stored as a four-component vector.
   * Carbon State1 exposure (EveChildInheritProperties_Blue.cpp:48).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  State1 = vec4.create();

  /**
   * Inherited SOF State2 colour, stored as a four-component vector.
   * Carbon State2 exposure (EveChildInheritProperties_Blue.cpp:49).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  State2 = vec4.create();

  /**
   * Inherited SOF State3 colour, stored as a four-component vector.
   * Carbon State3 exposure (EveChildInheritProperties_Blue.cpp:50).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  State3 = vec4.create();

  /**
   * Inherited SOF StateVulnerable colour, stored as a four-component vector.
   * Carbon StateVulnerable exposure (EveChildInheritProperties_Blue.cpp:51).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  StateVulnerable = vec4.create();

  /**
   * Inherited SOF StateInvulnerable colour, stored as a four-component vector.
   * Carbon StateInvulnerable exposure (EveChildInheritProperties_Blue.cpp:52).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  StateInvulnerable = vec4.create();

  /**
   * Inherited SOF PrimaryForcefield colour, stored as a four-component vector.
   * Carbon PrimaryForcefield exposure (EveChildInheritProperties_Blue.cpp:53).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimaryForcefield = vec4.create();

  /**
   * Inherited SOF SecondaryForcefield colour, stored as a four-component vector.
   * Carbon SecondaryForcefield exposure (EveChildInheritProperties_Blue.cpp:54).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  SecondaryForcefield = vec4.create();

  /**
   * Inherited SOF PrimaryBanner colour, stored as a four-component vector.
   * Carbon PrimaryBanner exposure (EveChildInheritProperties_Blue.cpp:55).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimaryBanner = vec4.create();

  /**
   * Inherited SOF PrimaryBillboard colour, stored as a four-component vector.
   * Carbon PrimaryBillboard exposure (EveChildInheritProperties_Blue.cpp:56).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimaryBillboard = vec4.create();

  /**
   * Inherited SOF PrimaryFx colour, stored as a four-component vector.
   * Carbon PrimaryFx exposure (EveChildInheritProperties_Blue.cpp:57).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimaryFx = vec4.create();

  /**
   * Inherited SOF SecondaryFx colour, stored as a four-component vector.
   * Carbon SecondaryFx exposure (EveChildInheritProperties_Blue.cpp:58).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  SecondaryFx = vec4.create();

  /**
   * Inherited SOF PrimaryWarpFx colour, stored as a four-component vector.
   * Carbon PrimaryWarpFx exposure (EveChildInheritProperties_Blue.cpp:59).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimaryWarpFx = vec4.create();

  /**
   * Inherited SOF PrimaryAttackFx colour, stored as a four-component vector.
   * Carbon PrimaryAttackFx exposure (EveChildInheritProperties_Blue.cpp:60).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimaryAttackFx = vec4.create();

  /**
   * Inherited SOF PrimarySiegeFx colour, stored as a four-component vector.
   * Carbon PrimarySiegeFx exposure (EveChildInheritProperties_Blue.cpp:61).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimarySiegeFx = vec4.create();

  /**
   * Inherited SOF PrimaryDockedFx colour, stored as a four-component vector.
   * Carbon PrimaryDockedFx exposure (EveChildInheritProperties_Blue.cpp:62).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {vec4}
   */
  @type.color
  @meta.ui({
    group: "SOF Faction Glow Colors"
  })
  PrimaryDockedFx = vec4.create();

  /** The colour members in COLOR_PROPERTIES order, as GetProperties returns them. */
  _properties = COLOR_PROPERTIES.map(name => this[name]);

  /**
   * Copies an indexed colour set into the named colour fields in the fixed SOF
   * property order; a nullish set is ignored, and the set must hold at least as
   * many entries as there are properties.
   *
   * @param {Array<vec4>|null} colorSet The colors in SOF property order; null or undefined is ignored.
   * @implemented
   * @carbon
   */
  SetProperties(colorSet)
  {
    if (!colorSet) return;
    for (let index = 0; index < this._properties.length; index++)
    {
      vec4.copy(this._properties[index], colorSet[index]);
    }
  }

  /**
   * Returns the colour vectors in SOF property order; the array and its vectors
   * are this object's live storage, not copies, so writes through it change the
   * inherited colours.
   *
   * @returns {Array<vec4>} The color vectors in SOF property order.
   * @implemented
   * @carbon
   */
  GetProperties()
  {
    return this._properties;
  }
}
