// Source: audio/src/AudManager.h + AudManager.cpp
import { exposure as be } from "#be";
// Hand-owned since 2026-07-18 (behavior port); the generator skips this file.
// Verify against audio/AudManager.json.
//
// Headless behavior port of the lifecycle/bank state machine. Wwise engine
// init, RenderAudio, and device concerns route through the backend seam
// (AudGameObjResource.backend); state, bank tracking, deferred-event flush,
// monitored-parameter refcounts, and prioritization wiring are pure logic.
import { IRoot } from "#exposure/IRoot";
import { blue, BlueWeakRef } from "#blue";
import { IBlueEvents } from "#blue/interfaces/IBlueEvents";
import { meta, type } from "#schema";
import { AudGameObjResource } from "./AudGameObjResource.js";
import { AudGeometry } from "./AudGeometry.js";
import { AudObstructionOcclusion } from "./AudObstructionOcclusion/index.js";
import { IsReservedGameObjectID, LISTENER_GAME_OBJ_ID, SoundPrioritization } from "./SoundPrioritization.js";
import { SpatialAudioSettings } from "./SpatialAudioSettings.js";
import * as CcpLog from "#logging";

/** `s_ch = CCP_LOG_DEFINE_CHANNEL( "AudioManager" )` (AudManager.cpp:54): the audio manager's log channel. */
const s_ch = CcpLog.CCP_LOG_DEFINE_CHANNEL("AudioManager", "audio2");

// C++ ComputeWwiseHashForSoundBank strips from the first "." then hashes via
// AK GetIDFromString; headless we key by the stripped name (adapted - the
// numeric hash only matters to Wwise).
function BankKey(name)
{
  const text = String(name);
  const dot = text.indexOf(".");
  return dot === -1 ? text : text.slice(0, dot);
}

/** Coordinates audio lifecycle, banks, global controls, culling, and caller-supplied obstruction/occlusion. */
@be.define({
  notOwned: [
    "log",
    "settings",
    "obstructionQuery"
  ],
  name: "AudManager",
  // AudManager.h:64-66: the C++ base list, in Carbon's order.
  inherit: [ IRoot, IBlueEvents ],
  members: [
    [ be.ATTR, "log", be.READWRITE ],
    [ be.ATTR, "audioCullingEnabled", be.READ ],
    [ be.PROP, "maxAwakeGameObjects" ],
    [ be.PROP, "weightMultiplier" ],
    [ be.ATTR, "spatialAudioEnabled", be.READ ],
    [ be.PROP, "oneShotWindow" ],
    [ be.PROP, "activeSoundsWeight" ],
    [ be.PROP, "rangeWeight" ],
    [ be.PROP, "usedEmitterWeight" ],
    [ be.PROP, "waitingOneShotWeight" ],
    [ be.PROP, "visibleWeight" ],
    [ be.PROP, "playing2DWeight" ],
    [ be.PROP, "spatialAudioGeometryEnabled" ],
    [ be.PROP, "spatialAudioRoomsEnabled" ],
    [ be.PROP, "movementThreshold" ],
    [ be.PROP, "numberOfPrimaryRays" ],
    [ be.PROP, "maxReflectionOrder" ],
    [ be.PROP, "maxDiffractionOrder" ],
    [ be.PROP, "maxEmitterRoomAuxSends" ],
    [ be.PROP, "diffractionOnReflectionsOrder" ],
    [ be.PROP, "maxPathLength" ],
    [ be.PROP, "cpuLimitPercentage" ],
    [ be.PROP, "loadBalancingSpread" ],
    [ be.PROP, "enableDiffractionAndTransmission" ],
    [ be.PROP, "calcEmitterVirtualPosition" ],
    [ be.PROP, "transmissionLoss" ],
    [ be.PROP, "enableDiffraction" ],
    [ be.PROP, "enableDiffractionOnBoundaryEdges" ],
    [ be.PROP, "obstructionOcclusionEnabled" ],
    [ be.PROP, "obstructionOcclusionFadeRate" ],
    [ be.PROP, "obstructionQuery" ],
    [ be.METHOD, "UpdateSettings", be.WRAP ],
    [ be.METHOD, "Disable", be.WRAP ],
    [ be.METHOD, "DisableSpatialAudio", be.WRAP ],
    [ be.METHOD, "Enable", be.WRAP ],
    [ be.METHOD, "EnableSpatialAudio", be.WRAP ],
    [ be.METHOD, "LoadBank", be.WRAP ],
    [ be.METHOD, "UnloadBank", be.WRAP ],
    [ be.METHOD, "ClearBanks", be.WRAP ],
    [ be.METHOD, "GetLoadedSoundBanks", be.WRAP ],
    [ be.METHOD, "GetState", be.WRAP, "GetStateValue" ],
    [ be.METHOD, "GetAudioEmitter", be.WRAP ],
    [ be.METHOD, "RegisterAudioDeviceChangeCallback", be.WRAP ],
    [ be.METHOD, "SetGlobalRTPC", be.WRAP ],
    [ be.METHOD, "SetState", be.WRAP ],
    [ be.METHOD, "SetEmitterLineOfSightBlockage", be.WRAP ],
    [ be.METHOD, "GetEmitterOcclusion", be.WRAP ],
    [ be.METHOD, "GetLastSightlineResults", be.WRAP ],
    [ be.METHOD, "ClearObstructionOcclusion", be.WRAP ],
    [ be.METHOD, "SpatialAudioIsSupported", be.WRAP ],
    [ be.METHOD, "StopAll", be.WRAP ],
    [ be.METHOD, "EnableDebugDisplayAllEmitters", be.WRAP ],
    [ be.METHOD, "DisableDebugDisplayAllEmitters", be.WRAP ],
    [ be.METHOD, "GetDebugDisplayAllEmitters", be.WRAP ],
    [ be.METHOD, "DisableAudioCulling", be.WRAP ],
    [ be.METHOD, "EnableAudioCulling", be.WRAP ],
    [ be.METHOD, "ResetCullingSettings", be.WRAP ],
    [ be.METHOD, "GetPrioritizedEmitters", be.WRAP, "GetPrioritizedAudioEmitters" ],
    [ be.METHOD, "GetAwakeEmitters", be.WRAP, "GetAwakeAudioEmitters" ],
    [ be.METHOD, "StartProfilerCapture", be.WRAP ],
    [ be.METHOD, "StopProfilerCapture", be.WRAP ],
    [ be.METHOD, "IsProfilerCapturing", be.WRAP ],
    [ meta.ATTR, "settings", meta.PERSIST ]
  ]
})

export class AudManager extends IRoot
{

  /** m_log (IAudActionLogPtr) [READWRITE] */
  @type.object.ref("IAudActionLog")
  log = null;

  /** m_audioCullingEnabled (mutable bool) [READ] */
  @type.boolean
  audioCullingEnabled = true;

  /** m_spatialAudioEnabled (bool) [READ] */
  @type.boolean
  spatialAudioEnabled = true;

  /**
   * m_settings (AudSettingsPtr) [AUTHORED]
   *
   * @adapted Carbon supplies this via UpdateSettings() outside Blue serialization; CarbonEngineJS persists it for
   *   values interchange.
   * @carbon
   */
  @type.object.ref("AudSettings")
  settings = null;

  // AudioState (Uninitialized/Disabled/Enabled) as lowercase strings;
  // GetStateValue preserves Carbon's 0/1/2.
  /** @carbon */
  _state = "uninitialized";

  /** @carbon */
  _soundBankInfoMap = new Map();

  /** Ours: numbers each sound-bank load or unload, so a superseded completion is ignored. */
  _nextSoundBankOperation = 1;

  /** m_monitoredParametersMap (std::map<std::wstring, MonitoredParameterInfo>) @carbon */
  _monitoredParameters = new Map();

  /** @carbon */
  _callbackGameObjects = new Map();

  /**
   * Ours: called with the ID of a game object that leaves for good (UnregisterGameObject), or null, so what we keep by
   * game object outside the manager goes with it.
   * @type {?function(number): void}
   */
  onGameObjectUnregistered = null;

  /** @carbon */
  _spatialAudioSettings = new SpatialAudioSettings();

  /** Ours: the backends spatial geometry was initialized on (_InitSpatialAudioGeometry), so each is set up once. */
  _spatialAudioGeometryBackends = new WeakSet();

  /** @carbon */
  _obstructionOcclusion = new AudObstructionOcclusion(this);

  /**
   * m_obstructionQuery (BlueWeakRef<IEveObstructionQuery2>, h:314-316): the game's sightline query, set from script
   * as `obstructionQuery`. Weak, so audio never keeps the ballpark alive after the game lets go of it.
   *
   * @carbon
   */
  @type.object.embed("BlueWeakRef")
  _obstructionQuery = new BlueWeakRef();

  // CarbonEngineJS-original: the prioritization is a public collaborator so
  // emitters can read weights directly (see AudGameObjResource notes).
  /** @carbon */
  soundPrioritization = new SoundPrioritization();

  /**
   * Whether the manager is enabled: a convenience over the Carbon state (the guard emitters check).
   *
   * @returns {boolean} True when the state is enabled.
   */
  get enabled()
  {
    return this._state === "enabled";
  }

  /**
   * Carbon method GetState.
   *
   * @adapted the state is a string, where Carbon returns the AudioState enum (AudManager.h:38-43, 97).
   * @carbon
   * @returns {string} The state: "uninitialized", "disabled" or "enabled".
   */
  GetState()
  {
    return this._state;
  }

  /**
   * Carbon method GetStateValue: Carbon's scripting int (0/1/2).
   *
   * @implemented
   * @returns {number} 0 when uninitialized, 1 when disabled, 2 when enabled.
   */
  GetStateValue()
  {
    return this._state === "uninitialized" ? 0 : this._state === "disabled" ? 1 : 2;
  }

