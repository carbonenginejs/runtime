// Source: trinity/trinity/Eve/SpaceObject/Children/TransformModifiers/EveChildModifierBillboard2D.cpp
import { exposure as be } from "#be";
import { IEveChildTransformModifier } from "./IEveChildTransformModifier.js";
import { EveChildModifierTransformCommon } from "./EveChildModifierTransformCommon.js";


/**
 * Transform modifier that aligns a child to the screen plane, leaving it facing
 * the viewer whatever the camera does.
 */
@be.define({
  name: "EveChildModifierBillboard2D",
  // EveChildModifierBillboard2D.h:9-10: the C++ base list, in Carbon's order.
  inherit: [ IEveChildTransformModifier ],
  // EveChildModifierBillboard2D_Blue.cpp:10-12, in Carbon's order.
  interfaces: [ IEveChildTransformModifier ],
  members: []
})
export class EveChildModifierBillboard2D extends IEveChildTransformModifier
{
  /**
   * Screen-aligned billboard. Reproduces
   * EveChildModifierBillboard2D::ApplyTransform (Carbon), which forwards to the
   * shared Billboard2D helper.
   *
   * @implemented
   * @param {Float32Array} transform - source (read only)
   * @param {Number} [boneCount] - Carbon signature parity, unused
   * @param {Float32Array} [bones] - Carbon signature parity, unused
   * @param {Float32Array} out - caller-owned; receives the result
   * @returns {Float32Array} out
   * @carbon
   */

  ApplyTransform(transform, boneCount, bones, out)
  {
    return EveChildModifierTransformCommon.billboard2D(transform, out);
  }
}
