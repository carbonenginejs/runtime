// Source: trinity/trinity/Eve/SpaceObject/Children/TransformModifiers/EveChildModifierStretch.h
// Source: trinity/trinity/Eve/SpaceObject/Children/TransformModifiers/EveChildModifierStretch.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/TransformModifiers/EveChildModifierStretch_Blue.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { blue } from "#blue";
import { IEveChildTransformModifier } from "./IEveChildTransformModifier.js";

/**
 * Transform modifier that stretches a child along the vector from its own
 * position to a destination point, scaling it to the stretch length and centring
 * it on the midpoint.
 */
@be.define({
  name: "EveChildModifierStretch",
  // EveChildModifierStretch.h:9-10: the C++ base list, in Carbon's order.
  inherit: [ IEveChildTransformModifier ],
  // EveChildModifierStretch_Blue.cpp:10-14, in Carbon's order.
  interfaces: [ IEveChildTransformModifier ],
  members: [
    [ be.ATTR, "dest", be.READWRITE | be.PERSIST ]
  ]
})
export class EveChildModifierStretch extends IEveChildTransformModifier
{
  /** m_dest (ITriVectorFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriVectorFunction")
  dest = null;

  /**
   * m_destPosition - runtime fallback endpoint fed via SetDestPosition.
   *
   * @carbon
   */
  _destPosition = vec3.create();

  /**
   * Stretches the child from its position to the destination (Carbon
   * EveChildModifierStretch.cpp): keep the source rotation applied FIRST,
   * then a transform scaled to the stretch length, arc-rotated onto the
   * stretch direction, positioned at the midpoint - row-vector
   * `RotationMatrix(srcRot) * TransformationMatrix(scale, arcRot, mid)`. The
   * destination function is sampled at Blue's frame time, read here as Carbon
   * reads `BeOS->GetCurrentFrameTime()` (cpp:37-41).
   *
   * The returned Matrix is written into caller-owned `out`, as the
   * IEveChildTransformModifier interface takes it.
   *
   * @implemented
   * @param {Float32Array} transform - source (read only)
   * @param {number} [_boneCount] - Carbon signature parity, unused
   * @param {Float32Array} [_bones] - Carbon signature parity, unused
   * @param {Float32Array} out - caller-owned; receives the result
   * @returns {Float32Array} out
   * @carbon
   */
  ApplyTransform(transform, _boneCount = 0, _bones = null, out)
  {
    const { sourceRotation, sourceTranslation, sourceScale, end, diff, arcMat, arcQuat, scale, mid, srcRotMat } =
      EveChildModifierStretch._scratch;

    mat4.decomposeCarbon(transform, sourceRotation, sourceTranslation, sourceScale);
    vec3.copy(end, this._destPosition);
    const now = blue.os.GetCurrentFrameTime();
    if (this.dest) this.dest.GetValueAt__Ticks(now, end);

    vec3.set(diff, end[0] - transform[12], end[1] - transform[13], end[2] - transform[14]);
    const length = vec3.length(diff);
    mat4.arcFromForward(arcMat, diff);
    mat4.getRotation(arcQuat, arcMat);
    vec3.set(scale, sourceScale[0], sourceScale[1], length);
    vec3.set(mid, transform[12] + diff[0] / 2, transform[13] + diff[1] / 2, transform[14] + diff[2] / 2);

    mat4.fromRotationTranslationScale(out, arcQuat, mid, scale);
    mat4.fromQuat(srcRotMat, sourceRotation);
    // Carbon (row-vector): srcRotation * stretchTransform - source rotation first.
    return mat4.multiply(out, out, srcRotMat);
  }

  /**
   * Binds the vector function sampled at the frame time for the stretch
   * endpoint; a nullish value clears it and leaves the SetDestPosition fallback
   * in effect.
   *
   * @param {object|null} dest The vector function sampled for the endpoint; undefined stores null.
   * @implemented
   * @carbon
   */
  SetDest(dest)
  {
    this.dest = dest ?? null;
  }

  /**
   * Copies the fallback stretch endpoint used when no destination vector
   * function is bound, or before one yields a value.
   *
   * @param {vec3} destPosition The fallback endpoint, copied.
   * @implemented
   * @carbon
   */
  SetDestPosition(destPosition)
  {
    vec3.copy(this._destPosition, destPosition);
  }

  static _scratch = {
    sourceRotation: quat.create(),
    sourceTranslation: vec3.create(),
    sourceScale: vec3.create(),
    end: vec3.create(),
    diff: vec3.create(),
    arcMat: mat4.create(),
    arcQuat: quat.create(),
    scale: vec3.create(),
    mid: vec3.create(),
    srcRotMat: mat4.create()
  };

}
