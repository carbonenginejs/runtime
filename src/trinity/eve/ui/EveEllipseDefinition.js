
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/UI/EveEllipseDefinition.h
import { type } from "#schema";
import { INotify } from "#exposure/interfaces/INotify";
//   trinity/trinity/Eve/UI/EveEllipseDefinition.cpp
import { vec3 } from "#math/vec3";



/**
 * One authored ellipse of an ellipse set - centre, plane normal, in-plane
 * rotation in degrees and the two semi-axis lengths.
 */
@be.define({
  name: "EveEllipseDefinition",
  // EveEllipseDefinition.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ INotify ],
  // EveEllipseDefinition_Blue.cpp:10-18, in Carbon's order.
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "center", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "semiMajor", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "semiMinor", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "planeNormal", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "rotationDegrees", be.READWRITE | be.NOTIFY | be.PERSIST ]
  ]
})
export class EveEllipseDefinition extends INotify
{
  /** @carbon */
  _dirtyFlag = null;

  /** m_center (Vector3) [READWRITE, NOTIFY, PERSIST] */
  @type.vec3
  center = vec3.create();

  /** m_planeNormal (Vector3) [READWRITE, NOTIFY, PERSIST] */
  @type.vec3
  planeNormal = vec3.fromValues(0, 1, 0);


  /** m_rotationDegrees (float) [READWRITE, NOTIFY, PERSIST] */
  @type.float32
  rotationDegrees = 0;


  /** m_semiMajor (float) [READWRITE, NOTIFY, PERSIST] */
  @type.float32
  semiMajor = 1;


  /** m_semiMinor (float) [READWRITE, NOTIFY, PERSIST] */
  @type.float32
  semiMinor = 1;

  /**
   * Invokes the bound dirty callback so the owning set regenerates its geometry
   * after any authored field changes.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string|null} [_value=null] The changed member's name; unused, since any change calls the callback.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(_value = null)
  {
    if (this._dirtyFlag) this._dirtyFlag();
    return true;
  }

  /**
   * Installs the callback invoked whenever this definition is modified; pass
   * null to unbind, and anything that is neither a function nor null throws.
   *
   * @carbon
   * @param {Function|null} dirtyFlag The callback, or null to unbind.
   */
  SetDirtyFlag(dirtyFlag)
  {
    if (dirtyFlag !== null && typeof dirtyFlag !== "function")
    {
      throw new TypeError("EveEllipseDefinition dirty flag must be a function or null");
    }
    this._dirtyFlag = dirtyFlag;
  }
}

// Exact native Blue exposure: only these identities participate in loading.
