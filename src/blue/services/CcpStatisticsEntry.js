// Source: blue/include/BlueStatistics.h:11-54
// Source: blue/src/BlueStatistics.cpp:561-743
// Source: blue/src/BlueStatistics_Blue.cpp:13-96
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";

/**
 * A statistics entry a script holds: until it is attached it keeps its name, reset rule, type and description, and its
 * counting methods do nothing; `GetAttachedStat` makes the Core entry from them, which registers it. `blue.statistics`
 * attaches one to an existing entry for `Find`, and makes one's Core entry for `Register`.
 *
 * Carbon: CcpStatisticsEntry (blue/include/BlueStatistics.h:11-54)
 */
@be.define({
  name: "CcpStatisticsEntry",
  // BlueStatistics.h:11: the C++ base list.
  inherit: [ IRoot ],
  // BlueStatistics_Blue.cpp:17-95, in Carbon's order.
  members: [
    [ be.PROP, "name" ],
    [ be.PROP, "description" ],
    [ be.PROP, "resetPerFrame" ],
    [ be.PROP, "type" ],
    [ be.PROP_RO, "value" ],
    [ be.PROP_RO, "peak" ],
    [ be.METHOD, "Inc", be.WRAP ],
    [ be.METHOD, "Dec", be.WRAP ],
    [ be.METHOD, "Add", be.WRAP ],
    [ be.METHOD, "Set", be.WRAP ],
    [ be.METHOD, "ResetPeak", be.WRAP ]
  ]
})
export class CcpStatisticsEntry extends IRoot
{
  /** @type {?CcpStaticStatisticsEntry} m_statsEntry (h:47): the Core entry, once attached. */
  _statsEntry = null;

  /** @type {boolean} m_resetPerFrame (h:48), kept until attached. */
  _resetPerFrame = false;

  /** @type {number} m_type (h:49): a `CcpStatisticsType_t`, kept until attached (cpp:564). */
  _type = CcpStatisticsType_t.CST_COUNTER_LOW;

  /** @type {string} m_name (h:50), kept until attached. */
  _name = "";

  /** @type {string} m_description (h:51), kept until attached. */
  _description = "";

  /**
   * Attaches an existing Core entry (cpp:572-575).
   * @param {CcpStaticStatisticsEntry} stat The entry.
   * @returns {void}
   * @carbon
   */
  AttachStat(stat)
  {
    this._statsEntry = stat;
  }

  /**
   * The Core entry, made from the kept name, reset rule, type and description on the first ask (cpp:577-588). Making
   * it registers it.
   * @returns {CcpStaticStatisticsEntry} The entry.
   * @carbon
   */
  GetAttachedStat()
  {
    if (this._statsEntry === null)
    {
      this._statsEntry = new CcpStaticStatisticsEntry(this._name, this._resetPerFrame, this._type, this._description);
    }
    return this._statsEntry;
  }

  /**
   * Increments the attached entry; nothing while unattached (cpp:590-596).
   * @returns {void}
   * @carbon
   */
  Inc()
  {
    if (this._statsEntry !== null) this._statsEntry.Inc();
  }

  /**
   * Decrements the attached entry; nothing while unattached (cpp:598-604).
   * @returns {void}
   * @carbon
   */
  Dec()
  {
    if (this._statsEntry !== null) this._statsEntry.Dec();
  }

  /**
   * Adds to the attached entry, through its double form (a time in seconds); nothing while unattached (cpp:606-612).
   * @param {number} d The amount.
   * @returns {void}
   * @carbon
   */
  Add(d)
  {
    if (this._statsEntry !== null) this._statsEntry.Add__double(d);
  }

  /**
   * Sets the attached entry, through its double form (a time in seconds); nothing while unattached (cpp:614-620).
   * @param {number} d The value.
   * @returns {void}
   * @carbon
   */
  Set(d)
  {
    if (this._statsEntry !== null) this._statsEntry.Set__double(d);
  }

  /**
   * Captures the attached entry; nothing while unattached (cpp:622-628).
   * @returns {void}
   * @carbon
   */
  Capture()
  {
    if (this._statsEntry !== null) this._statsEntry.Capture();
  }

  /**
   * Resets the attached entry's peak; nothing while unattached (cpp:630-636).
   * @returns {void}
   * @carbon
   */
  ResetPeak()
  {
    if (this._statsEntry !== null) this._statsEntry.ResetPeak();
  }

  /**
   * The attached entry's value, or 0 while unattached (cpp:638-648).
   * @returns {number} The value.
   * @carbon
   */
  GetValue()
  {
    return this._statsEntry === null ? 0 : this._statsEntry.GetValue();
  }

  /**
   * The attached entry's peak, or 0 while unattached (cpp:650-660).
   * @returns {number} The peak.
   * @carbon
   */
  GetPeak()
  {
    return this._statsEntry === null ? 0 : this._statsEntry.GetPeak();
  }

