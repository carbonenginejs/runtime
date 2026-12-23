import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/TriView.h
//   trinity/trinity/TriView.cpp
//   trinity/trinity/TriView_Blue.cpp
import { mat4 } from "#math/mat4";
import { type } from "#schema";


/** The camera view matrix, together with the look-at helper that builds it. */
@be.define({
  name: "TriView",
  // TriView.h:14-15: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // TriView_Blue.cpp:10-16, in Carbon's order.
  members: [
    [ be.ATTR, "transform", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "SetLookAtPosition", be.WRAP ]
  ]
})
export class TriView extends IRoot
{

  /** m_transform (Matrix) [READWRITE, PERSIST] */
  @type.mat4
  transform = mat4.create();

  /**
   * Copies a view matrix in; the caller's buffer is not retained.
   *
   * @param {mat4} value The view matrix.
   * @implemented
   * @carbon
   */
  SetTransform(value)
  {
    mat4.copy(this.transform, value);
  }

  /**
   * Copies the view matrix into out and returns
   * it, since JS cannot safely hand out Carbon's const matrix reference.
   *
   * @adapted Copies the transform into the caller's output matrix instead of returning
   *   Carbon's const Matrix reference.
   * @param {mat4} out Receives the view matrix.
   * @returns {mat4} `out`.
   * @carbon
   */
  GetTransform(out)
  {
    return mat4.copy(out, this.transform);
  }

  /**
   * Builds Carbon's right-handed look-at view transform.
   *
   * @param {vec3} eye The eye position.
   * @param {vec3} at The point looked at.
   * @param {vec3} up The up direction.
   * @implemented
   */
  SetLookAtPosition(eye, at, up)
  {
    mat4.lookAt(this.transform, eye, at, up);
  }

}
