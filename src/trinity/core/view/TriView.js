import { exposure as be } from "#be";
import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/TriView.h
//   trinity/trinity/TriView.cpp
//   trinity/trinity/TriView_Blue.cpp
import { mat4 } from "#math/mat4";
import { type } from "#schema";


/** The camera view matrix, together with the look-at helper that builds it. */
@be.define({
  name: "TriView",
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
   * @carbon
   */

  GetTransform(out)
  {
    return mat4.copy(out, this.transform);
  }

  /**
   * Builds Carbon's right-handed look-at view transform.
   *
   * @implemented
   */
  SetLookAtPosition(eye, at, up)
  {
    mat4.lookAt(this.transform, eye, at, up);
  }

}
