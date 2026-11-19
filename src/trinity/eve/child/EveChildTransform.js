// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.cpp
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";


// Carbon's registered space-object children multiple-inherit EveEntity
// alongside EveChildTransform (e.g. EveChildMesh.h:56-64, EveChildContainer.h
// :33-41). JavaScript single inheritance cannot express that, so the port
// HOISTS the EveEntity registration lifecycle
// (Register/UnRegister/GetComponentRegistry/component state) to the child
// root at IEveSpaceObjectChild, and every child reaches it from there.
//
// THIS IS A DELIBERATE OVER-APPROXIMATION, and the consequence is worth
// stating plainly: Carbon fans out through BlueCastPtr<EveEntity>, which
// FAILS for a child whose class is not an EveEntity, so that child is never
// registered. Here the cast cannot fail, so such a child registers anyway -
// with no components, base RegisterComponents being a no-op. Same observable
// result today; not the same rule.
//
// A NOTE THAT USED TO LIVE HERE SAID THE `child?.Register?.()` HEDGES WERE
// STANDING IN FOR THAT CAST. They were not, and the claim outlived its own
// premise: once EveEntity sits at the child root, every element of every
// child list has Register, and the hedge could not fire. The method guards
// were dropped on 2026-09-05. The one that survives is in BehaviorGroup,
// which resolves its target by STRING NAME rather than by type.

/**
 * Shared base for space-object children: holds the SRT values, local and world
 * transforms, and the rules by which a child's world transform is derived from
 * its parent's each frame.
 *
 * @carbon
 */
