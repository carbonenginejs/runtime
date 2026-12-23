import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Particle/Tr2ParticleElementDeclaration.h
// Promoted to hand-maintained source 2026-07-23 (Carbon-verified property shell; schema particle/Tr2ParticleElementDeclaration.json.).
import { type } from "#schema";
import { Tr2ParticleElementDeclarationName } from "./Tr2ParticleElementDeclarationName.js";

/** Tr2ParticleElementDeclaration (particle) - generated from schema shapeHash 272e6639.... */
@be.define({
  name: "Tr2ParticleElementDeclaration",
  // Tr2ParticleElementDeclaration.h:203: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2ParticleElementDeclaration_Blue.cpp:36-49, in Carbon's order.
  members: [
    [ be.ATTR_CHOOSER, "elementType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2ParticleElementDeclarationName.Type" ],
    [ be.PROP_RO, "name" ],
    [ be.ATTR, "customName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "dimension", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "usageIndex", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "usedByGPU", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2ParticleElementDeclaration extends IRoot
{

  /**
   * m_name.m_type (Tr2ParticleElementDeclarationName::Type) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Particle/Tr2ParticleElementDeclaration_Blue.cpp:39); chooser Tr2ParticleElementDeclarationNameTypeChooser (trinity/trinity/Particle/Tr2ParticleElementDeclaration_Blue.cpp:6).
   */
  @type.int32
  @type.enum("trinity.Tr2ParticleElementDeclarationName.Type")
  elementType = 4;

  /**
   * Carbon MAP_PROPERTY_READONLY "name" over GetName
   * (Tr2ParticleElementDeclaration_Blue.cpp:45): the element name composed of
   * type and customName.
   *
   * @implemented
   * @returns {string} The custom name, or the semantic type's name.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /** m_name.m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  customName = "";

  /** m_dimension (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  dimension = 1;

  /** m_usedByGPU (bool) [READWRITE, PERSIST] */
  @type.boolean
  usedByGPU = true;

  /** m_usageIndex (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  usageIndex = 0;

  /**
   * Returns the semantic dimension, or the authored dimension for CUSTOM elements.
   * Carbon GetSize (Tr2ParticleElementDeclaration.cpp:118-132).
   *
   * @implemented
   * @returns {number} Two for lifetime, three for position or velocity, one for mass,
   * or the custom dimension.
   * @carbon
   */
  GetSize()
  {
    if (this.elementType === Tr2ParticleElementDeclarationName.Type.CUSTOM)
    {
      return this.dimension;
    }
    return Tr2ParticleElementDeclaration._sizes[this.elementType];
  }

  static _sizes = Object.freeze([2, 3, 3, 1]);

  /**
   * Returns the authored custom name for CUSTOM elements, and the semantic's
   * enum name for the built-in types.
   *
   * @returns {string} The custom name, or the semantic type's name.
   * @carbon
   */
  GetName()
  {
    return this.elementType === Tr2ParticleElementDeclaration.Type.CUSTOM
      ? this.customName
      : Object.keys(Tr2ParticleElementDeclaration.Type).find(name => Tr2ParticleElementDeclaration.Type[name] === this.elementType) ?? "";
  }

  static Type = Tr2ParticleElementDeclarationName.Type;

}
