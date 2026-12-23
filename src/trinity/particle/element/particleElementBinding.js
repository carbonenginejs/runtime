// Source: trinity/trinity/ITr2AttributeGenerator.h

/**
 * Claims a particle-system element of the given type for one consumer, so two consumers cannot write the same element.
 * @param {object} particleSystem Carbon particle system
 * @param {number|string} type A Tr2ParticleElementDeclaration.Type index, or an element name.
 * @param {Set} boundElements shared set of already-claimed element keys; the claimed key is added to it
 * @returns {object|null} the element, or null when the system has no such element or it is already claimed
 */
export function bindParticleElement(particleSystem, type, boundElements)
{
  const element = particleSystem.GetElement(type);
  if (!element || boundElements.has(element.key))
  {
    return null;
  }
  boundElements.add(element.key);
  return element;
}

/**
 * The first element of the particle system's CPU declaration not yet claimed in the shared bound-elements set, or null:
 * something would read it uninitialised.
 *
 * @param {object} particleSystem The particle system whose CPU declaration is walked.
 * @param {Set} boundElements The element keys already claimed.
 * @returns {object|null} The first unclaimed element, or null.
 */
export function findUnboundParticleElement(particleSystem, boundElements)
{
  for (const [ key, element ] of particleSystem.GetElementDeclaration())
  {
    if (!boundElements.has(key)) return element;
  }
  return null;
}
