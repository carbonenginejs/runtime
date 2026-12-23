// Source: trinity/trinity/Particle/Tr2ConsecutiveIntegerAttributeGenerator.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { ITr2AttributeGenerator } from "./ITr2AttributeGenerator.js";
import { vec4 } from "#math/vec4";
import { bindParticleElement } from "../element/particleElementBinding.js";
import { Tr2ParticleElementDeclaration } from "../element/Tr2ParticleElementDeclaration.js";

/** Generates a per-particle attribute as a cycling, wrapped incrementing integer counter within a range. */
@be.define({
  name: "Tr2ConsecutiveIntegerAttributeGenerator",
  // Tr2ConsecutiveIntegerAttributeGenerator.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ ITr2AttributeGenerator ],
  // Tr2ConsecutiveIntegerAttributeGenerator_Blue.cpp:12-27, in Carbon's order.
  interfaces: [ ITr2AttributeGenerator ],
  members: [
    [ be.PROP_RO, "name" ],
    [ be.ATTR_CHOOSER, "elementType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2ParticleElementDeclarationName.Type" ],
    [ be.ATTR, "customName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minRange", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxRange", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "valid", be.READ ],
    [ be.PROP_RO, "dimension" ]
  ]
})
export class Tr2ConsecutiveIntegerAttributeGenerator extends ITr2AttributeGenerator
{

  /** @carbon */
  _currentValues = new Uint32Array(4);

  /** @carbon */
  _element = null;

  /**
   * m_name.m_type (Tr2ParticleElementDeclarationName::Type) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Particle/Tr2ConsecutiveIntegerAttributeGenerator_Blue.cpp:17); chooser Tr2ParticleElementDeclarationNameTypeChooser (trinity/trinity/Particle/Tr2ParticleElementDeclaration_Blue.cpp:6).
   */
  @type.int32
  @type.enum("trinity.Tr2ParticleElementDeclarationName.Type")
  elementType = Tr2ParticleElementDeclaration.Type.CUSTOM;

  /** m_name.m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  customName = "";

  /** m_maxRange (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  maxRange = vec4.create();

  /** m_minRange (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  minRange = vec4.create();

  /** m_valid (bool) [READ] */
  @type.boolean
  valid = false;

  /**
   * Carbon MAP_PROPERTY_READONLY "name" over GetName
   * (Tr2ConsecutiveIntegerAttributeGenerator_Blue.cpp:16): the element name composed of type and
   * customName.
   *
   * @implemented
   * @returns {string} The element name.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /**
   * Carbon MAP_PROPERTY_READONLY "dimension" over GetDimension
   * (Tr2ConsecutiveIntegerAttributeGenerator_Blue.cpp:27): the bound element's dimension, or 0 when
   * unbound.
   *
   * @implemented
   * @returns {number} The bound element's dimension, or 0.
   */
  @type.uint32
  get dimension()
  {
    return this.GetDimension();
  }

  /**
   * Resolves the target element by semantic type or custom name, marking the generator valid only when it resolves.
   *
   * @implemented
   * @param {Tr2ParticleSystem} particleSystem The particle system whose element is claimed.
   * @param {Set<string>} boundElements The element keys already claimed; the claimed key is added.
   * @returns {boolean} True when the element resolved and was not claimed before.
   * @carbon
   */
  Bind(particleSystem, boundElements)
  {
    this._element = this.elementType === Tr2ParticleElementDeclaration.Type.CUSTOM
      ? bindParticleElement(particleSystem, this.customName, boundElements)
      : bindParticleElement(particleSystem, this.elementType, boundElements);
    this.valid = !!this._element;
    return this.valid;
  }

  /**
   * Advances and wraps a per-component running counter and writes it into the particle's element slot.
   *
   * @adapted no particle pointers: takes the particle's index and writes through the bound element's typed array.
   * @param {?vec3} position The spawn position; not read.
   * @param {?vec3} velocity The spawn velocity; not read.
   * @param {number} index The particle whose element slot is written.
   * @carbon
   */
  Generate(position, velocity, index)
  {
    if (!this.valid)
    {
      return;
    }
    const offset = this._element.startOffset + index * this._element.instanceStride;
    for (let component = 0; component < this._element.dimension; component++)
    {
      this._currentValues[component]++;
      // Fix (Tr2ConsecutiveIntegerAttributeGenerator.cpp:56; Carbon known defect CE-433): Carbon converts a negative or
      // too large difference to uint32_t, which is undefined; a negative difference here is an empty range, and every
      // value is minRange.
      const range = Math.max(0, Math.trunc(this.maxRange[component] - this.minRange[component]));
      this._element.buffer[offset + component] = range
        ? this.minRange[component] + this._currentValues[component] % range
        : this.minRange[component];
    }
  }

  /**
   * The bound element's component count, or zero when unbound.
   *
   * @implemented
   * @returns {number} The bound element's dimension, or 0.
   * @carbon
   */
  GetDimension()
  {
    return this.valid ? this._element.dimension : 0;
  }

  /**
   * The bound element's custom name, or its semantic type name.
   *
   * @implemented
   * @returns {string} The custom name, or the semantic type's name.
   * @carbon
   */
  GetName()
  {
    return this.elementType === Tr2ParticleElementDeclaration.Type.CUSTOM
      ? this.customName
      : Object.keys(Tr2ParticleElementDeclaration.Type).find(name => Tr2ParticleElementDeclaration.Type[name] === this.elementType) ?? "";
  }

  static Type = Tr2ParticleElementDeclaration.Type;

}