  /**
   * Initializes the engine and enters Disabled before Enable loads banks and wakes emitters.
   * Carbon: AudManager::Init (audio/src/AudManager.cpp:151-183).
   * @adapted The required backend interface owns browser/headless engine initialization; unported SDK services are named below.
   * @returns {boolean} Whether initialization completed.
   * @carbon
   */
  _Init()
  {
    this._spatialAudioGeometryBackends = new WeakSet();
    const repository = AudGameObjResource.staticDataRepository;
    if (!repository || !repository.IsInitialized()) return false;
    // @notImplemented InitLowLevel (cpp:226-294): no Wwise memory manager, stream manager or LowLevelIO port exists;
    // its device/path/language setup must not be replaced with an audio-private provider here.
    if (!this._InitSound()) return false;
    // #ifndef AK_OPTIMIZED
    // @notImplemented InitCommunication/WwiseLogServerBridgeInit (cpp:173-179): no Wwise development transport is ported.
    // #endif
    this._state = "disabled";
    return true;
  }

  /**
   * Starts the installed sound engine once.
   * Carbon: AudManager::InitSound (audio/src/AudManager.cpp:366-438).
   * @adapted Browser/headless backend settings replace Wwise SDK platform structures; monitored values retain the existing post-render refresh.
   * @returns {boolean} Whether the sound engine is initialized.
   * @carbon
   */
  _InitSound()
  {
    const backend = AudGameObjResource.backend;
    if (!backend) return false;
    if (!backend.IsInitialized() && backend.Init(this.settings) === false) return false;
    // @notImplemented Wwise output-device selection and device-status callback (cpp:379-418): no equivalent device API is ported.
    // #ifndef AK_OPTIMIZED
    // @notImplemented profiler/resource-monitor callbacks and SDK statistics (cpp:372-376,420-435): no Wwise profiling port exists.
    // #endif
    return true;
  }

  /**
   * Terminates native engine ownership and returns to Uninitialized.
   * Carbon: AudManager::Terminate (audio/src/AudManager.cpp:186-219).
   * @adapted Term ends the JavaScript Wwise engine while leaving the host AudioContext alive; absent SDK services are explicit obligations below.
   * @returns {void}
   * @carbon
   */
  _Terminate()
  {
    const backend = AudGameObjResource.backend;
    // #ifndef AK_OPTIMIZED
    // @notImplemented resource-monitor unregistration and Comm::Term (cpp:189-195): their Wwise development services are not ported.
    // #endif
    if (backend && backend.IsInitialized()) backend.Term();
    // @notImplemented LowLevelIO::Term (cpp:206): no maintained native low-level I/O counterpart exists.
    // @notImplemented IAkStreamMgr::Destroy (cpp:207-210): no Wwise stream-manager counterpart exists.
    // @notImplemented MemoryMgr::Term (cpp:213): no separately owned Wwise memory-manager counterpart exists.
    // @notImplemented AudRoomManager::ForgetWwiseState (cpp:215): AudRoomManager is not ported.
    this._spatialAudioGeometryBackends = new WeakSet();
    this._state = "uninitialized";
  }

  /**
   * Ends the manager's engine and explicitly deleted native children.
   * Carbon: ~AudManager (audio/src/AudManager.cpp:89-103).
   * @adapted Explicit native deletes use the destruction manager; Term retains the host-owned AudioContext.
   * @returns {void}
   */
  _Destructor()
  {
    if (this._state === "enabled") this.Disable();
    if (this._state === "disabled") this._Terminate();
    blue.desMan.FinalDelete(this.soundPrioritization);
    blue.desMan.FinalDelete(this._spatialAudioSettings);
  }

  /**
   * Carbon method Enable (cpp:968-1008): init if needed (cpp:151-180), enable, start spatial audio when geometry or
   * rooms use it and only log a failure (cpp:985-988), load Init.bnk and the requested banks, wake everything.
   *
   * @adapted No Wwise in the browser: Init and EnsureSpatialAudio are backend calls, and AudRoomManager is not ported.
   *   EnsureSpatialAudio (cpp:462-474) is _InitSpatialAudioGeometry, which does not register the listener (cpp:469-472).
   * @param {string[]} [soundBanksToLoad=[]] The banks to load after Init.bnk.
   */
  Enable(soundBanksToLoad = [])
  {
    if (this._state === "enabled")
    {
      return;
    }
    const backend = AudGameObjResource.backend;
    if (this._state === "uninitialized" && !this._Init())
    {
      return;
    }
    if (!backend)
    {
      return;
    }

    this._state = "enabled";

    if (this.UsesSpatialAudio() && !this._InitSpatialAudioGeometry(backend))
    {
      CcpLog.CCP_LOGERR_CH(s_ch, "%s", "Spatial audio failed to initialize; geometry and rooms are inactive.");
    }

    this.LoadBank("Init.bnk");
    for (const bank of soundBanksToLoad)
    {
      this.LoadBank(bank);
    }

    // @notImplemented m_roomManager->ResendAll() (cpp:998): AudRoomManager is not ported.

    for (const gameObject of this.soundPrioritization.GetPrioritizedAudioObjects())
    {
      gameObject.Wake();
    }
    blue.os.RegisterForTicks(this, "Audio::Tick");
  }

  /**
   * Carbon method Disable (cpp:879-906): cull everything, clear banks, drop to disabled (engine stays initialized).
   *
   * @adapted AudRoomManager is not ported, so RemoveAllFromWwise (cpp:897) is not made.
   */
  Disable()
  {
    if (this._state !== "enabled")
    {
      return;
    }
    for (const gameObject of this.soundPrioritization.GetPrioritizedAudioObjects())
    {
      gameObject.Cull();
    }
    this.ClearBanks();
    this._obstructionQuery.Assign(null);
    this._obstructionOcclusion.Reset();
    // @notImplemented m_roomManager->RemoveAllFromWwise() (cpp:897): AudRoomManager is not ported.
    AudGeometry.ClearAllGeometry();
    this._state = "disabled";
    blue.os.UnregisterForTicks(this, "Audio::Tick");
  }

  /**
   * Carbon method LoadBank: async - tracked LOADING immediately; backend callback drives LOADED.
   *
   * @implemented
   * @param {string} name The bank's file name; it is tracked by the name up to its first ".".
   */
  LoadBank(name)
  {
    if (this._state !== "enabled")
    {
      return;
    }
    const key = BankKey(name);
    const status = this.GetSoundBankStatus(name);
    if (status === AudManager.SoundBankStatus.LOADED || status === AudManager.SoundBankStatus.LOADING)
    {
      return;
    }
    const operation = this._nextSoundBankOperation++;
    this._soundBankInfoMap.set(key, {
      soundBankStatus: AudManager.SoundBankStatus.LOADING,
      soundBankID: key,
      soundBankName: String(name),
      waitingEventsAfterLoad: [],
      operation
    });
    AudGameObjResource.backend.LoadBank(String(name), loaded =>
    {
      // A load overtaken by an unload, a newer load or ClearBanks finds another entry, or none.
      const info = this._soundBankInfoMap.get(key);
      if (info === undefined || info.operation !== operation) return;

      // LoadBankCallback (AudManager.cpp:827-843): a failed load is logged and the bank is no longer tracked.
      if (loaded)
      {
        this.UpdateSoundBankStatus(key, AudManager.SoundBankStatus.LOADED);
      }
      else
      {
        CcpLog.CCP_LOGERR_CH(s_ch, "Soundbank %s failed to be loaded", String(name));
        this.StopTrackingSoundBank(key);
      }
    });
  }

  /**
   * Carbon method UnloadBank.
   *
   * @implemented
   * @param {string} name The bank's file name.
   */
  UnloadBank(name)
  {
    if (this._state !== "enabled")
    {
      return;
    }
    const key = BankKey(name);
    const status = this.GetSoundBankStatus(name);
    if (status === AudManager.SoundBankStatus.NOT_LOADED || status === AudManager.SoundBankStatus.UNLOADING)
    {
      return;
    }
    const operation = this._nextSoundBankOperation++;
    const info = this._soundBankInfoMap.get(key);

    info.operation = operation;
    this.UpdateSoundBankStatus(key, AudManager.SoundBankStatus.UNLOADING);
    AudGameObjResource.backend.UnloadBank(String(name), () =>
    {
      const tracked = this._soundBankInfoMap.get(key);
      if (tracked !== undefined && tracked.operation === operation)
      {
        this.StopTrackingSoundBank(key);
      }
    });
  }

  /**
   * Carbon method ClearBanks.
   *
   * @implemented
   */
  ClearBanks()
  {
    if (this._state !== "uninitialized")
    {
      AudGameObjResource.backend.ClearBanks();
      this._soundBankInfoMap.clear();
    }
  }

  // The deferred-event flush: waiting events fire with bypassPrefix=true
  // exactly on the transition to LOADED, then the queue clears.
  /**
   * Stops tracking a SoundBank: its entry, status and waiting events go.
   *
   * Carbon: AudManager::StopTrackingSoundBank (audio/src/AudManager.cpp:955-959).
   *
   * @implemented
   * @param {string} bankID The bank's key.
   * @returns {void}
   * @carbon
   */
  StopTrackingSoundBank(bankID)
  {
    this._soundBankInfoMap.delete(bankID);
  }

  /**
   * Carbon method UpdateSoundBankStatus.
   *
   * @implemented
   * @carbon
   * @param {string} bankID The bank's key.
   * @param {number} status An `AudManager.SoundBankStatus` value; LOADED posts the events waiting on the bank, without
   *   their prefix, and clears them.
   */
  UpdateSoundBankStatus(bankID, status)
  {
    const info = this._soundBankInfoMap.get(bankID);
    if (!info)
    {
      return;
    }
    info.soundBankStatus = status;
    if (status === AudManager.SoundBankStatus.LOADED)
    {
      for (const [emitter, eventName] of info.waitingEventsAfterLoad)
      {
        if (emitter !== null) emitter.PostEvent(eventName, true);
      }
      info.waitingEventsAfterLoad.length = 0;
    }
  }

