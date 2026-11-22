import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
// Source: audio/src/AudEventCurve.h + AudEventCurve.cpp
// Hand-owned since 2026-07-18 (behavior port); the generator skips this file.
// Verify against audio/AudEventCurve.json.
import { type } from "#schema";
import { IInitialize } from "#exposure/IInitialize";
import { ITriFunction } from "#blue/interfaces/ITriFunction";
import { ITriCurveLength } from "#blue/interfaces/ITriCurveLength";
import { TRIEXTRAPOLATION } from "#consts/graphics";
import { AudEmitter } from "./AudEmitter.js";
import { IsWwiseInitPosition } from "./AudGameObjResource.js";
import { AudEventKey } from "../../generated/audio/AudEventKey.js";
import { BlueList } from "#blue";
import "#consts/graphics/trinityEnums";

/** Fires authored audio events as playback time crosses ordered event keys on a timeline curve. */
@be.define({
  name: "AudEventCurve",
  // AudEventCurve.h:20-23: the C++ base list, in Carbon's order.
  inherit: [ ITriFunction, IInitialize, ITriCurveLength ],
  // AudEventCurve_Blue.cpp:15-110, in Carbon's order.
  interfaces: [ ITriFunction, IInitialize, ITriCurveLength ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "time", be.READ ],
    [ be.ATTR, "length", be.READ ],
    [ be.ATTR, "localTime", be.READ ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "keys", be.PERSISTONLY ],
    [ be.ATTR, "audioEmitter", be.READ ],
    [ be.ATTR, "sourceTriObserver", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "extrapolation", be.READWRITE | be.PERSIST | be.ENUM, "blue.TRIEXTRAPOLATION" ],
    [ be.METHOD, "AddKey", be.WRAP ],
    [ be.METHOD, "SetSourceTriObserver", be.WRAP ],
    [ be.METHOD, "GetSourceTriObserver", be.WRAP ],
    [ be.METHOD, "RemoveKey", be.WRAP ],
    [ be.METHOD, "GetKeyCount", be.WRAP ],
    [ be.METHOD, "GetKeyTime", be.WRAP ],
    [ be.METHOD, "GetKeyValue", be.WRAP ],
    [ be.METHOD, "SetKeyTime", be.WRAP ],
    [ be.METHOD, "SetKeyValue", be.WRAP ]
  ]
})
export class AudEventCurve extends IRoot
{

  /**
   * m_extrapolation (TRIEXTRAPOLATION - enum TRIEXTRAPOLATION) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (audio/src/AudEventCurve_Blue.cpp:50); chooser TriExtrapolation (audio/src/AudConstants.cpp:6).
   */
  @type.int32
  @type.enum("blue.TRIEXTRAPOLATION")
  extrapolation = 0;

  /** m_time (double) [READ] */
  @type.float64
  time = 0;

  /** m_length (float) [READ] */
  @type.float32
  length = 0;

  /** m_localTime (float) [READ] */
  @type.float32
  localTime = 0;

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_value (std::wstring) [READWRITE, PERSIST] */

  @type.wstring
  value = "";

  /** m_sourceTriObserver (ITriObserverLocalPtr) [READWRITE, PERSIST] */

  @type.object.ref.weak("ITriObserverLocal")
  sourceTriObserver = null;

  /** m_keys (PAudEventKeyVector) [PERSISTONLY] */
  @type.list("AudEventKey")
  keys = new BlueList(AudEventKey, { className: "AudEventKey" });

  /** m_audioEmitter (AudEmitterPtr) [READ] */
  @type.object.ref.weak("AudEmitter")
  audioEmitter = null;

  // Playback cursor (C++ m_currentKeyIt) - runtime state, rebuildable.
  _currentKeyIndex = 0;

  /** @carbon */
  _queuedEvent = "";

  /**
   * Carbon method AddKey (MAP_METHOD_AND_WRAP). Appends a key and resorts.
   *
   * @implemented
   */
  AddKey(time, evtName)
  {
    const key = new AudEventKey();
    key.time = Number(time) || 0;
    key.value = String(evtName ?? "");
    this.InsertKey(key);
  }

  /**
   * Carbon method InsertKey (not Blue-mapped): insert, sort, reset cursor, refresh length.
   *
   * @implemented
   * @carbon
   */

  InsertKey(key)
  {
    this.keys.push(key);
    SortKeys(this.keys);
    this._currentKeyIndex = 0;
    this.length = this.keys[this.keys.length - 1].time;
  }

  /**
   * Carbon method GetKeyCount (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  GetKeyCount()
  {
    return this.keys.length;
  }

  /**
   * Carbon method GetKeyTime (MAP_METHOD_AND_WRAP). Returns 0 out of range.
   *
   * @implemented
   */
  GetKeyTime(ix)
  {
    return InRange(this.keys, ix) ? this.keys[ix].time : 0;
  }

  /**
   * Carbon method GetKeyValue (MAP_METHOD_AND_WRAP). Returns "" out of range.
   *
   * @implemented
   */
  GetKeyValue(ix)
  {
    return InRange(this.keys, ix) ? this.keys[ix].value : "";
  }

  /**
   * Carbon method SetKeyTime (MAP_METHOD_AND_WRAP). Resorts and refreshes length.
   *
   * @implemented
   */
  SetKeyTime(ix, time)
  {
    if (!InRange(this.keys, ix))
    {
      return;
    }
    this.keys[ix].time = Number(time) || 0;
    SortKeys(this.keys);
    this.length = this.keys[this.keys.length - 1].time;
  }

