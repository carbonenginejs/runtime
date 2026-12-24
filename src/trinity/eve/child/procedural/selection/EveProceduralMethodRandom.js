import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/SelectionMethods/EveProceduralMethodRandom.h
import { BlueList, IsMatch, INotify, IListNotify } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { EveProceduralMethodRandomParameter } from "./EveProceduralMethodRandomParameter.js";
import { IEveProceduralSelectionMethod } from "./IEveProceduralSelectionMethod.js";
import { IEveVolume } from "../../../volume/IEveVolume.js";

// Carbon BELIST_LOADING (blueexposure IList.h:50): list events raised while a
// persisted list hydrates carry this flag and must not regenerate the map.
const BELIST_LOADING = 0x10;

/** EveProceduralMethodRandom (eve/child/procedural/selection) - generated from schema shapeHash 9e2d2332.... */
@be.define({
  name: "EveProceduralMethodRandom",
  // EveProceduralMethodRandom.h:14-18: the C++ base list, in Carbon's order.
  inherit: [ IEveProceduralSelectionMethod, INotify, IListNotify, IInitialize ],
  // EveProceduralMethodRandom_Blue.cpp:11-26, in Carbon's order.
  interfaces: [ IEveProceduralSelectionMethod, INotify, IListNotify, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "seedName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "seed_temp", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "selectedChild", be.READ ],
    [ be.ATTR, "totalWeight", be.READ ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.ATTR, "debugVolumes", be.READ | be.PERSIST ]
  ]
})
export class EveProceduralMethodRandom extends IEveProceduralSelectionMethod
{

  /** @carbon */
  _selectedChildModified = false;

  // Carbon m_parameterMapping: cumulative-weight thresholds, one per
  // parameter (runtime-only, rebuilt by GenerateParameterMapping).
  /** @carbon */
  _parameterMapping = [];

  /** m_parameters (PEveProceduralMethodRandomParameterVector) [READ, PERSIST] */
  @type.list("EveProceduralMethodRandomParameter")
  parameters = new BlueList();

  /** m_debugVolumes (PIEveVolumeVector) [READ, PERSIST] */
  @type.list("IEveVolume")
  debugVolumes = new BlueList();

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_totalWeight (int) [READ] */
  @type.int32
  totalWeight = 0;

  /** m_seedName (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  seedName = "";

  /** m_selectedChildIndex (int) [READ] */
  @type.int32
  selectedChild = -1;

  /** m_seed (float) [READWRITE, NOTIFY] */
  @type.float32
  seed_temp = -1;

  /**
   * Carbon EveProceduralMethodRandom constructor (cpp:14).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.parameters.SetNotify(this);
  }

  /**
   * Carbon EveProceduralMethodRandom::Initialize (cpp:21-25).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    this.GenerateParameterMapping();
    return true;
  }

  /**
   * Carbon EveProceduralMethodRandom::OnModified (cpp:27-35): a seed change
   * reselects. The value argument follows the repo's OnModified duck.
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
      this.SelectARandomParameter();
    }

    return true;
  }

  /**
   * Carbon EveProceduralMethodRandom::OnListModified (cpp:37-43): a
   * non-loading change to the parameter list regenerates the weight map.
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
      this.GenerateParameterMapping();
    }
  }

  /**
   * Carbon EveProceduralMethodRandom::GenerateParameterMapping (cpp:45-55):
   * cumulative weight thresholds over the parameter list.
   *
   * @implemented
   * @carbon
   */
  GenerateParameterMapping()
  {
    this._parameterMapping.length = 0;
    this.totalWeight = 0;
    const parameters = this.parameters;
    for (let i = 0; i < parameters.length; i++)
    {
      const param = parameters[i];
      this.totalWeight += param.GetWeighting();
      this._parameterMapping.push(this.totalWeight);
    }
  }

  /**
   * Carbon EveProceduralMethodRandom::SelectARandomParameter (cpp:57-82):
   * seed the generator from m_seed, draw an integer inside the total weight,
   * and pick the first cumulative threshold above it. Carbon uses
   * srand((int)m_seed) + rand() % totalWeight on the shared CRT stream.
   *
   * Fix (EveProceduralMethodRandom.cpp:66; Carbon known defect CE-414): Carbon takes `rand() % m_totalWeight`, which
   * divides by zero for a total weight of 0; the port returns early for a zero total weight and keeps the selection.
   *
   * @adapted fixes Carbon known defect CE-414: a zero total weight keeps the current selection
   * @carbon
   */
  SelectARandomParameter()
  {
    if (this._parameterMapping.length === 0 || this.totalWeight === 0)
    {
      return;
    }

    const currentChild = this.selectedChild;
    carbonRandom.crtSrand(Math.trunc(this.seed_temp));
    const rnd = carbonRandom.crtRand() % this.totalWeight;

    this.selectedChild = -1;
    for (let index = 0; index < this._parameterMapping.length; index++)
    {
      if (rnd < this._parameterMapping[index])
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
   * Carbon EveProceduralMethodRandom::IsSelectedChildModified (cpp:84-87).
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
   * Carbon EveProceduralMethodRandom::GetSelectedChild (cpp:89-109):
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
    const param = BeClasses.DynamicCast(this.parameters[this.selectedChild], EveProceduralMethodRandomParameter);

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
   * Carbon EveProceduralMethodRandom::UpdateAsyncronous (cpp:111-127):
   * regenerate the weight map and reselect once any parameter reports itself
   * modified, clearing the flags on the way.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} _params EveChildUpdateParams; unused.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(_updateContext, _params)
  {
    let regenerateParameterMap = false;
    const parameters = this.parameters;
    for (let i = 0; i < parameters.length; i++)
    {
      const param = parameters[i];
      if (param.IsModified())
      {
        regenerateParameterMap = true;
        param.SetModified(false);
      }
    }
    if (regenerateParameterMap)
    {
      this.GenerateParameterMapping();
      this.SelectARandomParameter();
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
   * Carbon EveProceduralMethodRandom::SetProceduralMethodVariable
   * (cpp:134-144): only the named seed variable is accepted; a changed value
   * reselects.
   *
   * @param {string} name The variable name; only seedName is accepted.
   * @param {number} value The seed value; a change reselects.
   * @implemented
   * @carbon
   */
  SetProceduralMethodVariable(name, value)
  {
    if (String(name ?? "") === this.seedName)
    {
      const next = Number(value);
      if (this.seed_temp !== next)
      {
        this.seed_temp = next;
        this.SelectARandomParameter();
      }
    }
  }

  /**
   * Carbon EveProceduralMethodRandom::GetProceduralMethodVariable
   * (cpp:146-154).
   *
   * @returns {string} The seed variable name, or "nameMissing" when it is empty.
   * @implemented
   * @carbon
   */
  GetProceduralMethodVariable()
  {
    if (this.seedName === "")
    {
      return "nameMissing";
    }

    return this.seedName;
  }

}