  /**
   * Carbon method RegisterEventAfterSoundBankLoad: queue an event on a LOADING bank (matched by name).
   *
   * @implemented
   * @carbon
   * @param {string} soundBankName The bank's name, matched against each tracked bank's name.
   * @param {string} eventName The full event name to post once the bank loads.
   * @param {AudGameObjResource} emitter The game object that posts the event.
   */
  RegisterEventAfterSoundBankLoad(soundBankName, eventName, emitter)
  {
    for (const info of this._soundBankInfoMap.values())
    {
      if (info.soundBankName === String(soundBankName))
      {
        info.waitingEventsAfterLoad.push([emitter, String(eventName)]);
      }
    }
  }

  /**
   * Carbon method GetSoundBankStatus: by name or key; NOT_LOADED when unknown.
   *
   * @implemented
   * @carbon
   * @param {string} name The bank's name or key.
   * @returns {number} An `AudManager.SoundBankStatus` value; NOT_LOADED when the bank is not tracked.
   */
  GetSoundBankStatus(name)
  {
    const byKey = this._soundBankInfoMap.get(BankKey(name));
    if (byKey)
    {
      return byKey.soundBankStatus;
    }
    for (const info of this._soundBankInfoMap.values())
    {
      if (info.soundBankName === String(name))
      {
        return info.soundBankStatus;
      }
    }
    return AudManager.SoundBankStatus.NOT_LOADED;
  }

  /**
   * Carbon method GetLoadedSoundBanks: names with status loaded OR loading (Carbon counts both).
   *
   * @implemented
   * @returns {string[]} The names of the banks that are loaded or loading.
   */
  GetLoadedSoundBanks()
  {
    const names = [];
    for (const info of this._soundBankInfoMap.values())
    {
      if (info.soundBankStatus === AudManager.SoundBankStatus.LOADED || info.soundBankStatus === AudManager.SoundBankStatus.LOADING)
      {
        names.push(info.soundBankName);
      }
    }
    return names;
  }

  /**
   * Carbon method SetGlobalRTPC: pure backend passthrough, enabled-gated, no caching.
   *
   * @implemented
   * @param {string} rtpcName The parameter's name.
   * @param {number} value The new value.
   * @returns {boolean} True when the backend took the value; false while not enabled or when the backend returns false.
   */
  SetGlobalRTPC(rtpcName, value)
  {
    if (this._state !== "enabled")
    {
      return false;
    }
    if (AudGameObjResource.backend.SetGlobalRTPCValue(rtpcName, value) === false)
    {
      return false;
    }
    this.LogSetRTPC(0, rtpcName, value);
    return true;
  }

  /**
   * Carbon method SetState (global state group): passthrough, enabled-gated.
   *
   * @implemented
   * @param {string} stateGroup The state group's name.
   * @param {string} stateName The state's name.
   * @returns {boolean} False while not enabled, otherwise true.
   */
  SetState(stateGroup, stateName)
  {
    if (this._state !== "enabled")
    {
      return false;
    }
    AudGameObjResource.backend.SetGlobalState(stateGroup, stateName);
    this.LogSetState(stateGroup, stateName);
    return true;
  }

  /**
   * Carbon method LogPostEvent.
   * Forwards the record to `log` when one is set.
   *
   * @implemented
   * @carbon
   * @param {number} emitterID The game object's ID.
   * @param {number} playID The playing ID the backend returned.
   * @param {number} eventID The event's ID.
   * @param {string} name The full event name.
   */
  LogPostEvent(emitterID, playID, eventID, name)
  {
    if (this.log)
    {
      this.log.LogPostEvent(emitterID, playID, eventID, name);
    }
  }

  /**
   * Carbon method LogExecuteActionOnPlayingID.
   * Forwards the record to `log` when one is set.
   *
   * @implemented
   * @carbon
   * @param {number} emitterID The game object's ID.
   * @param {number} playID The playing ID.
   * @param {string} action The action's name, "Stop" or "Break".
   */
  LogExecuteActionOnPlayingID(emitterID, playID, action)
  {
    if (this.log)
    {
      this.log.LogExecuteActionOnPlayingID(emitterID, playID, action);
    }
  }

  /**
   * Carbon method LogSetSwitch.
   * Forwards the record to `log` when one is set.
   *
   * @implemented
   * @carbon
   * @param {number} emitterID The game object's ID.
   * @param {string} group The switch group's name.
   * @param {string} state The switch state's name.
   */
  LogSetSwitch(emitterID, group, state)
  {
    if (this.log)
    {
      this.log.LogSetSwitch(emitterID, group, state);
    }
  }

  /**
   * Carbon method LogSetState.
   * Forwards the record to `log` when one is set.
   *
   * @implemented
   * @carbon
   * @param {string} group The state group's name.
   * @param {string} state The state's name.
   */
  LogSetState(group, state)
  {
    if (this.log)
    {
      this.log.LogSetState(group, state);
    }
  }

  /**
   * Carbon method LogSetRTPC.
   * Forwards the record to `log` when one is set.
   *
   * @implemented
   * @carbon
   * @param {number} emitterID The game object's ID; 0 for a global parameter.
   * @param {string} name The parameter's name.
   * @param {number} value The new value.
   * @param {number} [playID=0] The playing ID the value applies to; 0 for none.
   */
  LogSetRTPC(emitterID, name, value, playID = 0)
  {
    if (this.log)
    {
      this.log.LogSetRTPC(emitterID, name, value, playID);
    }
  }

  /**
   * Carbon method GetSpatialAudioGeometryEnabled.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether geometry-based spatial audio is enabled.
   */
  GetSpatialAudioGeometryEnabled()
  {
    return this._spatialAudioSettings.GetSpatialAudioGeometryEnabled();
  }

  /**
   * Carbon method GetSpatialAudioRoomsEnabled (cpp:510-513).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether spatial audio rooms are enabled.
   */
  GetSpatialAudioRoomsEnabled()
  {
    return this._spatialAudioSettings.GetSpatialAudioRoomsEnabled();
  }

  /**
   * Carbon method UsesSpatialAudio (cpp:515-518): whether geometry or rooms need Wwise Spatial Audio.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when either is enabled.
   */
  UsesSpatialAudio()
  {
    return this.GetSpatialAudioGeometryEnabled() || this.GetSpatialAudioRoomsEnabled();
  }

  /**
   * Carbon method SetEmitterLineOfSightBlockage: stores a caller-computed blockage target.
   *
   * The host computes blockage; audio performs no ray casting. Accepted only
   * for a registered non-listener emitter while audio and the subsystem are
   * enabled. The value becomes the occlusion target (obstruction stays 0), or
   * 0 while spatial-audio geometry is enabled. A new emitter snaps to the
   * target; later changes fade at GetObstructionOcclusionFadeRate() (default
   * one unit per second, 0 is instantaneous). Changed awake values reach the
   * backend's optional SetObjectObstructionAndOcclusion(emitterID, 4,
   * obstruction, occlusion); an explicit false return is retried on the next
   * Process(), any other return is accepted.
   *
   * @implemented
   * @param {number} emitterID The emitter's game-object ID.
   * @param {number} blockage The blockage, clamped to 0..1.
   * @returns {boolean} Whether the value was accepted.
   */
  SetEmitterLineOfSightBlockage(emitterID, blockage)
  {
    return this._obstructionOcclusion.SetEmitterLineOfSightBlockage(
      emitterID,
      blockage,
    );
  }

  /**
   * Carbon method GetEmitterOcclusion: returns the live, mid-fade value.
   *
   * @implemented
   * @param {number} emitterID The emitter's game-object ID.
   * @returns {number} The current occlusion, or 0 when the emitter is not tracked.
   */
  GetEmitterOcclusion(emitterID)
  {
    return this._obstructionOcclusion.GetEmitterOcclusion(emitterID);
  }

  /**
   * Carbon method GetLastSightlineResults (cpp:609-612): the results of the last sightline pass, emitter id to
   * blocked. It stays empty here: the sightline pass is not ported (AudObstructionOcclusion#Update).
   *
   * @adapted Carbon hands Python a new dict built from the map; this returns a new Map.
   * @returns {Map<number, boolean>} Emitter id to whether its sightline was blocked.
   */
  GetLastSightlineResults()
  {
    return new Map(this._obstructionOcclusion.GetLastSightlineResults());
  }

  /**
   * Carbon method ClearObstructionOcclusion: fades every target to clear.
   *
   * @implemented
   */
  ClearObstructionOcclusion()
  {
    this._obstructionOcclusion.ClearAll();
  }

  /**
   * Carbon Blue property getter for game-driven obstruction/occlusion.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether caller-supplied targets are accepted.
   */
  GetObstructionOcclusionEnabled()
  {
    return this._obstructionOcclusion.IsEnabled();
  }

  /**
   * Carbon Blue property setter for game-driven obstruction/occlusion.
   *
   * @implemented
   * @carbon
   * @param {boolean} value Whether caller-supplied targets are accepted; false fades every target to clear.
   */
  SetObstructionOcclusionEnabled(value)
  {
    this._obstructionOcclusion.SetEnabled(value);
  }

  /**
   * obstructionOcclusionEnabled (MAP_PROPERTY): Carbon's property over GetObstructionOcclusionEnabled/SetObstructionOcclusionEnabled, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:54).
   *
   * @implemented
   * @returns {boolean} Whether caller-supplied targets are accepted.
   */
  @type.boolean
  get obstructionOcclusionEnabled()
  {
    return this.GetObstructionOcclusionEnabled();
  }

  /**
   * Sets obstructionOcclusionEnabled through SetObstructionOcclusionEnabled.
   *
   * @implemented
   * @param {boolean} value Whether caller-supplied targets are accepted.
   */
  set obstructionOcclusionEnabled(value)
  {
    this.SetObstructionOcclusionEnabled(value);
  }

  /**
   * Carbon Blue property getter for the obstruction/occlusion fade rate.
   *
   * @implemented
   * @carbon
   * @returns {number} The fade rate in value units per second.
   */
  GetObstructionOcclusionFadeRate()
  {
    return this._obstructionOcclusion.GetFadeRate();
  }

