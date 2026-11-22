import { exposure as be } from "#be";
import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveSOFDataPatternLayer } from "./EveSOFDataPatternLayer.js";
import { EveSOFDataPatternPerHull } from "./EveSOFDataPatternPerHull.js";
import { ErrSOFProjectionNotFound } from "./ErrSOFProjectionNotFound.js";
import { BlueList } from "#blue";
import { EveSOFDataPatternApplicationGroup } from "./EveSOFDataPatternApplicationGroup.js";

/** Defines a named two-layer pattern with application groups, per-hull lookup, flip policy, and custom mask support. */
@be.define({
  name: "EveSOFDataPattern",
  // EveSOFData.h:541-542: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveSOFData_Blue2.cpp:201-209, in Carbon's order.
  members: [
    [ be.ATTR, "sof6", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "layer2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "projections", be.READ | be.PERSIST ],
    [ be.ATTR, "applicationGroups", be.READ | be.PERSIST ]
  ]
})

export class EveSOFDataPattern extends IRoot
{

  /** m_projections (PEveSOFDataPatternPerHullVector) [READ, PERSIST] */

  @type.list("EveSOFDataPatternPerHull")
  projections = new BlueList(EveSOFDataPatternPerHull, { className: "EveSOFDataPatternPerHull" });

  /** m_applicationGroups (PEveSOFDataPatternApplicationGroupVector) [READ, PERSIST] */

  @type.list("EveSOFDataPatternApplicationGroup")
  applicationGroups = new BlueList(EveSOFDataPatternApplicationGroup, { className: "EveSOFDataPatternApplicationGroup" });

  /** m_layer1 (EveSOFDataPatternLayerPtr) [READWRITE, PERSIST] */

  @type.object.ref("EveSOFDataPatternLayer")
  layer1 = null;

  /** m_layer2 (EveSOFDataPatternLayerPtr) [READWRITE, PERSIST] */

  @type.object.ref("EveSOFDataPatternLayer")
  layer2 = null;

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_sof6 (bool) [READWRITE, PERSIST] */

  @type.boolean
  sof6 = false;

  /** Tests for a case-insensitive hull projection within this pattern. */
  Has(hullName)
  {
    return this.IndexOfProjection(hullName) !== -1;
  }

  /**
   * Returns the pattern's shared layers and hull-specific transforms, or rejects
   * a missing projection.
   */
  Get(hullName)
  {
    const index = this.IndexOfProjection(hullName);
    if (index === -1)
    {
      throw new ErrSOFProjectionNotFound({ pattern: this.name, projection: hullName });
    }
    const projection = this.projections[index];
    return {
      name: this.name,
      layer1: this.layer1,
      layer2: this.layer2,
      transformLayer1: projection.transformLayer1,
      transformLayer2: projection.transformLayer2
    };
  }

  /**
   * Locates a hull projection case-insensitively and returns its array index or
   * -1.
   */
  IndexOfProjection(hullName)
  {
    const name = String(hullName ?? "").toUpperCase();
    return this.projections.findIndex(value => String(value?.name ?? "").toUpperCase() === name);
  }

  /**
   * Clears authored texture and material state from each existing layer while
   * retaining the layer objects.
   */
  EmptyLayers()
  {
    if (this.layer1) this.layer1.Empty();
    if (this.layer2) this.layer2.Empty();
    return this;
  }

  /** Swaps the first and second authored layer references in place. */
  FlipLayers()
  {
    [this.layer1, this.layer2] = [this.layer2, this.layer1];
    return this;
  }

  /**
   * Mirrors the paired transforms in every hull projection without exchanging
   * the shared layers.
   */
  FlipTransformLayers()
  {
    this.projections.forEach(projection => {
      if (projection) projection.Flip();
    });
    return this;
  }

  /**
   * Exchanges both shared layers and each projection's paired transforms as one
   * in-place operation.
   */
  Flip()
  {
    this.FlipLayers();
    this.FlipTransformLayers();
    return this;
  }

  /**
   * Creates, updates, or clears the two pattern layers from caller-supplied
   * custom-mask descriptors.
   */
  SetLayersFromCustomMasks(customMask1, customMask2)
  {
    this.layer1 = setLayerFromCustomMask(this.layer1, customMask1, "PatternMask1Map");
    this.layer2 = setLayerFromCustomMask(this.layer2, customMask2, "PatternMask2Map");
    return this;
  }

  /**
   * Creates or reuses the requested hull projection, copies both custom-mask
   * transforms into it, and returns that projection.
   */
  SetHullProjectionFromCustomMasks(hullName, customMask1, customMask2)
  {
    if (!hullName) throw new TypeError("EveSOFDataPattern requires a hull name");
    const index = this.IndexOfProjection(hullName);
    const projection = index === -1
      ? new EveSOFDataPatternPerHull(hullName)
      : this.projections[index];
    if (index === -1) this.projections.push(projection);
    projection.SetFromCustomMasks(customMask1, customMask2);
    return projection;
  }

}

function setLayerFromCustomMask(layer, customMask, textureName)
{
  if (!customMask) return null;
  return (layer ?? new EveSOFDataPatternLayer(textureName)).SetFromCustomMask(customMask);
}
