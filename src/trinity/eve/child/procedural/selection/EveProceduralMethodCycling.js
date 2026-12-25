import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/SelectionMethods/EveProceduralMethodCycling.h
import { INotify } from "#exposure/interfaces/INotify";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { EveProceduralMethodCyclingParameter } from "./EveProceduralMethodCyclingParameter.js";
import { blue, BlueList, CcpTime, IListNotify } from "#blue";
import { IEveProceduralSelectionMethod } from "./IEveProceduralSelectionMethod.js";
import { IEveVolume } from "../../../volume/IEveVolume.js";

// Carbon BELIST_LOADING (blueexposure IList.h:50): list events raised while a
// persisted list hydrates carry this flag and must not trigger reselection.
const BELIST_LOADING = 0x10;

/** EveProceduralMethodCycling (eve/child/procedural/selection) - generated from schema shapeHash 2014815d.... */
@be.define({
  name: "EveProceduralMethodCycling",
  // EveProceduralMethodCycling.h:15-18: the C++ base list, in Carbon's order.
  inherit: [ IEveProceduralSelectionMethod, IListNotify, INotify ],
  interfaces: [ IEveProceduralSelectionMethod, INotify ],
  members: [
    [ be.ATTR, "selectedChild", be.READ ],
    [ be.ATTR, "startTimeOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "randomizeOrder", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.ATTR, "debugVolumes", be.READ | be.PERSIST ],
    [ be.METHOD, "restart", be.WRAP, "SelectParameter" ]
  ]
})
export class EveProceduralMethodCycling extends IEveProceduralSelectionMethod
{

  /** @carbon */
  _selectedChildModified = false;

  /**
   * m_startTime (Be::Time, Blue 100ns ticks): Blue's frame time at the last selection, less the offset.
   *
   * @carbon
   */
  _startTime = 0;

  /** m_parameters (PEveProceduralMethodCyclingParameterVector) [READ, PERSIST] */
  @type.list("EveProceduralMethodCyclingParameter")
  parameters = new BlueList();

  /** m_debugVolumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  debugVolumes = new BlueList();

  /** m_startTimeOffset (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "randomOptions"
  })
  startTimeOffset = 0;

  /** m_randomizeOrder (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "randomOptions"
  })
  randomizeOrder = false;

  /** m_selectedChildIndex (int) [READ] */
  @type.int32
  selectedChild = -1;

  /**
   * Carbon EveProceduralMethodCycling constructor (cpp:15).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.parameters.SetNotify(this);
  }

  /**
   * Carbon's SelectParameter, exposed as "restart" (MAP_METHOD_AND_WRAP,
   * cpp:36-60): randomized order picks any OTHER index (the shifted draw);
   * Random draws delegate to the matching generator in global/math/random.js.
   * The start is Blue's frame time, read here as Carbon reads
   * BeOS->GetCurrentFrameTime(), less TimeFromDouble(startTimeOffset) (cpp:58).
   *
   * @returns {boolean} False when there are no parameters, otherwise true.
   * @implemented
   */
  @meta.ui({
    icon: "fa-arrows-spin",
    placement: "TOOLBAR"
  })
  SelectParameter()
  {
    const count = this.parameters.length;
    if (count === 0)
    {
      return false;
    }

    if (this.randomizeOrder && count > 2)
    {
      const previous = this.selectedChild;
      this.selectedChild = (carbonRandom.crtRand() % ((count - 1)));
      if (this.selectedChild >= previous)
      {
        this.selectedChild++;
      }
    }
    else
    {
      this.selectedChild = (this.selectedChild + 1) % count;
    }

    this._startTime = blue.os.GetCurrentFrameTime() - CcpTime.timeFromDouble(this.startTimeOffset);
    this._selectedChildModified = true;
    return true;
  }

  /**
   * Carbon EveProceduralMethodCycling::OnModified (cpp:23-26) is an
   * intentional no-op notify.
   *
   * @param {*} [_value] The changed member; unused.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_value = null)
  {
    return true;
  }

  /**
   * Carbon EveProceduralMethodCycling::OnListModified (cpp:28-34): a
   * non-loading change to the parameter list reselects.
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
      this.SelectParameter();
    }
  }

  /**
   * Carbon EveProceduralMethodCycling::IsSelectedChildModified
   * (cpp:62-65).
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
   * Carbon EveProceduralMethodCycling::GetSelectedChild (cpp:67-87):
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
    const param = BeClasses.DynamicCast(this.parameters[this.selectedChild], EveProceduralMethodCyclingParameter);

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
   * Carbon EveProceduralMethodCycling::UpdateAsyncronous (cpp:89-106):
   * reselect when no valid index exists or the current parameter's play
   * duration has elapsed on the frame clock: TimeAsFloat of
   * BeOS->GetCurrentFrameTime() less the start (cpp:100).
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} _params EveChildUpdateParams; unused.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(_updateContext, _params)
  {
    if (this.selectedChild < 0 || this.selectedChild > this.parameters.length - 1)
    {
      this.SelectParameter();
      return;
    }

    const param = BeClasses.DynamicCast(this.parameters[this.selectedChild], EveProceduralMethodCyclingParameter);
    if (param)
    {
      const elapsedTime = CcpTime.timeAsFloat(blue.os.GetCurrentFrameTime() - this._startTime);
      // Both sides are float in Carbon: TimeAsFloat and the float GetDuration (cpp:100-101).
      if (elapsedTime >= Math.fround(param.GetDuration()))
      {
        this.SelectParameter();
      }
    }
  }

  /**
   * Carbon returns the owned volume vector by reference (cpp:108-111).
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