  /**
   * Carbon method SetKeyValue (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  SetKeyValue(ix, value)
  {
    if (InRange(this.keys, ix))
    {
      this.keys[ix].value = String(value ?? "");
    }
  }

  // Carbon leaves length untouched when the last key is removed - preserved.
  /**
   * Carbon method RemoveKey (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  RemoveKey(ix)
  {
    if (!InRange(this.keys, ix))
    {
      return;
    }
    this.keys.splice(ix, 1);
    SortKeys(this.keys);
    this._currentKeyIndex = 0;
    if (this.keys.length > 0)
    {
      this.length = this.keys[this.keys.length - 1].time;
    }
  }

  /**
   * Carbon method Initialize (IInitialize): sort persisted keys, refresh length and attach an emitter.
   *
   * @implemented
   * @carbon
   */

  Initialize()
  {
    SortKeys(this.keys);
    this._currentKeyIndex = 0;
    if (this.keys.length > 0)
    {
      this.length = this.keys[this.keys.length - 1].time;
    }
    if (this.sourceTriObserver)
    {
      this.CreateAudioEmitter();
    }
    return true;
  }

  /**
   * Carbon declares Sort() (AudEventCurve.h:42) but NEVER DEFINES it - no
   * body exists anywhere in the donor and it is not Blue-mapped. The
   * semantics are unambiguous regardless: all four key-mutating call sites
   * (Initialize, InsertKey, SetKeyTime, RemoveKey) run the same
   * CompareKeys time sort (cpp:96-99), which is SortKeys here. Public so an
   * externally tweaked key list can restore the invariant, which is what
   * the declaration was evidently for.
   *
   * @adapted Declared but never defined in Carbon; the body is the shared key sort every
   *   mutating call site runs.
   * @carbon
   */

  Sort()
  {
    SortKeys(this.keys);
    return this;
  }

  /**
   * Carbon method Length (ITriCurveLength): returns the cached final key time.
   * Carbon declaration: AudEventCurve::Length (audio/src/AudEventCurve.h:40).
   *
   * @implemented
   * @carbon
   */
  Length()
  {
    return this.length;
  }

  /**
   * Carbon method Reset (ITriFunction, not Blue-mapped): rewind the playback cursor.
   *
   * @implemented
   * @carbon
   */

  Reset()
  {
    this._currentKeyIndex = 0;
  }

  /**
   * Carbon method GetSourceTriObserver (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  GetSourceTriObserver()
  {
    return this.sourceTriObserver;
  }

  /**
   * Carbon method SetSourceTriObserver (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  SetSourceTriObserver(sourceTriObserver)
  {
    this.sourceTriObserver = sourceTriObserver;
    this.CreateAudioEmitter();
  }

  /**
   * Carbon method CreateAudioEmitter: reuse or attach an AudEmitter placement observer.
   *
   * @adapted This preserves the donor's structural placement-observer seam until the
   *   combined runtime has a nominal multi-interface representation for the cross-layer Carbon
   *   contract.
   * @carbon
   */

  CreateAudioEmitter()
  {
    if (!this.sourceTriObserver)
    {
      return null;
    }
    const existing = this.sourceTriObserver.GetObserver() ?? this.sourceTriObserver.observer ?? null;
    if (existing instanceof AudEmitter)
    {
      this.audioEmitter = existing;
      return existing;
    }
    const emitter = new AudEmitter();
    emitter.__init__(this.name);
    this.sourceTriObserver.SetObserver(emitter);
    if (!this.sourceTriObserver.SetObserver)
    {
      this.sourceTriObserver.observer = emitter;
    }
    this.audioEmitter = emitter;
    return emitter;
  }

  /**
   * Carbon method UpdateValue (ITriFunction): fires keyed events as time advances.
   *
   * @implemented
   * @carbon
   */

  UpdateValue(time)
  {
    if (this.length === 0)
    {
      return;
    }
    const before = this.time;
    this.time = Number(time) || 0;
    if (this.time < before)
    {
      this._currentKeyIndex = 0;
    }

    if (this.extrapolation === TRIEXTRAPOLATION.TRIEXT_CYCLE)
    {
      const localNow = this.time % this.length;
      if (localNow < this.localTime)
      {
        this._currentKeyIndex = 0;
      }
      this.localTime = localNow;
    }
    else
    {
      this.localTime = this.time;
    }

    if (!this.audioEmitter && this.sourceTriObserver)
    {
      this.CreateAudioEmitter();
    }
    // Carbon tests the emitter's position against the WWISE_INIT_POSITION
    // sentinel (AudEventCurve.cpp:59,72): an emitter nobody has placed queues.
    const positioned = this.audioEmitter !== null && !IsWwiseInitPosition(this.audioEmitter.GetPosition());
    if (this._queuedEvent && positioned)
    {
      this.audioEmitter.SendEvent(this._queuedEvent);
      this._queuedEvent = "";
    }

    while (this._currentKeyIndex < this.keys.length
      && this.localTime >= this.keys[this._currentKeyIndex].time)
    {
      const eventName = this.keys[this._currentKeyIndex].value;
      if (eventName)
      {
        if (positioned)
        {
          this.audioEmitter.SendEvent(eventName);
        }
        else
        {
          this._queuedEvent = eventName;
        }
      }
      this._currentKeyIndex++;
    }
  }

  // Carbon enum TRIEXTRAPOLATION (blue/include/ITriConstants.h:33) - shared
  // vocabulary owned by the global foundation; aliased as a class static per the org
  // enum rule so @type.enum("blue.TRIEXTRAPOLATION") resolves and users address
  // AudEventCurve.TRIEXTRAPOLATION.TRIEXT_CYCLE (TRIOPERATOR pattern).
  static TRIEXTRAPOLATION = TRIEXTRAPOLATION;

}

function SortKeys(keys)
{
  keys.sort((a, b) => a.time - b.time);
}

function InRange(keys, ix)
{
  return Number.isInteger(ix) && ix >= 0 && ix < keys.length;
}

