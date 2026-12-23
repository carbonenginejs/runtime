// Source: trinity/trinity/GrannyBoneOffset.h
// Source: trinity/trinity/GrannyBoneOffset.cpp
// Source: trinity/trinity/GrannyBoneOffset_Blue.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { IInitialize } from "#exposure/interfaces/IInitialize";


/**
 * Per-bone rotation and translation offsets layered on top of an animated rig,
 * keyed by bone name until bound into the rig's joint order.
 */
@be.define({
  name: "GrannyBoneOffset",
  // GrannyBoneOffset.h:15-16: the C++ base list, in Carbon's order.
  inherit: [ IInitialize ],
  // GrannyBoneOffset_Blue.cpp:12-35, in Carbon's order.
  interfaces: [ IInitialize ],
  members: [
    [ be.METHOD, "SetOffset", be.WRAP ],
    [ be.METHOD, "SetRotation", be.WRAP ],
    [ be.METHOD, "ClearTransforms", be.WRAP ]
  ]
})
export class GrannyBoneOffset extends IInitialize
{
  /**
   * Runtime name-to-offset storage; not exposed or persisted.
   *
   * @carbon
   */
  _transforms = new Map();
  /**
   * Runtime rig-order references into the offset map; not exposed.
   *
   * @carbon
   */
  _riggedTransforms = [];

  /**
   * Nothing to prepare; always succeeds.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    return true;
  }

  /**
   * Whether any bone offset has been set.
   *
   * @returns {boolean} True when at least one offset is stored.
   * @implemented
   * @carbon
   */
  HaveTransforms()
  {
    return this._transforms.size !== 0;
  }

  /**
   * True when offsets exist but the cached rig binding does not cover the given
   * bone count, so BindToRig must run again.
   *
   * @param {number} numBones The rig's bone count.
   * @returns {boolean} True when offsets exist and the cached binding has a different length.
   * @implemented
   * @carbon
   */
  NeedRebind(numBones)
  {
    return this.HaveTransforms() && this._riggedTransforms.length !== numBones;
  }

  /**
   * Drops the joint-order cache, forcing the next BindToRig to rebuild it; the
   * named offsets are kept.
   *
   * @implemented
   * @carbon
   */
  ClearRigBindings()
  {
    this._riggedTransforms.length = 0;
  }

  /**
   * Drops every named bone offset along with the rig binding.
   *
   * @implemented
   */
  ClearTransforms()
  {
    this._transforms.clear();
    this.ClearRigBindings();
  }

  /**
   * Replaces a bone's offset with one built from the quaternion components,
   * discarding any translation previously set for that bone, and invalidates the
   * rig binding. JavaScript string coercion and falsy-name rejection preserve
   * the existing name adapter; gl-matrix stores the native quaternion layout.
   *
   * @param {string} bone The bone name; a falsy name does nothing.
   * @param {number} r The quaternion's first component, stored at index 0.
   * @param {number} i The quaternion's second component, stored at index 1.
   * @param {number} j The quaternion's third component, stored at index 2.
   * @param {number} k The quaternion's fourth component, stored at index 3.
   * @adapted
   */
  SetRotation(bone, r, i, j, k)
  {
    if (!bone) return;
    const transform = mat4.fromQuat(mat4.create(), quat.fromValues(r, i, j, k));
    this._transforms.set(String(bone), transform);
    this.ClearRigBindings();
  }

  /**
   * Sets a bone's offset translation in place, keeping any rotation already
   * stored for it, and invalidates the rig binding. The existing JavaScript
   * adapter coerces truthy names to strings and rejects falsy names.
   *
   * @param {string} bone The bone name; a falsy name does nothing.
   * @param {number} x Offset translation x.
   * @param {number} y Offset translation y.
   * @param {number} z Offset translation z.
   * @adapted
   */
  SetOffset(bone, x, y, z)
  {
    if (!bone) return;
    const key = String(bone);
    const transform = this._transforms.get(key) ?? mat4.create();
    transform[12] = x;
    transform[13] = y;
    transform[14] = z;
    this._transforms.set(key, transform);
    this.ClearRigBindings();
  }