  /**
   * Carbon Blue property setter for the obstruction/occlusion fade rate.
   *
   * @implemented
   * @carbon
   * @param {number} value The fade rate in value units per second; a negative value stores 0.
   */
  SetObstructionOcclusionFadeRate(value)
  {
    this._obstructionOcclusion.SetFadeRate(value);
  }

  /**
   * obstructionOcclusionFadeRate (MAP_PROPERTY): Carbon's property over GetObstructionOcclusionFadeRate/SetObstructionOcclusionFadeRate, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:55).
   *
   * @implemented
   * @returns {number} The fade rate in value units per second.
   */
  @type.float32
  get obstructionOcclusionFadeRate()
  {
    return this.GetObstructionOcclusionFadeRate();
  }

  /**
   * Sets obstructionOcclusionFadeRate through SetObstructionOcclusionFadeRate.
   *
   * @implemented
   * @param {number} value The fade rate in value units per second.
   */
  set obstructionOcclusionFadeRate(value)
  {
    this.SetObstructionOcclusionFadeRate(value);
  }

  /**
   * Carbon method GetObstructionQuery (cpp:639-642): the game's sightline query, or null when the game feeds
   * blockage itself or the query has gone away.
   *
   * @implemented
   * @carbon
   * @returns {?import("./IEveObstructionQuery2.js").IEveObstructionQuery2} The query, or null.
   */
  GetObstructionQuery()
  {
    return this._obstructionQuery.Get();
  }

  /**
   * Carbon method SetObstructionQuery (cpp:644-647): sets the game's sightline query, held weakly. Null turns it off.
   * Nothing reads it yet: the sightline pass is not ported (AudObstructionOcclusion#Update).
   *
   * @implemented
   * @carbon
   * @param {?import("./IEveObstructionQuery2.js").IEveObstructionQuery2} query The query, or null.
   * @returns {void}
   */
  SetObstructionQuery(query)
  {
    this._obstructionQuery.Assign(query);
  }

  /**
   * obstructionQuery (MAP_PROPERTY): Carbon's property over GetObstructionQuery/SetObstructionQuery, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:58).
   *
   * @implemented
   * @returns {?import("./IEveObstructionQuery2.js").IEveObstructionQuery2} The query, or null.
   */
  @type.object.ref("IEveObstructionQuery2")
  get obstructionQuery()
  {
    return this.GetObstructionQuery();
  }

  /**
   * Sets obstructionQuery through SetObstructionQuery.
   *
   * @implemented
   * @param {?import("./IEveObstructionQuery2.js").IEveObstructionQuery2} value The query, or null to turn it off.
   */
  set obstructionQuery(value)
  {
    this.SetObstructionQuery(value);
  }

  /**
   * Carbon method SetSpatialAudioGeometryEnabled (cpp:653-686).
   *
   * @adapted the backend's InitSpatialAudioGeometry stands in for EnsureSpatialAudio, as WebAudio has no native
   *   diffraction engine; geometry is cleared through AudGeometry, which Carbon moved to AudGeometryManager in audio
   *   0efc8cb, not yet ported.
   * @carbon
   * @param {boolean} enabled Whether geometry-based spatial audio is enabled. While the manager is enabled, enabling
   *   first initializes geometry on the backend and disabling clears all geometry.
   */
  SetSpatialAudioGeometryEnabled(enabled)
  {
    const value = Boolean(enabled);
    if (this.GetSpatialAudioGeometryEnabled() === value)
    {
      return;
    }
    if (this._state !== "enabled")
    {
      this._spatialAudioSettings.SetSpatialAudioGeometryEnabled(value);
      return;
    }
    if (!value)
    {
      this._spatialAudioSettings.SetSpatialAudioGeometryEnabled(false);
      AudGeometry.ClearAllGeometry();
      CcpLog.CCP_LOG_CH(s_ch, "%s", "Spatial audio geometry disabled.");
      return;
    }
    if (!this._InitSpatialAudioGeometry(AudGameObjResource.backend))
    {
      CcpLog.CCP_LOGERR_CH(s_ch, "%s", "Spatial audio geometry failed to initialize.");
      return;
    }
    this._spatialAudioSettings.SetSpatialAudioGeometryEnabled(true);
    // Acoustics transmission takes over, so occlusion from the line of sight checks fades out (cpp:681-683).
    this.ClearObstructionOcclusion();
    CcpLog.CCP_LOG_CH(s_ch, "%s", "Spatial audio geometry enabled.");
  }

  /**
   * Carbon method SetSpatialAudioRoomsEnabled (cpp:561-591): before Enable only the setting changes; while enabled,
   * enabling first initializes spatial audio and stops if that fails.
   *
   * @adapted No Wwise in the browser: EnsureSpatialAudio is a backend call, and the room-manager calls are skipped.
   *   EnsureSpatialAudio (cpp:462-474) is _InitSpatialAudioGeometry, which does not register the listener
   *   (cpp:469-472); AudRoomManager is not ported, so RemoveAllFromWwise (cpp:577) and ResendAll (cpp:589) are not made.
   * @carbon
   * @param {boolean} enabled Whether spatial audio rooms are enabled.
   * @returns {void}
   */
  SetSpatialAudioRoomsEnabled(enabled)
  {
    if (this.GetSpatialAudioRoomsEnabled() === enabled)
    {
      return;
    }

    if (this._state !== "enabled")
    {
      this._spatialAudioSettings.SetSpatialAudioRoomsEnabled(enabled);
      return;
    }

    if (!enabled)
    {
      this._spatialAudioSettings.SetSpatialAudioRoomsEnabled(false);
      // @notImplemented m_roomManager->RemoveAllFromWwise() (cpp:577): AudRoomManager is not ported.
      CcpLog.CCP_LOG_CH(s_ch, "%s", "Spatial audio rooms disabled.");
      return;
    }

    if (!this._InitSpatialAudioGeometry(AudGameObjResource.backend))
    {
      CcpLog.CCP_LOGERR_CH(s_ch, "%s", "Spatial audio rooms failed to initialize.");
      return;
    }

    this._spatialAudioSettings.SetSpatialAudioRoomsEnabled(true);
    // @notImplemented m_roomManager->ResendAll() (cpp:589): AudRoomManager is not ported.
    CcpLog.CCP_LOG_CH(s_ch, "%s", "Spatial audio rooms enabled.");
  }

  /**
   * spatialAudioGeometryEnabled (MAP_PROPERTY): Carbon's property over GetSpatialAudioGeometryEnabled/SetSpatialAudioGeometryEnabled, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:38).
   *
   * @implemented
   * @returns {boolean} Whether geometry-based spatial audio is enabled.
   */
  @type.boolean
  get spatialAudioGeometryEnabled()
  {
    return this.GetSpatialAudioGeometryEnabled();
  }

  /**
   * Sets spatialAudioGeometryEnabled through SetSpatialAudioGeometryEnabled.
   *
   * @implemented
   * @param {boolean} value Whether geometry-based spatial audio is enabled.
   */
  set spatialAudioGeometryEnabled(value)
  {
    this.SetSpatialAudioGeometryEnabled(value);
  }

  /**
   * spatialAudioRoomsEnabled (MAP_PROPERTY): Carbon's property over GetSpatialAudioRoomsEnabled/SetSpatialAudioRoomsEnabled, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:39).
   *
   * @implemented
   * @returns {boolean} Whether spatial audio rooms are enabled.
   */
  @type.boolean
  get spatialAudioRoomsEnabled()
  {
    return this.GetSpatialAudioRoomsEnabled();
  }

  /**
   * Sets spatialAudioRoomsEnabled through SetSpatialAudioRoomsEnabled.
   *
   * @implemented
   * @param {boolean} value Whether spatial audio rooms are enabled.
   */
  set spatialAudioRoomsEnabled(value)
  {
    this.SetSpatialAudioRoomsEnabled(value);
  }

  /**
   * Initializes geometry once for each browser backend lifetime.
   * Carbon retains the equivalent flag across Disable but resets it when the
   * sound engine terminates; backend identity supplies that boundary here.
   *
   * @param {?object} backend The installed sound-engine backend, or null.
   * @returns {boolean} True when geometry is initialized on the backend, now or earlier; false with no backend or when
   *   its InitSpatialAudioGeometry returns false.
   */
  _InitSpatialAudioGeometry(backend)
  {
    if (!backend)
    {
      return false;
    }
    if (this._spatialAudioGeometryBackends.has(backend))
    {
      return true;
    }

    const settings = this._spatialAudioSettings.PopulateInitSettings({});

    if (backend.InitSpatialAudioGeometry(settings) === false)
    {
      return false;
    }
    this._spatialAudioGeometryBackends.add(backend);
    return true;
  }

  /**
   * Returns the spatial-audio movement threshold.
   *
   * @implemented
   * @returns {number} The movement threshold.
   */
  GetMovementThreshold()
  {
    return this._spatialAudioSettings.GetMovementThreshold();
  }

  /**
   * Sets the spatial-audio movement threshold.
   *
   * @implemented
   * @param {number} value The movement threshold.
   */
  SetMovementThreshold(value)
  {
    this._spatialAudioSettings.SetMovementThreshold(value);
  }

  /**
   * movementThreshold (MAP_PROPERTY): Carbon's property over GetMovementThreshold/SetMovementThreshold, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:38).
   *
   * @implemented
   * @returns {number} The movement threshold.
   */
  @type.float32
  get movementThreshold()
  {
    return this.GetMovementThreshold();
  }

  /**
   * Sets movementThreshold through SetMovementThreshold.
   *
   * @implemented
   * @param {number} value The movement threshold.
   */
  set movementThreshold(value)
  {
    this.SetMovementThreshold(value);
  }

  /**
   * Returns the maximum number of primary spatial-audio rays.
   *
   * @implemented
   * @returns {number} The number of primary rays.
   */
  GetNumberOfPrimaryRays()
  {
    return this._spatialAudioSettings.GetNumberOfPrimaryRays();
  }

