
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/SelectionMethods/EveProceduralMethodRandomParameter.h
import { IsMatch, INotify } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { EveChildRef } from "../../../../eve/child/EveChildRef.js";

/** EveProceduralMethodRandomParameter (eve/child/procedural/selection) - generated from schema shapeHash 8b32e583.... */
@be.define({
  name: "EveProceduralMethodRandomParameter",
  // EveProceduralMethodRandomParameter.h:8-10: the C++ base list, in Carbon's order.
  inherit: [ INotify, IInitialize ],
  // EveProceduralMethodRandomParameter_Blue.cpp:10-17, in Carbon's order.
  interfaces: [ INotify, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "weighting", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "child", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
export class EveProceduralMethodRandomParameter extends INotify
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

  /** m_weighting (int) [READWRITE, PERSIST, NOTIFY] */


  @type.int32
  weighting = 1;

  /**
   * Carbon EveProceduralMethodRandomParameter::Initialize (cpp:26-33):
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
   * Carbon EveProceduralMethodRandomParameter::OnModified (cpp:35-52): a
   * weighting change clamps to >= 1 and flags the parameter modified; a child
   * assignment blocks its auto-load. The value argument follows the repo's
   * OnModified duck.
   *
   * @param {*} [value] The changed member, matched against "weighting" and "child" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "weighting"))
    {
      this.weighting = Math.max(this.weighting, 1);
      this._modified = true;
    }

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
   * Carbon method GetName (cpp:16-19).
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
   * Carbon method SetName (cpp:21-24).
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   * @carbon
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Carbon method SetModified (cpp:54-57).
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
   * Carbon method IsModified (cpp:59-62).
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
   * Carbon method GetWeighting (cpp:64-67).
   *
   * @returns {number} The selection weighting.
   * @implemented
   * @carbon
   */
  GetWeighting()
  {
    return this.weighting;
  }

  /**
   * Carbon method GetChild (cpp:69-72).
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
   * Carbon EveProceduralMethodRandomParameter::Load (cpp:74-80): one-line
   * bypass-blocker reload delegate.
   *
   * @implemented
   * @carbon
   */
  Load()
  {
    if (this.child !== null) this.child.Reload(true);
  }

}