  /**
   * Carbon GrannyBoneOffset::BindToRig (GrannyBoneOffset.cpp:107-123): caches the named offsets in the rig's bone
   * order so Apply can index them by joint. The slot list is resized to the bone count, new slots null, and only the
   * joints that have an offset are written.
   *
   * Bug (GrannyBoneOffset.cpp:114-121; Carbon known defect CE-438): the resize keeps the slots below the old size, so
   * after a rebind a joint with no offset keeps the previous rig's offset at its index.
   *
   * @param {Array<string>} bones The rig's bone names in joint order.
   * @param {number} numBones How many bones to bind; zero does nothing.
   * @implemented
   * @carbon
   */
  BindToRig(bones, numBones)
  {
    if (!bones || !numBones) return;

    const riggedTransforms = this._riggedTransforms;
    if (riggedTransforms.length > numBones) riggedTransforms.length = numBones;
    while (riggedTransforms.length < numBones) riggedTransforms.push(null);
    for (let i = 0; i !== numBones; ++i)
    {
      const transform = this._transforms.get(String(bones[i]));
      if (transform !== undefined) riggedTransforms[i] = transform;
    }
  }

  /**
   * Composes the joint's offset into its bone transform and multiplies by the
   * parent, writing the result into out; returns false when that joint has no
   * offset. Carbon's row-vector `(offset * bone) * parent` becomes `parent *
   * (bone * offset)` here, and the translation is added component-wise rather
   * than transformed.
   *
   * @param {mat4} out Receives the composed transform.
   * @param {number} joint The joint index in the bound rig.
   * @param {mat4} boneMatrix The joint's bone transform.
   * @param {mat4} parentMatrix The parent transform.
   * @returns {boolean} False when the joint has no offset, leaving `out` unchanged.
   * @implemented
   * @carbon
   */
  Apply(out, joint, boneMatrix, parentMatrix)
  {
    const offset = this._riggedTransforms[joint];
    if (!offset) return false;

    // Carbon stores row-major matrices. Runtime matrices are column-major, so
    // Carbon's `(offset * bone) * parent` becomes `parent * (bone * offset)`.
    const local = mat4.multiply(mat4.create(), boneMatrix, offset);
    local[12] = boneMatrix[12] + offset[12];
    local[13] = boneMatrix[13] + offset[13];
    local[14] = boneMatrix[14] + offset[14];
    local[15] = 1;
    mat4.multiply(out, parentMatrix, local);
    return true;
  }

  /**
   * Carbon GrannyBoneOffset::ApplyToLocal (GrannyBoneOffset.cpp:185-201): decomposes the joint's offset with Carbon's
   * Decompose, composes its rotation first and adds its translation, in place; false when that joint has no offset.
   *
   * @param {number} joint The joint index in the bound rig.
   * @param {quat} rotation The local rotation, changed in place.
   * @param {vec3} position The local position, changed in place.
   * @returns {boolean} False when the joint has no offset.
   * @implemented
   * @carbon
   */
  ApplyToLocal(joint, rotation, position)
  {
    const offset = this._riggedTransforms[joint];
    if (!offset) return false;

    const offsetScale = GrannyBoneOffset._offsetScale;
    const offsetRotation = GrannyBoneOffset._offsetRotation;
    const offsetPosition = GrannyBoneOffset._offsetPosition;
    mat4.decomposeCarbon(offset, offsetRotation, offsetPosition, offsetScale);

    // Carbon (row-vector): rotation = offsetRotation * rotation.
    quat.multiply(rotation, rotation, offsetRotation);
    vec3.add(position, position, offsetPosition);
    return true;
  }

  /** Scratch for ApplyToLocal's decomposed offset scale. */
  static _offsetScale = vec3.create();

  /** Scratch for ApplyToLocal's decomposed offset rotation. */
  static _offsetRotation = quat.create();

  /** Scratch for ApplyToLocal's decomposed offset position. */
  static _offsetPosition = vec3.create();
}