  /**
   * The attached entry's description, or the kept one (cpp:662-672).
   * @returns {string} The description.
   * @carbon
   */
  GetDescription()
  {
    return this._statsEntry === null ? this._description : this._statsEntry.GetDescription();
  }

  /**
   * Sets the attached entry's description (cpp:674-680).
   *
   * Bug (BlueStatistics.cpp:674-680; Carbon known defect CE-320): while unattached it keeps nothing, where SetName,
   * SetType and SetResetPerFrame keep theirs, so a description a script sets before `Register` is lost.
   * @param {string} val The description.
   * @returns {void}
   * @carbon
   */
  SetDescription(val)
  {
    if (this._statsEntry !== null) this._statsEntry.SetDescription(val);
  }

  /**
   * The attached entry's name, or the kept one (cpp:682-692).
   * @returns {string} The name.
   * @carbon
   */
  GetName()
  {
    return this._statsEntry === null ? this._name : this._statsEntry.GetName();
  }

  /**
   * Keeps the name, and sets it on the attached entry (cpp:694-701).
   * @param {string} val The name.
   * @returns {void}
   * @carbon
   */
  SetName(val)
  {
    this._name = val;
    if (this._statsEntry !== null) this._statsEntry.SetName(val);
  }

  /**
   * Keeps the type, and sets it on the attached entry (cpp:703-710).
   * @param {number} type A `CcpStatisticsType_t`.
   * @returns {void}
   * @carbon
   */
  SetType(type)
  {
    this._type = type;
    if (this._statsEntry !== null) this._statsEntry.SetType(type);
  }

  /**
   * The attached entry's type, or the kept one (cpp:712-722).
   * @returns {number} A `CcpStatisticsType_t`.
   * @carbon
   */
  GetType()
  {
    return this._statsEntry === null ? this._type : this._statsEntry.GetType();
  }

  /**
   * The attached entry's reset rule, or the kept one (cpp:724-734).
   * @returns {boolean} Whether the entry resets every frame.
   * @carbon
   */
  GetResetPerFrame()
  {
    return this._statsEntry === null ? this._resetPerFrame : this._statsEntry.GetResetPerFrame();
  }

  /**
   * Keeps the reset rule, and sets it on the attached entry (cpp:736-742).
   * @param {boolean} val Whether the entry resets every frame.
   * @returns {void}
   * @carbon
   */
  SetResetPerFrame(val)
  {
    this._resetPerFrame = val;
    if (this._statsEntry !== null) this._statsEntry.SetResetPerFrame(val);
  }

  /**
   * name (MAP_PROPERTY, _Blue.cpp:19-24): over GetName and SetName.
   *
   * @implemented
   * @returns {string} The value of `GetName`.
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /**
   * Sets name through `SetName`.
   *
   * @implemented
   * @param {string} value The name.
   */
  set name(value)
  {
    this.SetName(value);
  }

  /**
   * description (MAP_PROPERTY, _Blue.cpp:26-31): over GetDescription and SetDescription.
   *
   * @implemented
   * @returns {string} The value of `GetDescription`.
   */
  @type.string
  get description()
  {
    return this.GetDescription();
  }

  /**
   * Sets description through `SetDescription`.
   *
   * @implemented
   * @param {string} value The description.
   */
  set description(value)
  {
    this.SetDescription(value);
  }

  /**
   * resetPerFrame (MAP_PROPERTY, _Blue.cpp:33-38): over GetResetPerFrame and SetResetPerFrame.
   *
   * @implemented
   * @returns {boolean} The value of `GetResetPerFrame`.
   */
  @type.boolean
  get resetPerFrame()
  {
    return this.GetResetPerFrame();
  }

  /**
   * Sets resetPerFrame through `SetResetPerFrame`.
   *
   * @implemented
   * @param {boolean} value Whether the entry resets every frame.
   */
  set resetPerFrame(value)
  {
    this.SetResetPerFrame(value);
  }

  /**
   * type (MAP_PROPERTY, _Blue.cpp:40-45): over GetType and SetType, a `CcpStatisticsType_t`.
   *
   * @implemented
   * @returns {number} The value of `GetType`, a `CcpStatisticsType_t`.
   */
  @type.int32
  get type()
  {
    return this.GetType();
  }

  /**
   * Sets type through `SetType`.
   *
   * @implemented
   * @param {number} value A `CcpStatisticsType_t`.
   */
  set type(value)
  {
    this.SetType(value);
  }

  /**
   * value (MAP_PROPERTY_READONLY, _Blue.cpp:47-52): GetValue.
   *
   * @implemented
   * @returns {number} The value of `GetValue`.
   */
  @type.float64
  get value()
  {
    return this.GetValue();
  }

  /**
   * peak (MAP_PROPERTY_READONLY, _Blue.cpp:54-59): GetPeak.
   *
   * @implemented
   * @returns {number} The value of `GetPeak`.
   */
  @type.float64
  get peak()
  {
    return this.GetPeak();
  }
}
