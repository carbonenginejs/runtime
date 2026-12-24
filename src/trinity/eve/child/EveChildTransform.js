// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.cpp
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";


/**
 * Shared base for space-object children: holds the SRT values, local and world
 * transforms, and the rules by which a child's world transform is derived from
 * its parent's each frame.
 *
 * Carbon EveChildTransform (EveChildTransform.h:9-37) is a plain class with no base and no exposure block; each
 * child maps its members in its own `_Blue.cpp`. The name-only record is what the children's `inherit` reaches, so
 * their undecorated transform fields take their type facts from the decorated fields here.
 *
 * @carbon
 */
@meta.define({ name: "EveChildTransform" })
export class EveChildTransform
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
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a const query. A static or
   * non-SRT child answers its stored localTransform; otherwise the SRT values compose without writing localTransform.
   * Contrast RebuildLocalTransform, which writes it and does not consult staticTransform.
   *
   * @implemented
   * @param {Float32Array} out Receives the local transform, which Carbon returns by value.
   * @returns {Float32Array} out.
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
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): recomposes localTransform from the
   * SRT values when useSRT is set.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  RebuildLocalTransform()
  {
    if (this.useSRT)
    {
      EveChildTransform._compose(this.localTransform, this.scaling, this.rotation, this.translation);
    }
  }

  /**
   * Carbon EveChildTransform::Setup (EveChildTransform.cpp:27-45): when useSRT is set, takes each supplied SRT value
   * (a null one keeps its current value) and recomposes localTransform. Not virtual in Carbon (h:14), so a class that
   * holds EveChildTransform as a second base reaches it qualified.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`; Carbon's body does not read it.
   * @returns {void}
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    if (this.useSRT)
    {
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
      EveChildTransform._compose(this.localTransform, this.scaling, this.rotation, this.translation);
    }
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, so
   * from then on UpdateTransform strips the parent's rotation, then runs EveChildTransform::Setup, which is not
   * virtual (h:14), so a subclass's Setup never runs here.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    this.useStaticRotation = true;
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): latches staticTransform, so
   * from then on UpdateTransform reuses localTransform as it is, then runs EveChildTransform::Setup, which is not
   * virtual (h:14), so a subclass's Setup never runs here.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    this.staticTransform = true;
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  // Carbon: m_worldTransform = m_localTransform * parentTransform in
  // row-vector convention (local first, then parent), which is
  // mat4.multiply(world, parent, local) in gl-matrix - matching
  // EveTransform.UpdateViewDependentData.

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): derives worldTransform from the parent's
   * for this frame. A staticTransform or non-SRT child uses localTransform as it is; otherwise localTransform is
   * recomposed first, and when useStaticScale or useStaticRotation is set the parent is decomposed (mirror aware) and
   * rebuilt with unit scale or no rotation before the two are combined.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform, read only.
   * @returns {void}
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    if (this.staticTransform || !this.useSRT)
    {
      mat4.multiply(this.worldTransform, parentTransform, this.localTransform);
      return;
    }

    EveChildTransform._compose(this.localTransform, this.scaling, this.rotation, this.translation);
    if (!this.useStaticRotation && !this.useStaticScale)
    {
      mat4.multiply(this.worldTransform, parentTransform, this.localTransform);
      return;
    }

    // The parent's scale (vec3_0), rotation (quat_0) and translation (vec3_1); mat4_0 is the modified parent transform.
    const scratch = EveChildTransform.scratch, vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, quat_0 = scratch.quat_0, mat4_0 = scratch.mat4_0;
    mat4.decomposeMirrorAware(parentTransform, quat_0, vec3_1, vec3_0);

    if (this.useStaticScale)
    {
      vec3.set(vec3_0, 1, 1, 1);
    }

    if (this.useStaticRotation)
    {
      // Carbon (row-vector): ScalingMatrix( scale ) * TranslationMatrix( translation ) - scale first.
      mat4.fromScaling(mat4_0, vec3_0);
      mat4.setTranslation(mat4_0, vec3_1);
    }
    else
    {
      // Carbon (row-vector): RotationMatrix( rotation ) * TranslationMatrix( translation ) - rotation first.
      mat4.fromRotationTranslation(mat4_0, quat_0, vec3_1);
    }
    mat4.multiply(this.worldTransform, mat4_0, this.localTransform);
  }

  /**
   * Builds a transform matrix from a scale, rotation and translation triple.
   *
   * @param {mat4} out Receives the transform.
   * @param {vec3} scale The scale.
   * @param {quat} rotation The rotation.
   * @param {vec3} translation The translation.
   * @returns {mat4} The out matrix.
   */
  static _compose(out, scale, rotation, translation)
  {
    return mat4.fromRotationTranslationScale(out, rotation, translation, scale);
  }

  /** UpdateTransform's decomposed parent and its rebuilt matrix; child updates run one at a time. */
  static scratch = {
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    quat_0: quat.create(),
    mat4_0: mat4.create()
  };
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
 * @param {number} boneCount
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

  for (let i = 0; i < modifiers.length; i++)
  {
    const modifier = modifiers[i];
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