  /**
   * Sets the maximum number of primary spatial-audio rays.
   *
   * @implemented
   * @param {number} value The number of primary rays.
   */
  SetNumberOfPrimaryRays(value)
  {
    this._spatialAudioSettings.SetNumberOfPrimaryRays(value);
  }

  /**
   * numberOfPrimaryRays (MAP_PROPERTY): Carbon's property over GetNumberOfPrimaryRays/SetNumberOfPrimaryRays, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:39).
   *
   * @implemented
   * @returns {number} The number of primary rays.
   */
  @type.int32
  get numberOfPrimaryRays()
  {
    return this.GetNumberOfPrimaryRays();
  }

  /**
   * Sets numberOfPrimaryRays through SetNumberOfPrimaryRays.
   *
   * @implemented
   * @param {number} value The number of primary rays.
   */
  set numberOfPrimaryRays(value)
  {
    this.SetNumberOfPrimaryRays(value);
  }

  /**
   * Returns the maximum reflection order.
   *
   * @implemented
   * @returns {number} The maximum reflection order.
   */
  GetMaxReflectionOrder()
  {
    return this._spatialAudioSettings.GetMaxReflectionOrder();
  }

  /**
   * Sets the maximum reflection order.
   *
   * @implemented
   * @param {number} value The maximum reflection order.
   */
  SetMaxReflectionOrder(value)
  {
    this._spatialAudioSettings.SetMaxReflectionOrder(value);
  }

  /**
   * maxReflectionOrder (MAP_PROPERTY): Carbon's property over GetMaxReflectionOrder/SetMaxReflectionOrder, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:40).
   *
   * @implemented
   * @returns {number} The maximum reflection order.
   */
  @type.int32
  get maxReflectionOrder()
  {
    return this.GetMaxReflectionOrder();
  }

  /**
   * Sets maxReflectionOrder through SetMaxReflectionOrder.
   *
   * @implemented
   * @param {number} value The maximum reflection order.
   */
  set maxReflectionOrder(value)
  {
    this.SetMaxReflectionOrder(value);
  }

  /**
   * Returns the maximum diffraction order.
   *
   * @implemented
   * @returns {number} The maximum diffraction order.
   */
  GetMaxDiffractionOrder()
  {
    return this._spatialAudioSettings.GetMaxDiffractionOrder();
  }

  /**
   * Sets the maximum diffraction order.
   *
   * @implemented
   * @param {number} value The maximum diffraction order.
   */
  SetMaxDiffractionOrder(value)
  {
    this._spatialAudioSettings.SetMaxDiffractionOrder(value);
  }

  /**
   * maxDiffractionOrder (MAP_PROPERTY): Carbon's property over GetMaxDiffractionOrder/SetMaxDiffractionOrder, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:41).
   *
   * @implemented
   * @returns {number} The maximum diffraction order.
   */
  @type.int32
  get maxDiffractionOrder()
  {
    return this.GetMaxDiffractionOrder();
  }

  /**
   * Sets maxDiffractionOrder through SetMaxDiffractionOrder.
   *
   * @implemented
   * @param {number} value The maximum diffraction order.
   */
  set maxDiffractionOrder(value)
  {
    this.SetMaxDiffractionOrder(value);
  }

  /**
   * Returns the maximum number of emitter room auxiliary sends.
   *
   * @implemented
   * @returns {number} The maximum number of emitter room auxiliary sends.
   */
  GetMaxEmitterRoomAuxSends()
  {
    return this._spatialAudioSettings.GetMaxEmitterRoomAuxSends();
  }

  /**
   * Sets the maximum number of emitter room auxiliary sends.
   *
   * @implemented
   * @param {number} value The maximum number of emitter room auxiliary sends.
   */
  SetMaxEmitterRoomAuxSends(value)
  {
    this._spatialAudioSettings.SetMaxEmitterRoomAuxSends(value);
  }

  /**
   * maxEmitterRoomAuxSends (MAP_PROPERTY): Carbon's property over GetMaxEmitterRoomAuxSends/SetMaxEmitterRoomAuxSends, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:42).
   *
   * @implemented
   * @returns {number} The maximum number of emitter room auxiliary sends.
   */
  @type.int32
  get maxEmitterRoomAuxSends()
  {
    return this.GetMaxEmitterRoomAuxSends();
  }

  /**
   * Sets maxEmitterRoomAuxSends through SetMaxEmitterRoomAuxSends.
   *
   * @implemented
   * @param {number} value The maximum number of emitter room auxiliary sends.
   */
  set maxEmitterRoomAuxSends(value)
  {
    this.SetMaxEmitterRoomAuxSends(value);
  }

  /**
   * Returns the diffraction order applied at reflection endpoints.
   *
   * @implemented
   * @returns {number} The diffraction order at reflection endpoints.
   */
  GetDiffractionOnReflectionsOrder()
  {
    return this._spatialAudioSettings.GetDiffractionOnReflectionsOrder();
  }

  /**
   * Sets the diffraction order applied at reflection endpoints.
   *
   * @implemented
   * @param {number} value The diffraction order at reflection endpoints.
   */
  SetDiffractionOnReflectionsOrder(value)
  {
    this._spatialAudioSettings.SetDiffractionOnReflectionsOrder(value);
  }

  /**
   * diffractionOnReflectionsOrder (MAP_PROPERTY): Carbon's property over GetDiffractionOnReflectionsOrder/SetDiffractionOnReflectionsOrder, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:43).
   *
   * @implemented
   * @returns {number} The diffraction order at reflection endpoints.
   */
  @type.int32
  get diffractionOnReflectionsOrder()
  {
    return this.GetDiffractionOnReflectionsOrder();
  }

  /**
   * Sets diffractionOnReflectionsOrder through SetDiffractionOnReflectionsOrder.
   *
   * @implemented
   * @param {number} value The diffraction order at reflection endpoints.
   */
  set diffractionOnReflectionsOrder(value)
  {
    this.SetDiffractionOnReflectionsOrder(value);
  }

  /**
   * Returns the maximum spatial-audio path length.
   *
   * @implemented
   * @returns {number} The maximum path length.
   */
  GetMaxPathLength()
  {
    return this._spatialAudioSettings.GetMaxPathLength();
  }

  /**
   * Sets the maximum spatial-audio path length.
   *
   * @implemented
   * @param {number} value The maximum path length.
   */
  SetMaxPathLength(value)
  {
    this._spatialAudioSettings.SetMaxPathLength(value);
  }

  /**
   * maxPathLength (MAP_PROPERTY): Carbon's property over GetMaxPathLength/SetMaxPathLength, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:44).
   *
   * @implemented
   * @returns {number} The maximum path length.
   */
  @type.float32
  get maxPathLength()
  {
    return this.GetMaxPathLength();
  }

  /**
   * Sets maxPathLength through SetMaxPathLength.
   *
   * @implemented
   * @param {number} value The maximum path length.
   */
  set maxPathLength(value)
  {
    this.SetMaxPathLength(value);
  }

  /**
   * Returns the targeted spatial-audio CPU percentage.
   *
   * @implemented
   * @returns {number} The targeted CPU percentage.
   */
  GetCPULimitPercentage()
  {
    return this._spatialAudioSettings.GetCPULimitPercentage();
  }

  /**
   * Sets the targeted spatial-audio CPU percentage.
   *
   * @implemented
   * @param {number} value The targeted CPU percentage.
   */
  SetCPULimitPercentage(value)
  {
    this._spatialAudioSettings.SetCPULimitPercentage(value);
  }

  /**
   * cpuLimitPercentage (MAP_PROPERTY): Carbon's property over GetCPULimitPercentage/SetCPULimitPercentage, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:45).
   *
   * @implemented
   * @returns {number} The targeted CPU percentage.
   */
  @type.float32
  get cpuLimitPercentage()
  {
    return this.GetCPULimitPercentage();
  }

  /**
   * Sets cpuLimitPercentage through SetCPULimitPercentage.
   *
   * @implemented
   * @param {number} value The targeted CPU percentage.
   */
  set cpuLimitPercentage(value)
  {
    this.SetCPULimitPercentage(value);
  }

  /**
   * Returns the spatial-audio load-balancing spread.
   *
   * @implemented
   * @returns {number} The number of frames used for load balancing.
   */
  GetLoadBalancingSpread()
  {
    return this._spatialAudioSettings.GetLoadBalancingSpread();
  }

  /**
   * Sets the spatial-audio load-balancing spread.
   *
   * @implemented
   * @param {number} value The number of frames used for load balancing.
   */
  SetLoadBalancingSpread(value)
  {
    this._spatialAudioSettings.SetLoadBalancingSpread(value);
  }

  /**
   * loadBalancingSpread (MAP_PROPERTY): Carbon's property over GetLoadBalancingSpread/SetLoadBalancingSpread, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:46).
   *
   * @implemented
   * @returns {number} The number of frames used for load balancing.
   */
  @type.int32
  get loadBalancingSpread()
  {
    return this.GetLoadBalancingSpread();
  }

  /**
   * Sets loadBalancingSpread through SetLoadBalancingSpread.
   *
   * @implemented
   * @param {number} value The number of frames used for load balancing.
   */
  set loadBalancingSpread(value)
  {
    this.SetLoadBalancingSpread(value);
  }

  /**
   * Returns whether geometric diffraction and transmission are enabled.
   *
   * @implemented
   * @returns {boolean} Whether geometric diffraction and transmission are enabled.
   */
  GetEnableDiffractionAndTransmission()
  {
    return this._spatialAudioSettings.GetEnableDiffractionAndTransmission();
  }

  /**
   * Enables or disables geometric diffraction and transmission.
   *
   * @implemented
   * @param {boolean} value Whether geometric diffraction and transmission are enabled.
   */
  SetEnableDiffractionAndTransmission(value)
  {
    this._spatialAudioSettings.SetEnableDiffractionAndTransmission(value);
  }

