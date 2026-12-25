import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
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

export class EveSOFDataPatternPerHull extends IRoot
{

  /** m_transformLayer1 (EveSOFDataPatternTransformPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataPatternTransform")
  transformLayer1 = null;

  /** m_transformLayer2 (EveSOFDataPatternTransformPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveSOFDataPatternTransform")
  transformLayer2 = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  @meta.ui({
    widget: "hullpicker"
  })
  name = "";

  /**
   * Creates a per-hull pattern transform pair identified by the supplied hull
   * name.
   *
   * @param {string} [name=""] The hull's name.
   */
  constructor(name = "")
  {
    super();
    this.name = name;
  }

  /**
   * Clears each present layer transform while preserving the transform objects
   * for reuse.
   *
   * @returns {this} This projection.
   */
  Empty()
  {
    if (this.transformLayer1) this.transformLayer1.Empty();
    if (this.transformLayer2) this.transformLayer2.Empty();
    return this;
  }

  /**
   * Swaps the first and second layer transform references in place.
   *
   * @returns {this} This projection.
   */
  Flip()
  {
    [this.transformLayer1, this.transformLayer2] = [this.transformLayer2, this.transformLayer1];
    return this;
  }

  /**
   * Routes the two custom masks into their matching per-hull transform layers.
   *
   * @param {object|null} customMask1 The first transform's custom mask (`translation`, `scaling`, `rotation`,
   *   `isMirrored`); null removes the transform.
   * @param {object|null} customMask2 The second transform's custom mask; null removes the transform.
   * @returns {this} This projection.
   */
  SetFromCustomMasks(customMask1, customMask2)
  {
    this.SetTransformLayer1FromCustomMask(customMask1);
    this.SetTransformLayer2FromCustomMask(customMask2);
    return this;
  }

  /**
   * Clears the first transform for a null mask, otherwise creating or reusing it
   * from that mask.
   *
   * @param {object|null} customMask The custom mask (`translation`, `scaling`, `rotation`, `isMirrored`), or null.
   * @returns {this} This projection.
   */
  SetTransformLayer1FromCustomMask(customMask)
  {
    this.transformLayer1 = setTransformFromCustomMask(this.transformLayer1, customMask);
    return this;
  }

  /**
   * Clears the second transform for a null mask, otherwise creating or reusing
   * it from that mask.
   *
   * @param {object|null} customMask The custom mask (`translation`, `scaling`, `rotation`, `isMirrored`), or null.
   * @returns {this} This projection.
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