@meta.define({
  name: "EveChildTransform",
  members: [
    [ meta.ATTR, "worldTransform", meta.READ ],
    [ meta.ATTR, "staticTransform", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "useSRT", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "useStaticRotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "useStaticScale", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: EveSpaceObjectChild
})
export class EveChildTransform extends EveSpaceObjectChild
{
  /** @carbon */
  @type.vec3
  translation = vec3.create();

  /** @carbon */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** @carbon */
  @type.quat
  rotation = quat.create();

  /** @carbon */
  @type.mat4
  localTransform = mat4.create();

  /** @carbon */
  @type.mat4
  worldTransform = mat4.create();

  /** @carbon */
  @type.boolean
  staticTransform = false;

  /** @carbon */
  @type.boolean
  useSRT = true;

  /** @carbon */
  @type.boolean
  useStaticRotation = false;

  /** @carbon */
  @type.boolean
  useStaticScale = false;

  /**
   * Recomposes the local transform from the current scaling, rotation and
   * translation; a child with useSRT off keeps its authored localTransform
   * untouched.
   */
  /**
   * Carbon ComputeLocalTransform (cpp:101-104): a CONST query - a static or
   * non-SRT child answers its stored local transform; otherwise the SRT
   * triple composes WITHOUT writing localTransform. Contrast
   * RebuildLocalTransform below, which mutates and does not consult
   * staticTransform. Carbon returns Matrix by value; the org out-last
   * convention receives it.
   *
   * @implemented
   * @carbon
   */
  ComputeLocalTransform(out)
  {
    if (this.staticTransform || !this.useSRT)
    {
      return mat4.copy(out, this.localTransform);
    }
    return EveChildTransform._compose(out, this.scaling, this.rotation, this.translation);
  }

  /**
   * Rebuilds the local matrix from scale, rotation, and translation when useSRT
   * is enabled, then returns it.
   *
   * @implemented
   * @carbon
   */
  RebuildLocalTransform()
  {
    if (this.useSRT)
    {
      EveChildTransform._compose(this.localTransform, this.scaling, this.rotation, this.translation);
    }
    return this.localTransform;
  }

  /**
   * Applies the supplied SRT components (each optional - omitted ones keep their current value) and rebuilds the local transform; a child with useSRT off returns its authored localTransform unchanged.
   *
   * @adapted
   * @param {Number} [_lowestLodVisible] - accepted for Carbon signature parity, unused here
   * @returns {Float32Array} the child's live local transform
   * @carbon
   */
  Setup(scale = null, rotation = null, translation = null, _lowestLodVisible = null)
  {
    if (!this.useSRT)
    {
      return this.localTransform;
    }
    if (scale)
    {
      vec3.copy(this.scaling, scale);
    }
    if (rotation)
    {
      quat.copy(this.rotation, rotation);
    }
    if (translation)
    {
      vec3.copy(this.translation, translation);
    }
    return this.RebuildLocalTransform();
  }

  /**
   * Setup that also latches useStaticRotation, so from then on UpdateTransform
   * strips the parent's rotation and the child keeps a fixed world orientation.
   *
   * @adapted
   * @carbon
   */
  SetupWithStaticRotation(scale = null, rotation = null, translation = null, lowestLodVisible = null)
  {
    this.useStaticRotation = true;
    return this.Setup(scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Setup that also latches staticTransform, so from then on UpdateTransform
   * reuses the local transform as-is instead of recomposing it from the SRT
   * values every frame.
   *
   * @adapted
   * @carbon
   */
  SetupWithStaticTransform(scale = null, rotation = null, translation = null, lowestLodVisible = null)
  {
    this.staticTransform = true;
    return this.Setup(scale, rotation, translation, lowestLodVisible);
  }

  // Carbon: m_worldTransform = m_localTransform * parentTransform in
  // row-vector convention (local first, then parent), which is
  // mat4.multiply(world, parent, local) in gl-matrix - matching
  // EveTransform.UpdateViewDependentData.

  /**
   * Recomputes the child's world transform from its parent for this frame - the single place a child's placement is driven. A staticTransform or non-SRT child reuses its local transform as-is; otherwise it is recomposed first, and when useStaticScale or useStaticRotation is set the parent is decomposed and rebuilt with unit scale and/or identity rotation before the two are combined.
   *
   * @adapted
   * @param {Float32Array} parentTransform - borrowed, read only
   * @returns {Float32Array} the child's live world transform
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    if (this.staticTransform || !this.useSRT)
    {
      return mat4.multiply(this.worldTransform, parentTransform, this.localTransform);
    }
    this.RebuildLocalTransform();
    if (!this.useStaticRotation && !this.useStaticScale)
    {
      return mat4.multiply(this.worldTransform, parentTransform, this.localTransform);
    }
    const scale = mat4.getScaling(vec3.create(), parentTransform);
    const rotation = EveChildTransform._getRotation(quat.create(), parentTransform, scale);
    const translation = mat4.getTranslation(vec3.create(), parentTransform);
    if (this.useStaticScale)
    {
      vec3.set(scale, 1, 1, 1);
    }
    if (this.useStaticRotation)
    {
      quat.identity(rotation);
    }
    const modifiedParentTransform = EveChildTransform._compose(mat4.create(), scale, rotation, translation);
    return mat4.multiply(this.worldTransform, modifiedParentTransform, this.localTransform);
  }

  /** Builds a transform matrix from a scale, rotation and translation triple. */
  static _compose(out, scale, rotation, translation)
  {
    return mat4.fromRotationTranslationScale(out, rotation, translation, scale);
  }

  /**
   * Extracts the normalized rotation quaternion from a transform by dividing
   * each basis column by the matching component of the supplied scale first, so
   * non-uniform scaling does not skew the result.
   */
  static _getRotation(out, transform, scale)
  {
    const normalized = mat4.create();
    for (let column = 0; column < 3; column++)
    {
      const divisor = scale[column];
      for (let row = 0; row < 3; row++)
      {
        normalized[column * 4 + row] = divisor ? transform[column * 4 + row] / divisor : 0;
      }
    }
    mat4.getRotation(out, normalized);
    return quat.normalize(out, out);
  }
}

// Module ping-pong scratch for the modifier fold (assume-dirty, never pooled;
// child updates run sequentially so it is non-reentrant).
const modifierFoldScratch = mat4.create();

/**
 * Folds a child's transform modifiers over its worldTransform in order, each
 * modifier's output feeding the next. Carbon inlines this loop inside each
 * EveChildMesh/Container/ParticleSystem UpdateAsyncronous
 * (`m_worldTransform = (*it)->ApplyTransform(m_worldTransform, boneCount, bones)`);
 * this is a JS-only helper (zero-alloc ping-pong between worldTransform and a
 * module scratch buffer so no modifier reads and writes the same matrix), kept a
 * free function rather than a method so it stays off the Carbon method surface.
 * @param {EveChildTransform} child - owns transformModifiers + worldTransform
 * @param {Number} boneCount
 * @param {Float32Array|null} bones
 * @returns {Float32Array} child.worldTransform
 */
export function applyTransformModifiers(child, boneCount, bones)
{
  const modifiers = child.transformModifiers;

  if (!modifiers || modifiers.length === 0)
  {
    return child.worldTransform;
  }

  let source = child.worldTransform;
  let target = modifierFoldScratch;

  for (const modifier of modifiers)
  {
    modifier.ApplyTransform(source, boneCount, bones, target);
    const swap = source;
    source = target;
    target = swap;
  }

  if (source !== child.worldTransform)
  {
    mat4.copy(child.worldTransform, source);
  }
  return child.worldTransform;
}