  /**
   * enableDiffractionAndTransmission (MAP_PROPERTY): Carbon's property over GetEnableDiffractionAndTransmission/SetEnableDiffractionAndTransmission, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:47).
   *
   * @implemented
   * @returns {boolean} Whether geometric diffraction and transmission are enabled.
   */
  @type.boolean
  get enableDiffractionAndTransmission()
  {
    return this.GetEnableDiffractionAndTransmission();
  }

  /**
   * Sets enableDiffractionAndTransmission through SetEnableDiffractionAndTransmission.
   *
   * @implemented
   * @param {boolean} value Whether geometric diffraction and transmission are enabled.
   */
  set enableDiffractionAndTransmission(value)
  {
    this.SetEnableDiffractionAndTransmission(value);
  }

  /**
   * Returns whether Wwise calculates emitter virtual positions.
   *
   * @implemented
   * @returns {boolean} Whether emitter virtual positions are calculated.
   */
  GetCalcEmitterVirtualPosition()
  {
    return this._spatialAudioSettings.GetCalcEmitterVirtualPosition();
  }

  /**
   * Enables or disables Wwise emitter virtual-position calculation.
   *
   * @implemented
   * @param {boolean} value Whether emitter virtual positions are calculated.
   */
  SetCalcEmitterVirtualPosition(value)
  {
    this._spatialAudioSettings.SetCalcEmitterVirtualPosition(value);
  }

  /**
   * calcEmitterVirtualPosition (MAP_PROPERTY): Carbon's property over GetCalcEmitterVirtualPosition/SetCalcEmitterVirtualPosition, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:48).
   *
   * @implemented
   * @returns {boolean} Whether emitter virtual positions are calculated.
   */
  @type.boolean
  get calcEmitterVirtualPosition()
  {
    return this.GetCalcEmitterVirtualPosition();
  }

  /**
   * Sets calcEmitterVirtualPosition through SetCalcEmitterVirtualPosition.
   *
   * @implemented
   * @param {boolean} value Whether emitter virtual positions are calculated.
   */
  set calcEmitterVirtualPosition(value)
  {
    this.SetCalcEmitterVirtualPosition(value);
  }

  /**
   * Returns the geometry surface transmission loss.
   *
   * @implemented
   * @returns {number} The surface transmission loss.
   */
  GetTransmissionLoss()
  {
    return this._spatialAudioSettings.GetTransmissionLoss();
  }

  /**
   * Sets the geometry surface transmission loss.
   *
   * @implemented
   * @param {number} value The surface transmission loss.
   */
  SetTransmissionLoss(value)
  {
    this._spatialAudioSettings.SetTransmissionLoss(value);
  }

  /**
   * transmissionLoss (MAP_PROPERTY): Carbon's property over GetTransmissionLoss/SetTransmissionLoss, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:49).
   *
   * @implemented
   * @returns {number} The surface transmission loss.
   */
  @type.float32
  get transmissionLoss()
  {
    return this.GetTransmissionLoss();
  }

  /**
   * Sets transmissionLoss through SetTransmissionLoss.
   *
   * @implemented
   * @param {number} value The surface transmission loss.
   */
  set transmissionLoss(value)
  {
    this.SetTransmissionLoss(value);
  }

  /**
   * Returns whether geometry diffraction is enabled.
   *
   * @implemented
   * @returns {boolean} Whether geometry diffraction is enabled.
   */
  GetEnableDiffraction()
  {
    return this._spatialAudioSettings.GetEnableDiffraction();
  }

  /**
   * Enables or disables geometry diffraction.
   *
   * @implemented
   * @param {boolean} value Whether geometry diffraction is enabled.
   */
  SetEnableDiffraction(value)
  {
    this._spatialAudioSettings.SetEnableDiffraction(value);
  }

  /**
   * enableDiffraction (MAP_PROPERTY): Carbon's property over GetEnableDiffraction/SetEnableDiffraction, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:50).
   *
   * @implemented
   * @returns {boolean} Whether geometry diffraction is enabled.
   */
  @type.boolean
  get enableDiffraction()
  {
    return this.GetEnableDiffraction();
  }

  /**
   * Sets enableDiffraction through SetEnableDiffraction.
   *
   * @implemented
   * @param {boolean} value Whether geometry diffraction is enabled.
   */
  set enableDiffraction(value)
  {
    this.SetEnableDiffraction(value);
  }

  /**
   * Returns whether geometry boundary-edge diffraction is enabled.
   *
   * @implemented
   * @returns {boolean} Whether boundary-edge diffraction is enabled.
   */
  GetEnableDiffractionOnBoundaryEdges()
  {
    return this._spatialAudioSettings.GetEnableDiffractionOnBoundaryEdges();
  }

  /**
   * Enables or disables geometry boundary-edge diffraction.
   *
   * @implemented
   * @param {boolean} value Whether boundary-edge diffraction is enabled.
   */
  SetEnableDiffractionOnBoundaryEdges(value)
  {
    this._spatialAudioSettings.SetEnableDiffractionOnBoundaryEdges(value);
  }

  /**
   * enableDiffractionOnBoundaryEdges (MAP_PROPERTY): Carbon's property over GetEnableDiffractionOnBoundaryEdges/SetEnableDiffractionOnBoundaryEdges, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:51).
   *
   * @implemented
   * @returns {boolean} Whether boundary-edge diffraction is enabled.
   */
  @type.boolean
  get enableDiffractionOnBoundaryEdges()
  {
    return this.GetEnableDiffractionOnBoundaryEdges();
  }

  /**
   * Sets enableDiffractionOnBoundaryEdges through SetEnableDiffractionOnBoundaryEdges.
   *
   * @implemented
   * @param {boolean} value Whether boundary-edge diffraction is enabled.
   */
  set enableDiffractionOnBoundaryEdges(value)
  {
    this.SetEnableDiffractionOnBoundaryEdges(value);
  }

  /**
   * Returns the one-shot opportunity window in milliseconds.
   *
   * @implemented
   * @returns {number} The one-shot window in milliseconds.
   */
  GetOneShotWindow()
  {
    return this.soundPrioritization.GetOneShotWindow();
  }

  /**
   * Sets the one-shot opportunity window in milliseconds.
   *
   * @implemented
   * @param {number} value The one-shot window in milliseconds.
   */
  SetOneShotWindow(value)
  {
    this.soundPrioritization.SetOneShotWindow(value);
  }

  /**
   * oneShotWindow (MAP_PROPERTY): Carbon's property over GetOneShotWindow/SetOneShotWindow, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:28).
   *
   * @implemented
   * @returns {number} The one-shot window in milliseconds.
   */
  @type.int64
  get oneShotWindow()
  {
    return this.GetOneShotWindow();
  }

  /**
   * Sets oneShotWindow through SetOneShotWindow.
   *
   * @implemented
   * @param {number} value The one-shot window in milliseconds.
   */
  set oneShotWindow(value)
  {
    this.SetOneShotWindow(value);
  }

  /**
   * Returns the weighted playing-2D contribution.
   *
   * @implemented
   * @returns {number} The playing-2D weight times the weight multiplier.
   */
  GetPlaying2DWeight()
  {
    return this.soundPrioritization.GetPlaying2DWeight();
  }

  /**
   * Sets the raw playing-2D weight.
   *
   * @implemented
   * @param {number} value The raw playing-2D weight.
   */
  SetPlaying2DWeight(value)
  {
    this.soundPrioritization.SetPlaying2DWeight(value);
  }

  /**
   * playing2DWeight (MAP_PROPERTY): Carbon's property over GetPlaying2DWeight/SetPlaying2DWeight, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:34).
   *
   * @implemented
   * @returns {number} The playing-2D weight times the weight multiplier.
   */
  @type.float32
  get playing2DWeight()
  {
    return this.GetPlaying2DWeight();
  }

  /**
   * Sets playing2DWeight through SetPlaying2DWeight.
   *
   * @implemented
   * @param {number} value The raw playing-2D weight.
   */
  set playing2DWeight(value)
  {
    this.SetPlaying2DWeight(value);
  }

  /**
   * Returns the weighted playing-events contribution.
   *
   * @implemented
   * @returns {number} The playing-events weight times the weight multiplier.
   */
  GetPlayingEventsWeight()
  {
    return this.soundPrioritization.GetPlayingEventsWeight();
  }

  /**
   * Sets the raw playing-events weight.
   *
   * @implemented
   * @param {number} value The raw playing-events weight.
   */
  SetPlayingEventsWeight(value)
  {
    this.soundPrioritization.SetPlayingEventsWeight(value);
  }

  /**
   * activeSoundsWeight (MAP_PROPERTY): Carbon's property over GetPlayingEventsWeight/SetPlayingEventsWeight, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:29).
   *
   * @implemented
   * @returns {number} The playing-events weight times the weight multiplier.
   */
  @type.float32
  get activeSoundsWeight()
  {
    return this.GetPlayingEventsWeight();
  }

  /**
   * Sets activeSoundsWeight through SetPlayingEventsWeight.
   *
   * @implemented
   * @param {number} value The raw playing-events weight.
   */
  set activeSoundsWeight(value)
  {
    this.SetPlayingEventsWeight(value);
  }

  /**
   * Returns the weighted vital-sound contribution.
   *
   * @implemented
   * @returns {number} The vital-sound weight times the weight multiplier.
   */
  GetPlayingVitalSoundWeight()
  {
    return this.soundPrioritization.GetPlayingVitalSoundWeight();
  }

  /**
   * Sets the raw vital-sound weight.
   *
   * @implemented
   * @param {number} value The raw vital-sound weight.
   */
  SetPlayingVitalSoundWeight(value)
  {
    this.soundPrioritization.SetPlayingVitalSoundWeight(value);
  }

  /**
   * Returns the weighted range contribution.
   *
   * @implemented
   * @returns {number} The range weight times the weight multiplier.
   */
  GetRangeWeight()
  {
    return this.soundPrioritization.GetRangeWeight();
  }

