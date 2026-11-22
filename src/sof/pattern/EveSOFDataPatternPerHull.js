import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveSOFDataPatternTransform } from "./EveSOFDataPatternTransform.js";

/** Stores named per-hull transforms for both pattern layers plus flip, clear, and customization policy. */
@be.define({
  name: "EveSOFDataPatternPerHull",
  // EveSOFData.h:425-426: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:254-259, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "transformLayer1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "transformLayer2", be.READWRITE | be.PERSIST ]
  ]
})

export class EveSOFDataPatternPerHull
{

  /** m_transformLayer1 (EveSOFDataPatternTransformPtr) [READWRITE, PERSIST] */

  @type.object.ref("EveSOFDataPatternTransform")
  transformLayer1 = null;

  /** m_transformLayer2 (EveSOFDataPatternTransformPtr) [READWRITE, PERSIST] */

  @type.object.ref("EveSOFDataPatternTransform")
  transformLayer2 = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /**
   * Creates a per-hull pattern transform pair identified by the supplied hull
   * name.
   */
  constructor(name = "")
  {
    this.name = name;
  }

  /**
   * Clears each present layer transform while preserving the transform objects
   * for reuse.
   */
  Empty()
  {
    if (this.transformLayer1) this.transformLayer1.Empty();
    if (this.transformLayer2) this.transformLayer2.Empty();
    return this;
  }

  /** Swaps the first and second layer transform references in place. */
  Flip()
  {
    [this.transformLayer1, this.transformLayer2] = [this.transformLayer2, this.transformLayer1];
    return this;
  }

  /** Routes the two custom masks into their matching per-hull transform layers. */
  SetFromCustomMasks(customMask1, customMask2)
  {
    this.SetTransformLayer1FromCustomMask(customMask1);
    this.SetTransformLayer2FromCustomMask(customMask2);
    return this;
  }

  /**
   * Clears the first transform for a null mask, otherwise creating or reusing it
   * from that mask.
   */
  SetTransformLayer1FromCustomMask(customMask)
  {
    this.transformLayer1 = setTransformFromCustomMask(this.transformLayer1, customMask);
    return this;
  }

  /**
   * Clears the second transform for a null mask, otherwise creating or reusing
   * it from that mask.
   */
  SetTransformLayer2FromCustomMask(customMask)
  {
    this.transformLayer2 = setTransformFromCustomMask(this.transformLayer2, customMask);
    return this;
  }

}

function setTransformFromCustomMask(transform, customMask)
{
  if (!customMask) return null;
  return (transform ?? new EveSOFDataPatternTransform()).SetFromCustomMask(customMask);
}
