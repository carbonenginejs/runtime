import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/ITr2AttributeGenerator.h


/** Required particle-attribute generation contract. */
@be.interface({
  name: "ITr2AttributeGenerator",
  inherit: [ IRoot ]
})
export class ITr2AttributeGenerator extends IRoot
{

  /**
   * Binds this generator to a particle-system declaration.
   *
   * @abstract
   * @param {Tr2ParticleSystem} _particleSystem The particle system whose elements are claimed.
   * @param {Set<string>} _boundElements The element keys already claimed by other consumers.
   * @carbon
   */
  @be.abstract
  Bind(_particleSystem, _boundElements)
  {
  }

  /**
   * Writes this generator's attribute values for one particle.
   *
   * @abstract
   * @param {?vec3} _position The spawn position, or null.
   * @param {?vec3} _velocity The spawn velocity, or null.
   * @param {number} _index The particle index.
   * @carbon
   */
  @be.abstract
  Generate(_position, _velocity, _index)
  {
  }

}