  /**
   * Sets the raw range weight.
   *
   * @implemented
   * @param {number} value The raw range weight.
   */
  SetRangeWeight(value)
  {
    this.soundPrioritization.SetRangeWeight(value);
  }

  /**
   * rangeWeight (MAP_PROPERTY): Carbon's property over GetRangeWeight/SetRangeWeight, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:30).
   *
   * @implemented
   * @returns {number} The range weight times the weight multiplier.
   */
  @type.float32
  get rangeWeight()
  {
    return this.GetRangeWeight();
  }

  /**
   * Sets rangeWeight through SetRangeWeight.
   *
   * @implemented
   * @param {number} value The raw range weight.
   */
  set rangeWeight(value)
  {
    this.SetRangeWeight(value);
  }

  /**
   * Returns the weighted used-emitter contribution.
   *
   * @implemented
   * @returns {number} The used-emitter weight times the weight multiplier.
   */
  GetUsedEmitterWeight()
  {
    return this.soundPrioritization.GetUsedEmitterWeight();
  }

  /**
   * Sets the raw used-emitter weight.
   *
   * @implemented
   * @param {number} value The raw used-emitter weight.
   */
  SetUsedEmitterWeight(value)
  {
    this.soundPrioritization.SetUsedEmitterWeight(value);
  }

  /**
   * usedEmitterWeight (MAP_PROPERTY): Carbon's property over GetUsedEmitterWeight/SetUsedEmitterWeight, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:31).
   *
   * @implemented
   * @returns {number} The used-emitter weight times the weight multiplier.
   */
  @type.float32
  get usedEmitterWeight()
  {
    return this.GetUsedEmitterWeight();
  }

  /**
   * Sets usedEmitterWeight through SetUsedEmitterWeight.
   *
   * @implemented
   * @param {number} value The raw used-emitter weight.
   */
  set usedEmitterWeight(value)
  {
    this.SetUsedEmitterWeight(value);
  }

  /**
   * Returns the weighted visibility contribution.
   *
   * @implemented
   * @returns {number} The visibility weight times the weight multiplier.
   */
  GetVisibleWeight()
  {
    return this.soundPrioritization.GetVisibleWeight();
  }

  /**
   * Sets the raw visibility weight.
   *
   * @implemented
   * @param {number} value The raw visibility weight.
   */
  SetVisibleWeight(value)
  {
    this.soundPrioritization.SetVisibleWeight(value);
  }

  /**
   * visibleWeight (MAP_PROPERTY): Carbon's property over GetVisibleWeight/SetVisibleWeight, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:33).
   *
   * @implemented
   * @returns {number} The visibility weight times the weight multiplier.
   */
  @type.float32
  get visibleWeight()
  {
    return this.GetVisibleWeight();
  }

  /**
   * Sets visibleWeight through SetVisibleWeight.
   *
   * @implemented
   * @param {number} value The raw visibility weight.
   */
  set visibleWeight(value)
  {
    this.SetVisibleWeight(value);
  }

  /**
   * Returns the weighted waiting-one-shot contribution.
   *
   * @implemented
   * @returns {number} The waiting-one-shot weight times the weight multiplier.
   */
  GetWaitingOneShotWeight()
  {
    return this.soundPrioritization.GetWaitingOneShotWeight();
  }

  /**
   * Sets the raw waiting-one-shot weight.
   *
   * @implemented
   * @param {number} value The raw waiting-one-shot weight.
   */
  SetWaitingOneShotWeight(value)
  {
    this.soundPrioritization.SetWaitingOneShotWeight(value);
  }

  /**
   * waitingOneShotWeight (MAP_PROPERTY): Carbon's property over GetWaitingOneShotWeight/SetWaitingOneShotWeight, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:32).
   *
   * @implemented
   * @returns {number} The waiting-one-shot weight times the weight multiplier.
   */
  @type.float32
  get waitingOneShotWeight()
  {
    return this.GetWaitingOneShotWeight();
  }

  /**
   * Sets waitingOneShotWeight through SetWaitingOneShotWeight.
   *
   * @implemented
   * @param {number} value The raw waiting-one-shot weight.
   */
  set waitingOneShotWeight(value)
  {
    this.SetWaitingOneShotWeight(value);
  }

  /**
   * Returns the global prioritization weight multiplier.
   *
   * @implemented
   * @returns {number} The weight multiplier.
   */
  GetWeightMultiplier()
  {
    return this.soundPrioritization.GetWeightMultiplier();
  }

  /**
   * Sets the global prioritization weight multiplier.
   *
   * @implemented
   * @param {number} value The weight multiplier.
   */
  SetWeightMultiplier(value)
  {
    this.soundPrioritization.SetWeightMultiplier(value);
  }

  /**
   * weightMultiplier (MAP_PROPERTY): Carbon's property over GetWeightMultiplier/SetWeightMultiplier, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:26).
   *
   * @implemented
   * @returns {number} The weight multiplier.
   */
  @type.float32
  get weightMultiplier()
  {
    return this.GetWeightMultiplier();
  }

  /**
   * Sets weightMultiplier through SetWeightMultiplier.
   *
   * @implemented
   * @param {number} value The weight multiplier.
   */
  set weightMultiplier(value)
  {
    this.SetWeightMultiplier(value);
  }

  /**
   * Returns the maximum number of awake audio objects.
   *
   * @implemented
   * @returns {number} The maximum number of awake objects.
   */
  GetMaxAwakeGameObjects()
  {
    return this.soundPrioritization.GetMaxAwakeGameObjects();
  }

  /**
   * Sets the maximum number of awake audio objects.
   *
   * @implemented
   * @param {number} value The maximum number of awake objects.
   */
  SetMaxAwakeGameObjects(value)
  {
    this.soundPrioritization.SetMaxAwakeGameObjects(value);
  }

  /**
   * maxAwakeGameObjects (MAP_PROPERTY): Carbon's property over GetMaxAwakeGameObjects/SetMaxAwakeGameObjects, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudManager_Blue.cpp:25).
   *
   * @implemented
   * @returns {number} The maximum number of awake objects.
   */
  @type.int32
  get maxAwakeGameObjects()
  {
    return this.GetMaxAwakeGameObjects();
  }

  /**
   * Sets maxAwakeGameObjects through SetMaxAwakeGameObjects.
   *
   * @implemented
   * @param {number} value The maximum number of awake objects.
   */
  set maxAwakeGameObjects(value)
  {
    this.SetMaxAwakeGameObjects(value);
  }

  /**
   * Returns the non-reserved awake emitters. Source: AudManager.cpp:1247-1258 (commit c9b986d).
   *
   * @implemented
   * @returns {AudGameObjResource[]} The awake game objects whose IDs are not reserved, in prioritization order.
   */
  GetAwakeAudioEmitters()
  {
    const result = [];

    this.soundPrioritization.ForEachAwakeAudioObject(gameObject =>
    {
      if (!IsReservedGameObjectID(gameObject.GetID()))
      {
        result.push(gameObject);
      }
    });
    return result;
  }

  /**
   * Carbon method StopAll: every prioritized emitter stops everything.
   *
   * @implemented
   */
  StopAll()
  {
    if (this._state !== "uninitialized")
    {
      for (const gameObject of this.soundPrioritization.GetPrioritizedAudioObjects())
      {
        gameObject.StopAll();
      }
    }
  }

  /**
   * Carbon method RegisterGameObject: callback map + prioritization registration.
   *
   * @implemented
   * @carbon
   * @param {number} gameObjID The game object's ID.
   * @param {?AudGameObjResource} gameObject The game object; null registers nothing.
   */
  RegisterGameObject(gameObjID, gameObject)
  {
    if (!gameObject)
    {
      return;
    }
    this._callbackGameObjects.set(gameObjID, gameObject);
    this.soundPrioritization.RegisterGameObject(gameObject);
  }

  /**
   * Carbon method UnregisterGameObject.
   *
   * Carbon's deferred bank queue owns strong AudGameObjResourcePtr entries.
   * Explicit JavaScript release instead purges those entries here.
   *
   * @adapted Carbon keeps deferred emitters alive through strong pointers; CarbonEngineJS explicit release must
   *   prevent a stale post after re-adoption.
   * @carbon
   * @param {number} gameObjID The game object's ID.
   */
  UnregisterGameObject(gameObjID)
  {
    this.soundPrioritization.UnregisterGameObject(gameObjID);
    this._obstructionOcclusion.RemoveEmitter(gameObjID);
    for (const info of this._soundBankInfoMap.values())
    {
      info.waitingEventsAfterLoad = info.waitingEventsAfterLoad.filter(
        ([ emitter ]) => emitter.ID !== gameObjID
      );
    }
    if (this.onGameObjectUnregistered !== null) this.onGameObjectUnregistered(gameObjID);
  }

  /**
   * Carbon method RemoveCallbackGameObject.
   *
   * @implemented
   * @carbon
   * @param {number} gameObjID The game object's ID.
   */
  RemoveCallbackGameObject(gameObjID)
  {
    this._callbackGameObjects.delete(gameObjID);
  }

  /**
   * Carbon method GetAudioEmitter (by game-object id).
   *
   * @implemented
   * @param {number} gameObjID The game object's ID.
   * @returns {?AudGameObjResource} The registered game object, or null.
   */
  GetAudioEmitter(gameObjID)
  {
    return this._callbackGameObjects.get(gameObjID) ?? null;
  }

  /**
   * Carbon method WithCallbackGameObject.
   *
   * @adapted The native locked callback map is synchronous in JavaScript's single-threaded graph runtime.
   * @carbon
   * @param {number} gameObjID The game object's ID.
   * @param {function(AudGameObjResource): void} callback Called with the game object when it is registered.
   * @returns {boolean} True when the game object is registered and the callback ran.
   */
  WithCallbackGameObject(gameObjID, callback)
  {
    const emitter = this._callbackGameObjects.get(gameObjID);
    if (!emitter)
    {
      return false;
    }
    callback(emitter);
    return true;
  }

