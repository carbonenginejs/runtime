import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/SelectionMethods/EveProceduralMethodAttributeMap.h
import { exposure as be } from "#be";
import { IsMatch, BlueList } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveProceduralMethodAttributeMapParameter } from "./EveProceduralMethodAttributeMapParameter.js";
import { IEveProceduralSelectionMethod } from "./IEveProceduralSelectionMethod.js";
import { IEveVolume } from "../../../volume/IEveVolume.js";

/** EveProceduralMethodAttributeMap (eve/child/procedural/selection) - generated from schema shapeHash 691cb5f9.... */
@be.define({
  name: "EveProceduralMethodAttributeMap",
  // EveProceduralMethodAttributeMap.h:15-17: the C++ base list, in Carbon's order.
  inherit: [ IEveProceduralSelectionMethod, INotify ],
  // EveProceduralMethodAttributeMap_Blue.cpp:9-19, in Carbon's order.
  interfaces: [ IEveProceduralSelectionMethod, INotify ],
  members: [
    [ be.ATTR, "thresholdAttribute", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "seed_temp", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "selectedChild", be.READ ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.ATTR, "debugVolumes", be.READ | be.PERSIST ]
  ]
})
export class EveProceduralMethodAttributeMap extends IEveProceduralSelectionMethod
{

  /** @carbon */
  _selectedChildModified = false;

  /** m_parameters (PEveProceduralMethodAttributeMapParameterVector) [READ, PERSIST] */
  @type.list("EveProceduralMethodAttributeMapParameter")
  parameters = new BlueList();

  /** m_debugVolumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  debugVolumes = new BlueList();

  /** m_mappedAttribute (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  thresholdAttribute = "";

  /** m_selectedChildIndex (int) [READ] */
  @type.int32
  selectedChild = -1;

  /** m_seed (BlueSharedString) [READWRITE, NOTIFY] */
  @type.sharedString
  seed_temp = "";

  /**
   * Carbon EveProceduralMethodAttributeMap::OnModified (cpp:19-27): a seed
   * change reselects. The value argument follows the repo's OnModified duck
   * (field name or field value).
   *
   * @param {*} [value] The changed member, matched against "seed_temp" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "seed_temp"))
    {
      this.SelectParameter();
    }

    return true;
  }

  /**
   * Carbon EveProceduralMethodAttributeMap::SelectParameter (cpp:29-47): the
   * first parameter whose name equals the seed string wins; a changed index
   * flags the selected child as modified. Carbon leaves the index untouched
   * when no name matches.
   *
   * @implemented
   * @carbon
   */
  SelectParameter()
  {
    const currentChild = this.selectedChild;
    for (let index = 0; index < this.parameters.length; index++)
    {
      const param = this.parameters[index];
      if (param.GetName() === this.seed_temp)
      {
        this.selectedChild = index;
        break;
      }
    }

    if (currentChild !== this.selectedChild)
    {
      this._selectedChildModified = true;
    }
  }

  /**
   * Carbon EveProceduralMethodAttributeMap::IsSelectedChildModified
   * (cpp:49-52).
   *
   * @returns {boolean} Whether the selection changed since GetSelectedChild last ran.
   * @implemented
   * @carbon
   */
  IsSelectedChildModified()
  {
    return this._selectedChildModified;
  }

  /**
   * Carbon EveProceduralMethodAttributeMap::GetSelectedChild (cpp:54-74):
   * bounds-check the index, clear the modified flag, then hand out the
   * parameter's child ref after loading it - only when it carries a res
   * path.
   *
   * @returns {object|null} The selected parameter's EveChildRef once loaded, or null when the index is out of range or
   *   the child has no resource path.
   * @implemented
   * @carbon
   */
  GetSelectedChild()
  {
    if (this.selectedChild < 0 || this.selectedChild > this.parameters.length - 1)
    {
      return null;
    }

    this._selectedChildModified = false;
    const param = BeClasses.DynamicCast(this.parameters[this.selectedChild], EveProceduralMethodAttributeMapParameter);

    if (param)
    {
      const child = param.GetChild();
      if (child && child.GetResPath().length !== 0)
      {
        param.Load();
        return child;
      }
    }
    return null;
  }

  /**
   * Carbon EveProceduralMethodAttributeMap::UpdateAsyncronous (cpp:76-91):
   * reselect once any parameter reports itself modified, clearing the flags
   * on the way.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} _params EveChildUpdateParams; unused.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(_updateContext, _params)
  {
    let reselect = false;
    const parameters = this.parameters;
    for (let i = 0; i < parameters.length; i++)
    {
      const param = parameters[i];
      if (param.IsModified())
      {
        reselect = true;
        param.SetModified(false);
      }
    }
    if (reselect)
    {
      this.SelectParameter();
    }
  }

  /**
   * Carbon returns the owned volume vector by reference (cpp:93-96).
   *
   * @returns {Array} The debug volumes.
   * @implemented
   * @carbon
   */
  GetDebugVolumes()
  {
    return this.debugVolumes;
  }

}

// Exact native Blue exposure: only these identities participate in loading.
