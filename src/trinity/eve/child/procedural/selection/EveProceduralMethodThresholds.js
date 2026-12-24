import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/SelectionMethods/EveProceduralMethodThresholds.h
import { exposure as be } from "#be";
import { BlueList, IsMatch, INotify, IListNotify } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { IEveProceduralSelectionMethod } from "./IEveProceduralSelectionMethod.js";
import { EveProceduralMethodThresholdParameter } from "./EveProceduralMethodThresholdParameter.js";
import { IEveVolume } from "../../../volume/IEveVolume.js";

// Carbon BELIST_LOADING (blueexposure IList.h:50): list events raised while a
// persisted list hydrates carry this flag and must not trigger a re-sort.
const BELIST_LOADING = 0x10;

/** EveProceduralMethodThresholds (eve/child/procedural/selection) - generated from schema shapeHash 794abb42.... */
@be.define({
  name: "EveProceduralMethodThresholds",
  // EveProceduralMethodThresholds.h:15-19: the C++ base list, in Carbon's order.
  inherit: [ IEveProceduralSelectionMethod, INotify, IListNotify, IInitialize ],
  // EveProceduralMethodThresholds_Blue.cpp:9-23, in Carbon's order.
  interfaces: [ IEveProceduralSelectionMethod, INotify, IListNotify, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "thresholdAttribute", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "seed_temp", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "selectedChild", be.READ ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.ATTR, "debugVolumes", be.READ | be.PERSIST ]
  ]
})
export class EveProceduralMethodThresholds extends IEveProceduralSelectionMethod
{

  /** @carbon */
  _selectedChildModified = false;

  /** m_parameters (PEveProceduralMethodThresholdParameterVector) [READ, PERSIST] */
  @type.list("EveProceduralMethodThresholdParameter")
  parameters = new BlueList();

  /** m_debugVolumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  debugVolumes = new BlueList();

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_thresholdAttribute (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  thresholdAttribute = "";

  /** m_selectedChildIndex (int) [READ] */
  @type.int32
  selectedChild = -1;

  /** m_seed (float) [READWRITE, NOTIFY] */
  @type.float32
  seed_temp = -1;

  /**
   * Carbon EveProceduralMethodThresholds constructor (cpp:13).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.parameters.SetNotify(this);
  }

  /**
   * Carbon EveProceduralMethodThresholds::Initialize (cpp:20-24).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    this.SortParameters();
    return true;
  }

  /**
   * Carbon EveProceduralMethodThresholds::OnModified (cpp:26-34): a seed
   * change reselects.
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
   * Carbon EveProceduralMethodThresholds::OnListModified (cpp:36-42): a
   * non-loading change to the parameter list re-sorts.
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} _key List key of the change; unused.
   * @param {number} _key2 Second list key of the change; unused.
   * @param {*} _value The inserted or removed item; unused.
   * @param {BlueList} list The list that changed; only parameters is handled.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key, _key2, _value, list)
  {
    if (list === this.parameters && (event & BELIST_LOADING) === 0)
    {
      this.SortParameters();
    }
  }

  /**
   * Carbon EveProceduralMethodThresholds::SelectParameter (cpp:44-63): the
   * first threshold at or above the seed wins (the list is sorted ascending);
   * a changed index flags the selected child as modified. Carbon leaves the
   * index untouched when the seed exceeds every threshold.
   *
   * @implemented
   * @carbon
   */
  SelectParameter()
  {
    const currentChild = this.selectedChild;

    for (let index = 0; index < this.parameters.length; index++)
    {
      if (this.seed_temp <= this.parameters[index].GetThreshold())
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
   * Carbon EveProceduralMethodThresholds::SortParameters (cpp:74-82):
   * ascending threshold sort (JS Array.sort is stable, matching std::sort's
   * observable order for distinct thresholds).
   *
   * @implemented
   * @carbon
   */
  SortParameters()
  {
    if (this.parameters.length < 2)
    {
      return;
    }

    // Carbon's std::sort sends no list event, and an event would land back here.
    Array.prototype.sort.call(this.parameters, EveProceduralMethodThresholds._SelectiveParameterCompare);
  }

  /**
   * Carbon EveProceduralMethodThresholds::IsSelectedChildModified
   * (cpp:84-87).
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
   * Carbon EveProceduralMethodThresholds::GetSelectedChild (cpp:89-109):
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
    const param = BeClasses.DynamicCast(this.parameters[this.selectedChild], EveProceduralMethodThresholdParameter);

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
   * Carbon EveProceduralMethodThresholds::UpdateAsyncronous (cpp:111-127):
   * re-sort and reselect once any parameter reports itself modified, clearing
   * the flags on the way.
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
      this.SortParameters();
      this.SelectParameter();
    }
  }

  /**
   * Carbon returns the owned volume vector by reference (cpp:129-132).
   *
   * @returns {Array} The debug volumes.
   * @implemented
   * @carbon
   */
  GetDebugVolumes()
  {
    return this.debugVolumes;
  }

  /**
   * Carbon EveProceduralMethodThresholds::SetProceduralMethodVariable
   * (cpp:134-144): only the named threshold attribute is accepted; a changed
   * value reselects.
   *
   * @param {string} name The variable name; only thresholdAttribute is accepted.
   * @param {number} value The value compared against the thresholds; a change reselects.
   * @implemented
   * @carbon
   */
  SetProceduralMethodVariable(name, value)
  {
    if (String(name ?? "") === this.thresholdAttribute)
    {
      const next = Number(value);
      if (this.seed_temp !== next)
      {
        this.seed_temp = next;
        this.SelectParameter();
      }
    }
  }

  /**
   * Carbon SelectiveParameterCompare (cpp:66-72): ascending threshold order.
   *
   * Adapted: Carbon's functor is a strict less-than for std::sort; Array.sort takes the difference.
   *
   * @param {EveProceduralMethodThresholdParameter} param1 The first parameter.
   * @param {EveProceduralMethodThresholdParameter} param2 The second parameter.
   * @returns {number} Negative when param1 has the lower threshold.
   */
  static _SelectiveParameterCompare(param1, param2)
  {
    return param1.GetThreshold() - param2.GetThreshold();
  }

}