  /**
   * Carbon debug method GetEventName.
   *
   * @adapted Carbon dereferences a missing emitter in this debug helper; the JavaScript graph returns an empty name
   *   when no emitter is registered.
   * @carbon
   * @param {number} emitterID The game object's ID.
   * @param {number} playingID The playing ID.
   * @returns {string} The full event name, or an empty string when the emitter or the playing ID is unknown.
   */
  GetEventName(emitterID, playingID)
  {
    const emitter = this.GetAudioEmitter(emitterID);
    return emitter ? emitter.GetPlayingEvents().get(playingID) ?? "" : "";
  }

  /**
   * Carbon method GetListener: the fixed-id listener object.
   *
   * @implemented
   * @carbon
   * @returns {?AudGameObjResource} The listener, or null when none is registered.
   */
  GetListener()
  {
    return this.GetAudioEmitter(LISTENER_GAME_OBJ_ID);
  }

  /**
   * Carbon method RegisterParameter: watcher refcount, entry created at 1.
   *
   * @implemented
   * @carbon
   * @param {string} name The global parameter's name.
   */
  RegisterParameter(name)
  {
    if (this._state === "uninitialized")
    {
      return;
    }
    const entry = this._monitoredParameters.get(String(name)) ?? { parameterValue: 0, parameterExists: false, watchers: 0 };
    entry.watchers++;
    this._monitoredParameters.set(String(name), entry);
  }

  /**
   * Carbon method UnregisterParameter: erased when watchers hit 0.
   *
   * @implemented
   * @carbon
   * @param {string} name The global parameter's name.
   */
  UnregisterParameter(name)
  {
    if (this._state === "uninitialized")
    {
      return;
    }
    const entry = this._monitoredParameters.get(String(name));
    if (entry && --entry.watchers === 0)
    {
      this._monitoredParameters.delete(String(name));
    }
  }

  /**
   * Carbon method GetParameterInfo.
   *
   * @implemented
   * @carbon
   * @param {string} name The global parameter's name.
   * @returns {?{parameterValue: number, parameterExists: boolean, watchers: number}} The monitored entry, or null when
   *   the parameter is not registered.
   */
  GetParameterInfo(name)
  {
    return this._monitoredParameters.get(String(name)) ?? null;
  }

  /**
   * Carbon method UpdateMonitoredParameters: refresh every entry from the backend RTPC query.
   *
   * @implemented
   * @carbon
   */
  UpdateMonitoredParameters()
  {
    for (const [name, entry] of this._monitoredParameters)
    {
      const value = AudGameObjResource.backend.GetGlobalRTPCValue(name);
      entry.parameterExists = value !== undefined && value !== null;
      entry.parameterValue = entry.parameterExists ? Number(value) : 0;
    }
  }

  /**
   * Carbon method GetAudioCullingEnabled.
   * Copies the prioritization's flag into `audioCullingEnabled`.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether audio culling is enabled.
   */
  GetAudioCullingEnabled()
  {
    this.audioCullingEnabled = this.soundPrioritization.GetAudioCullingEnabled();
    return this.audioCullingEnabled;
  }

  /**
   * Carbon Blue property getter GetAudioCullingEnabledProperty.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether audio culling is enabled.
   */
  GetAudioCullingEnabledProperty()
  {
    return this.GetAudioCullingEnabled();
  }

  /**
   * Carbon method Process: cull (when enabled+flagged), render, flush the log.
   *
   * @implemented
   * @carbon
   */
  Process()
  {
    if (this._state === "uninitialized")
    {
      return;
    }
    if (this._state === "enabled")
    {
      if (this.soundPrioritization.GetAudioCullingEnabled())
      {
        this.soundPrioritization.CullAudio();
      }
      this._obstructionOcclusion.Update(
        AudGameObjResource.backend,
      );
      AudGameObjResource.backend.RenderAudio();
      // Carbon refreshes monitored values from its end-render callback. The
      // portable backend has no Wwise callback thread, so Process owns the
      // equivalent post-render refresh.
      this.UpdateMonitoredParameters();
    }
    if (this.log)
    {
      this.log.Flush();
    }
  }

  /**
   * Carbon method UpdateSettings.
   *
   * @implemented
   * @param {import("../../generated/audio/AudSettings.js").AudSettings} settings The settings, stored as `settings`;
   *   initialization passes them to the backend.
   */
  UpdateSettings(settings)
  {
    this.settings = settings;
  }

  /**
   * Carbon method DisableAudioCulling: wake all objects, then disable prioritization.
   *
   * @implemented
   */
  DisableAudioCulling()
  {
    for (const object of this.soundPrioritization.GetPrioritizedAudioObjects())
    {
      if (object.IsCulled())
      {
        object.Wake();
      }
    }
    this.soundPrioritization.DisableAudioCulling();
    this.audioCullingEnabled = false;
  }

  /**
   * Carbon method EnableAudioCulling.
   *
   * @implemented
   */
  EnableAudioCulling()
  {
    this.soundPrioritization.EnableAudioCulling();
    this.audioCullingEnabled = true;
  }

  /**
   * Carbon method GetPrioritizedAudioEmitters (AudManager.cpp:1455-1465), exposed as the debug method GetPrioritizedEmitters
   * (AudManager_Blue.cpp:273-278): the game objects in the prioritization system's current order.
   *
   * The caller gets a new array, as Carbon's copied vector gives: SoundPrioritization.GetPrioritizedAudioObjects copies it.
   *
   * @implemented
   * @carbon
   * @returns {AudGameObjResource[]} The registered game objects in their current order.
   */
  GetPrioritizedAudioEmitters()
  {
    return this.soundPrioritization.GetPrioritizedAudioObjects();
  }

  /**
   * Shows every emitter's debug display (AudManager.cpp:1421-1424).
   *
   * @implemented
   * @carbon
   */
  EnableDebugDisplayAllEmitters()
  {
    AudManager.debugDisplayAllEmitters = true;
  }

  /**
   * Stops showing every emitter's debug display (AudManager.cpp:1426-1429).
   *
   * @implemented
   * @carbon
   */
  DisableDebugDisplayAllEmitters()
  {
    AudManager.debugDisplayAllEmitters = false;
  }

  /**
   * Whether every emitter's debug display is shown (AudManager.cpp:1431-1434).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether every emitter's debug display is shown.
   */
  GetDebugDisplayAllEmitters()
  {
    return AudManager.debugDisplayAllEmitters;
  }

  /** Carbon's file global g_debugDisplayAllEmitters (AudManager.cpp), held as a class static. */
  static debugDisplayAllEmitters = false;

  /**
   * Carbon's SoundBankStatus (AudManager.h:29-36), a file-scope enum class held as a class static: a tracked
   * SoundBank's state.
   *
   * @carbon
   */
  static SoundBankStatus = {
    LOADING: 0,
    LOADED: 1,
    UNLOADING: 2,
    UNLOADED: 3,
    NOT_LOADED: 4
  };

  /**
   * Carbon method EnableSpatialAudio (AudManager.cpp:1149): switches Wwise's output to the spatial audio device.
   *
   * @notSupported Web Audio has no Wwise output-device replacement (AK::SoundEngine::ReplaceOutput).
   * @returns {boolean} False.
   */
  EnableSpatialAudio()
  {
    return false;
  }

  /**
   * Carbon method DisableSpatialAudio (AudManager.cpp:1047): switches Wwise's output to the stereo audio device.
   *
   * @notSupported Web Audio has no Wwise output-device replacement (AK::SoundEngine::ReplaceOutput).
   * @returns {boolean} False.
   */
  DisableSpatialAudio()
  {
    return false;
  }

  /**
   * Carbon method SpatialAudioIsSupported (AudManager.cpp:721-724): whether the output device supports spatial audio.
   *
   * @notSupported Web Audio does not report it; Carbon asks Wwise (AK::SoundEngine::GetDeviceSpatialAudioSupport).
   * @returns {boolean} False.
   */
  SpatialAudioIsSupported()
  {
    return false;
  }

  /**
   * Carbon method RegisterAudioDeviceChangeCallback (AudManager.cpp:1310-1314): the callback hears, after each Wwise
   * audio-device change, whether the device supports spatial audio.
   *
   * @notSupported Web Audio reports no Wwise audio-device status or spatial-audio support.
   * @param {*} callback The device-change callback; not stored.
   * @returns {boolean} False.
   */
  RegisterAudioDeviceChangeCallback(callback)
  {
    return false;
  }

  /**
   * Carbon method StartProfilerCapture (AudManager.cpp:1588): starts a Wwise profiler capture to a file.
   *
   * @notSupported there is no Wwise profiler in the browser (AK::SoundEngine::StartProfilerCapture).
   * @returns {boolean} False.
   */
  StartProfilerCapture()
  {
    return false;
  }

  /**
   * Carbon method StopProfilerCapture (AudManager.cpp:1629): stops the Wwise profiler capture.
   *
   * @notSupported there is no Wwise profiler in the browser (AK::SoundEngine::StopProfilerCapture).
   * @returns {boolean} False.
   */
  StopProfilerCapture()
  {
    return false;
  }

  /**
   * Carbon method IsProfilerCapturing (AudManager.cpp:1652-1655): whether a Wwise profiler capture is running.
   *
   * @notSupported there is no Wwise profiler in the browser, so no capture runs.
   * @returns {boolean} False.
   */
  IsProfilerCapturing()
  {
    return false;
  }

  /**
   * Carbon method ResetCullingSettings.
   *
   * @implemented
   */
  ResetCullingSettings()
  {
    this.soundPrioritization.ResetCullingSettings();
  }


  /**
   * Processes audio for the native Audio::Tick registration.
   *
   * Carbon: AudManager::OnTick (audio/src/AudManager.cpp:221-224).
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {*} _cookie Registration cookie; unused.
   * @returns {void}
   * @carbon
   */
  OnTick(_realTime, _simTime, _cookie)
  {
    this.Process();
  }
}
