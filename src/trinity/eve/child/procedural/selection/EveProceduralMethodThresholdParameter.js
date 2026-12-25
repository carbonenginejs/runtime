
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/SelectionMethods/EveProceduralMethodThresholdParameter.h
import { IsMatch, INotify } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { EveChildRef } from "../../../../eve/child/EveChildRef.js";

/** EveProceduralMethodThresholdParameter (eve/child/procedural/selection) - generated from schema shapeHash e31926d9.... */
@be.define({
  name: "EveProceduralMethodThresholdParameter",
  // EveProceduralMethodThresholdParameter.h:8-10: the C++ base list, in Carbon's order.
  inherit: [ INotify, IInitialize ],
  // EveProceduralMethodThresholdParameter_Blue.cpp:10-17, in Carbon's order.
  interfaces: [ INotify, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "threshold", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "child", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
export class EveProceduralMethodThresholdParameter extends INotify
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

  /** m_threshold (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  threshold = 1;

  /**
   * Carbon EveProceduralMethodThresholdParameter::Initialize (cpp:16-23):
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
   * Carbon EveProceduralMethodThresholdParameter::OnModified (cpp:25-42): a
   * threshold change clamps to >= 0 and flags the parameter modified; a child
   * assignment blocks its auto-load. The value argument follows the repo's
   * OnModified duck.
   *
   * @param {*} [value] The changed member, matched against "threshold" and "child" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "threshold"))
    {
      this.threshold = Math.max(this.threshold, 0);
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
   * Carbon method SetModified (cpp:44-47).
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
   * Carbon method IsModified (cpp:49-52).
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
   * Carbon method GetThreshold (cpp:54-57).
   *
   * @returns {number} The threshold.
   * @implemented
   * @carbon
   */
  GetThreshold()
  {
    return this.threshold;
  }

  /**
   * Carbon method GetChild (cpp:59-62).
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
   * Carbon EveProceduralMethodThresholdParameter::Load (cpp:64-70): one-line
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
