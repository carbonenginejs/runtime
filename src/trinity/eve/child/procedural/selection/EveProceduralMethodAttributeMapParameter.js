
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/SelectionMethods/EveProceduralMethodAttributeMapParameter.h
import { IsMatch, INotify } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { EveChildRef } from "../../../../eve/child/EveChildRef.js";

/** EveProceduralMethodAttributeMapParameter (eve/child/procedural/selection) - generated from schema shapeHash 5880f54c.... */
@be.define({
  name: "EveProceduralMethodAttributeMapParameter",
  // EveProceduralMethodAttributeMapParameter.h:8-10: the C++ base list, in Carbon's order.
  inherit: [ INotify, IInitialize ],
  // EveProceduralMethodAttributeMapParameter_Blue.cpp:10-16, in Carbon's order.
  interfaces: [ INotify, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "child", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
export class EveProceduralMethodAttributeMapParameter extends INotify
{

  /** @carbon */
  _modified = false;

  /** m_child (EveChildRefPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("EveChildRef")
  @meta.ui({
    icon: "fa-suitcase-rolling"
  })
  child = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /**
   * Carbon EveProceduralMethodAttributeMapParameter::Initialize (cpp:15-22):
   * lazily create the child ref.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    if (!this.child)
    {
      this.child = new EveChildRef();
    }
    return true;
  }

  /**
   * Carbon EveProceduralMethodAttributeMapParameter::OnModified (cpp:24-35):
   * a child assignment blocks its auto-load until the map selects it. The
   * value argument follows the repo's OnModified duck.
   *
   * @param {*} [value] The changed member, matched against "child" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "child"))
    {
      if (this.child)
      {
        this.child.SetAutoLoadBlocker(true);
      }
    }

    return true;
  }

  /**
   * Carbon method SetModified (cpp:37-40).
   *
   * @param {boolean} isModified Whether the parameter is modified.
   * @implemented
   * @carbon
   */
  SetModified(isModified)
  {
    this._modified = !!isModified;
  }

  /**
   * Carbon method IsModified (cpp:42-45).
   *
   * @returns {boolean} Whether the parameter is modified.
   * @implemented
   * @carbon
   */
  IsModified()
  {
    return this._modified;
  }

  /**
   * Carbon method GetName (cpp:47-50).
   *
   * @returns {string} The parameter name.
   * @implemented
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Carbon method GetChild (cpp:52-55).
   *
   * @returns {EveChildRef|null} The child reference.
   * @implemented
   * @carbon
   */
  GetChild()
  {
    return this.child;
  }

  /**
   * Carbon EveProceduralMethodAttributeMapParameter::Load (cpp:57-63):
   * one-line bypass-blocker reload delegate.
   *
   * @implemented
   * @carbon
   */
  Load()
  {
    if (this.child !== null) this.child.Reload(true);
  }

}
