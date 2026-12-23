// Source: audio/src/AudioCurveSetDriver.h
// Source: audio/src/AudioCurveSetDriver.cpp
// Source: audio/src/AudioCurveSetDriver_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { ICurveSetDriver } from "#blue/interfaces/ICurveSetDriver";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { AudGameObjResource } from "./AudGameObjResource.js";

/**
 * Drives a curve set's time from a monitored global audio parameter or fallback curve.
 * Blue readers initialize after writing stored members; explicit callers initialize
 * after configuration. The audio system adopts, retries initialization when enabled,
 * and disposes drivers. Construction alone installs no manager or audio backend.
 */
@be.define({
  name: "AudioCurveSetDriver",
  // AudioCurveSetDriver.h:11-13: the C++ base list, in Carbon's order.
  inherit: [ ICurveSetDriver, IInitialize ],
  // AudioCurveSetDriver_Blue.cpp:12-49, in Carbon's order.
  interfaces: [ ICurveSetDriver, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "audioParameterName", be.PERSISTONLY, "_audioParameterName" ],
    [ be.PROP, "audioParameterName" ],
    [ be.ATTR, "audioParameterValue", be.READ ],
    [ be.PROP_RO, "isValid" ],
    [ be.ATTR, "fallbackCurve", be.READWRITE | be.PERSIST ]
  ]
})
export class AudioCurveSetDriver extends ICurveSetDriver
{
  /** m_name: authored display name, stored as std::wstring. */
  @type.wstring
  name = "";

  /** m_audioParameterName: persistence bypasses the live registration setter.
   * Carbon: AudioCurveSetDriver::m_audioParameterName (audio/src/AudioCurveSetDriver.h:32); MAP_ATTRIBUTE (audio/src/AudioCurveSetDriver_Blue.cpp:23).
   */
  @type.wstring
  _audioParameterName = "";

  /**
   * Live parameter name; assigning it transfers the monitored registration.
   *
   * @implemented
   * @returns {string} The global audio parameter name.
   */
  @type.wstring
  get audioParameterName()
  {
    return this.GetAudioParameterName();
  }

  /**
   * @implemented
   * @param {string} name Global audio parameter name.
   */
  set audioParameterName(name)
  {
    this.SetAudioParameterName(name);
  }

  /** m_audioParameterValue: cached float, retained when no parameter record exists. */
  @type.float32
  audioParameterValue = 0;

  /**
   * Whether the current manager and monitored parameter can drive the curve set.
   *
   * @implemented
   * @returns {boolean} The IsValid result: whether audio is enabled and the named parameter exists.
   */
  @type.boolean
  get isValid()
  {
    return this.IsValid();
  }

  /** m_fallbackCurve: sampled at the caller's unmodified time when audio is invalid. */
  @type.object.ref("ITriScalarFunction")
  fallbackCurve = null;

  /**
   * m_audioParameterExists: the last monitored record's existence flag.
   *
   * @carbon
   */
  _audioParameterExists = false;

  /** CJS lifetime adaptation: manager that owns the acquired watcher. */
  _registeredManager = null;

  /** CJS lifetime adaptation: name acquired from the owning manager. */
  _registeredParameterName = "";

  /**
   * Samples the manager's cached parameter record, then the fallback if invalid.
   *
   * @adapted a null manager is the silent headless state; native assumes one here.
   *   A missing record retains the cached value and existence flag, as in Carbon.
   * @param {number} time Time forwarded unchanged to the fallback function.
   * @returns {number} Fallback sample or cached audio parameter value.
   * @carbon
   */
  GetCurveSetTime(time)
  {
    const manager = AudGameObjResource.manager;
    const parameterInfo = manager === null ? null : manager.GetParameterInfo(this._audioParameterName);
    if (parameterInfo !== null)
    {
      this.audioParameterValue = parameterInfo.parameterValue;
      this._audioParameterExists = parameterInfo.parameterExists;
    }
    if (!this.IsValid() && this.fallbackCurve !== null)
    {
      return this.fallbackCurve.GetValueAt(time);
    }
    return this.audioParameterValue;
  }

  /**
   * @implemented
   * @returns {boolean} Whether audio is enabled and the named parameter exists.
   * @carbon
   */
  IsValid()
  {
    const manager = AudGameObjResource.manager;
    return manager !== null && manager.enabled && this._audioParameterName !== "" && this._audioParameterExists;
  }

  /**
   * @implemented
   * @returns {string} The stored global audio parameter name.
   * @carbon
   */
  GetAudioParameterName()
  {
    return this._audioParameterName;
  }

  /**
   * Acquires one watcher once the manager can register it.
   *
   * @adapted no manager or an uninitialized manager defers registration; the
   *   audio system retries on enable. Repeated initialization owns one watcher,
   *   unlike Carbon's repeated increments, to support reader plus system adoption.
   *   A copy into an existing driver may replace stored data without its live
   *   setter; release any differently named watcher before acquiring that data.
   * @returns {boolean} Always true; a silent uncomposed driver remains usable.
   * @carbon
   */
  Initialize()
  {
    if (this._registeredManager !== null && this._registeredParameterName !== this._audioParameterName)
    {
      this._registeredManager.UnregisterParameter(this._registeredParameterName);
      this._registeredManager = null;
      this._registeredParameterName = "";
    }
    const manager = AudGameObjResource.manager;
    if (this._audioParameterName !== "" && this._registeredManager === null
      && manager !== null && manager.GetState() !== "uninitialized")
    {
      manager.RegisterParameter(this._audioParameterName);
      this._registeredManager = manager;
      this._registeredParameterName = this._audioParameterName;
    }
    return true;
  }

  /**
   * Releases the old watcher and acquires the new parameter when a manager is ready.
   *
   * @adapted releases through the original owner, tolerates the null headless
   *   manager, and leaves empty names unregistered. Carbon uses the global manager
   *   unconditionally and its destructor supplies release instead of Dispose.
   * @param {string} name New global parameter name; an empty string detaches it.
   * @returns {void}
   * @carbon
   */
  SetAudioParameterName(name)
  {
    if (this._registeredManager !== null)
    {
      this._registeredManager.UnregisterParameter(this._registeredParameterName);
      this._registeredManager = null;
      this._registeredParameterName = "";
    }
    this._audioParameterName = name;
    this.Initialize();
  }

  /**
   * Releases the acquired watcher through its original manager exactly once.
   * Custom: JavaScript has no deterministic destructor; the audio system releases
   * adopted drivers, and explicit owners release their own drivers. An owner
   * must remain available through release even if the global manager changes.
   *
   * @returns {void}
   */
  Dispose()
  {
    if (this._registeredManager === null) return;
    this._registeredManager.UnregisterParameter(this._registeredParameterName);
    this._registeredManager = null;
    this._registeredParameterName = "";
    this._audioParameterExists = false;
  }
}

// EXPOSURE_BEGIN adds concrete self; EXPOSURE_END has no exposure parent.
