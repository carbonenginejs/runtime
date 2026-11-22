// Source: audio/src/AudGameObjResource.h + AudGameObjResource.cpp
import { exposure as be } from "#be";
import { blue, BlueOS, IsMatch } from "#blue";
import { CjsWwiseSoundEngineStub } from "../../../global/audio/CjsWwiseSoundEngineStub.js";
// Hand-owned since 2026-07-18 (behavior port); the generator skips this file.
// Verify against audio/AudGameObjResource.json.
//
// Headless semantics = Carbon's null-manager semantics: with no
// AudGameObjResource.manager set, posts take the culled branch (events queue
// on wake / waiting one-shot), RTPC/switch values store-and-return-false, and
// Wake/Cull no-op. The realization layer later supplies `manager` (enabled
// state, bank statuses, prioritization) and `backend` (Wwise-shaped calls)
// via the statics at the bottom.
import { BLUELISTEVENT } from "#consts/blue";
import { IInitialize } from "#exposure/IInitialize";
import { IListNotify } from "#exposure/IListNotify";
import { INotify } from "#exposure/INotify";
import { type } from "#schema";
import { BlueList } from "#exposure/BlueList";
import { AudParameter } from "./AudParameter.js";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { IPrioritizedObject } from "./IPrioritizedObject.js";
import { SoundPrioritization } from "./SoundPrioritization.js";

// Wwise AK_INVALID_PLAYING_ID.
const INVALID_PLAYING_ID = 0;
// Audio2.h:31 WWISE_INIT_POSITION - the FLT_MAX far-away init sentinel.
const WWISE_INIT_POSITION = 3.4028234663852886e38;

/**
 * Whether a position is still Carbon's `WWISE_INIT_POSITION` sentinel, the
 * value every game object starts at until something places it. Carbon compares
 * `GetPosition() != WWISE_INIT_POSITION` directly (AudEventCurve.cpp:59,72).
 *
 * @param {ArrayLike<number>} position Position to test.
 * @returns {boolean} True while the object has never been placed.
 */
export function IsWwiseInitPosition(position)
{
  return position[0] === WWISE_INIT_POSITION
    && position[1] === WWISE_INIT_POSITION
    && position[2] === WWISE_INIT_POSITION;
}

/** Whether a position is a real world placement. Source: Audio2.h:35 IsUsableWorldPosition. */
function IsUsableWorldPosition(position)
{
  const [ x, y, z ] = position;

  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)
    && !(x === WWISE_INIT_POSITION && y === WWISE_INIT_POSITION && z === WWISE_INIT_POSITION);
}
// Audio2.h:20 START_GAME_OBJ_COUNT - ids below are reserved (listener is 4).
let nextEntityID = 5;

function GenerateEntityID()
{
  return nextEntityID++;
}

/** std::chrono::steady_clock::now() (AudGameObjResource.cpp:199), as blue's host milliseconds. */
function NowMs()
{
  return BlueOS.monotonic();
}

/**
 * The base Wwise game object: per-object event, RTPC, switch, placement and
 * culling state. Abstract in Carbon (`BLUE_DEFINE_ABSTRACT`, _Blue.cpp:8):
 * AudEmitter, AudListener, AudUIPlayer and AudMusicPlayer build on it.
 *
 * @abstract
 */
@be.define({
  name: "AudGameObjResource",
  abstract: true,
  // AudGameObjResource.h:22-25: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, IListNotify, INotify, IPrioritizedObject ],
  // AudGameObjResource_Blue.cpp:12-173, in Carbon's order.
  interfaces: [ IInitialize, IListNotify, INotify ],
  members: [
    [ be.ATTR, "ID", be.READ ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.ATTR, "scalingFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "eventPrefix", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cumulativeWeight", be.READ ],
    [ be.ATTR, "isUsed", be.READ ],
    [ be.ATTR, "isVisible", be.READ ],
    [ be.ATTR, "listenerInRange", be.READ ],
    [ be.ATTR, "playing2DSound", be.READ ],
    [ be.ATTR, "playingVitalSound", be.READ ],
    [ be.ATTR, "additionalCullingWeight", be.READ ],
    [ be.ATTR, "distanceFromListener", be.READ ],
    [ be.ATTR, "forceCullingState", be.READ ],
    [ be.ATTR, "eventName", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "position", be.READ ],
    [ be.PROP_RO, "maxAttenuationRadius" ],
    [ be.METHOD, "SetAttenuationScalingFactor", be.WRAP ],
    [ be.METHOD, "SetSwitch", be.WRAP ],
    [ be.METHOD, "SetRTPC", be.WRAP ],
    [ be.METHOD, "SeekOnEventPercent", be.WRAP ],
    [ be.METHOD, "SeekOnEventMs", be.WRAP ],
    [ be.METHOD, "StopAll", be.WRAP ],
    [ be.METHOD, "StopEvent", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "StopSound", be.WRAP ],
    [ be.METHOD, "GetSwitches", be.WRAP ],
    [ be.METHOD, "GetPlayingEvents", be.WRAP ],
    [ be.METHOD, "Cull", be.WRAP ],
    [ be.METHOD, "Wake", be.WRAP ],
    [ be.METHOD, "IsCulled", be.WRAP ],
    [ be.METHOD, "ForceCullingStateChange", be.WRAP ],
    [ be.METHOD, "ReleaseForcedCullingState", be.WRAP ],
    [ be.METHOD, "Mute", be.WRAP ],
    [ be.METHOD, "Unmute", be.WRAP ],
    [ be.METHOD, "IsMuted", be.WRAP ],
    [ be.METHOD, "HasUsableWorldPosition", be.WRAP ]
  ]
})
export class AudGameObjResource
{

  /** m_eventPrefix (std::wstring) [READWRITE, PERSIST] */

  @type.wstring
  eventPrefix = "";

  /** m_additionalCullingWeight (float) [READ] */
  @type.float32
  additionalCullingWeight = 0;

  /** m_ID (AkGameObjectID) [READ] */
  @type.uint64
  ID = null;

  /** m_parameters (PAudParameterVector) [READ, PERSIST] */

  @type.list("AudParameter")
  parameters = new BlueList(AudParameter);

  /** m_name (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.string
  name = "";

  /** m_playingVitalSound (bool) [READ] */
  @type.boolean
  playingVitalSound = false;

  /** m_playing2DSound (bool) [READ] */
  @type.boolean
  playing2DSound = false;

  /** m_listenerInRange (bool) [READ] */
  @type.boolean
  listenerInRange = false;

  /** m_isUsed (bool) [READ] */
  @type.boolean
  isUsed = false;

  /** m_eventName (std::wstring) [READWRITE, PERSIST, NOTIFY] */


  @type.wstring
  eventName = "";

  /** m_cumulativeWeight (float) [READ] */
  @type.float32
  cumulativeWeight = 0;

  /** m_distanceSqFromListener (float) [READ] */
  @type.float32
  distanceFromListener = 0;

  /** m_scalingFactor (float) [READWRITE, PERSIST] */

  @type.float32
  scalingFactor = 1;

  /** m_isVisible (bool) [READ] */
  @type.boolean
  isVisible = false;

  /** m_forceCullingState (bool) [READ] */
  @type.boolean
  forceCullingState = false;

  /**
   * m_position (Vector3) [READ]. Starts at the `WWISE_INIT_POSITION` sentinel
   * (cpp:30,69), so an object nobody has placed reports no usable position.
   */
  @type.vec3
  position = vec3.fromValues(WWISE_INIT_POSITION, WWISE_INIT_POSITION, WWISE_INIT_POSITION);

  /**
   * m_authoredRotation (Quaternion), identity by default (cpp:33). A base
   * member in Carbon; only AudEmitter maps it to Blue, as `rotation`.
   */
  rotation = quat.create();

  // Runtime bookkeeping (C++ protected members) - rebuildable, never serialized.
  /** @carbon */
  _culled = true;

  /** @carbon */
  _muted = false;

  /** @carbon */
  _gameObjRegistered = false;

  /** @carbon */
  _hasReceivedPosition = false;

  /** @carbon */
  _maxAttenuationRadiusSq = 0;

  /** @carbon */
  _playingEvents = new Map();

  /** @carbon */
  _eventsOnWake = new Set();

  /** @carbon */
  _pendingStoppedPlayingIDs = new Set();

  /** @carbon */
  _rtpcValues = new Map();

  /** @carbon */
  _switchValues = new Map();

  _waitingOneShotTime = 0;

  _waitingOneShotName = "";

  _parentFront = vec3.fromValues(0, 0, 1);

  _parentTop = vec3.fromValues(0, 1, 0);

  _effectiveFront = vec3.fromValues(0, 0, 1);

  _effectiveTop = vec3.fromValues(0, 1, 0);

  _candidateFront = vec3.fromValues(0, 0, 1);

  _candidateTop = vec3.fromValues(0, 1, 0);

  _candidateOrientation = {
    front: this._candidateFront,
    top: this._candidateTop
  };

  _normalizedTop = vec3.fromValues(0, 1, 0);

  _cross = vec3.fromValues(-1, 0, 0);

  _normalizedRotation = quat.create();



  // Mirrors Carbon's two ctors: default generates an entity id; the protected
  // (AkGameObjectID) variant takes a fixed id (AudListener passes 4) so the
  // id is correct BEFORE manager registration.
  /** Creates a generated-id game object or Carbon's fixed-id protected variant. */
  constructor(gameObjID)
  {
    this.parameters.SetNotify(this);
    this.ID = gameObjID ?? GenerateEntityID();
    this._waitingOneShotTime = NowMs();
    const manager = AudGameObjResource.manager;
    if (manager)
    {
      if (!manager.audioCullingEnabled)
      {
        this._culled = false;
      }
      manager.RegisterGameObject(this.ID, this);
    }
  }

  /**
   * `IInitialize::Initialize` (cpp:442-453): registers the Wwise object,
   * applies the default parent placement at the current position, and posts
   * `eventName` when one is set. Readers call this after building the object.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */

  Initialize()
  {
    this.RegisterWwiseObject();
    this.SetPlacementFromParent([0, 0, 1], [0, 1, 0], this.position);
    if (this.eventName)
    {
      this.PostEvent(this.eventName);
    }
    return true;
  }

  /**
   * Carbon's `Initialize(name, prefix, position)` overload (cpp:489-495).
   *
   * @adapted renamed because JavaScript has no overloads and readers call the
   *   no-argument `Initialize`. Sets the name, event prefix and position, then
   *   runs `Initialize()`. Like Carbon, it does not mark the position as
   *   received; only `AudEmitter.SetPosition` does.
   * @param {string} name Logical object name.
   * @param {string} prefix Event prefix.
   * @param {ArrayLike<number>} position World position.
   * @carbon
   */

  Initialize__WithParameters(name, prefix, position)
  {
    this.name = name;
    this.eventPrefix = prefix;
    vec3.copy(this.position, position);
    this.Initialize();
  }

  /**
   * Carbon method PostEvent: returns a playing id, or 0 when queued/culled/failed.
   *
   * @implemented
   * @carbon
   */

  PostEvent(eventName, bypassPrefix = false, additionalFlags = 0)
  {
    const repository = AudGameObjResource.staticDataRepository;
    if (!eventName || !repository)
    {
      return INVALID_PLAYING_ID;
    }
    this.isUsed = true;
    let eventUsed = false;
    const fullEventName = PrepareEvent(this.eventPrefix, eventName, bypassPrefix);
    const eventIsVital = repository.EventIsVital(fullEventName);
    let playingID = INVALID_PLAYING_ID;
    const manager = AudGameObjResource.manager;

    if (this._culled || !manager || !manager.enabled)
    {
      this.ApplyEventStopRelationships(fullEventName);
      if (repository.EventIsLoop(fullEventName) || eventIsVital)
      {
        this._eventsOnWake.add(fullEventName);
      }
      else
      {
        this._waitingOneShotTime = NowMs();
        this._waitingOneShotName = fullEventName;
      }
      eventUsed = true;
    }
    else if (this._gameObjRegistered)
    {
      const banks = repository.SoundBanksRequiredForEvent(fullEventName);
      if (!banks.length)
      {
        return INVALID_PLAYING_ID;
      }
      let soundbanksLoaded = true;
      for (const bank of banks)
      {
        const status = manager.GetSoundBankStatus(bank);
        if (status !== "loaded")
        {
          soundbanksLoaded = false;
          if (status === "loading")
          {
            manager.RegisterEventAfterSoundBankLoad(bank, fullEventName, this);
            break;
          }
          return INVALID_PLAYING_ID;
        }
      }
      if (soundbanksLoaded)
      {
        const eventID = repository.GetEventID(fullEventName);
        playingID = AudGameObjResource.backend?.PostEvent(eventID, this.ID, additionalFlags, this, fullEventName) ?? INVALID_PLAYING_ID;
        manager.LogPostEvent(this.ID, playingID, eventID, fullEventName);
        if (playingID !== INVALID_PLAYING_ID)
        {
          this.ApplyEventStopRelationships(fullEventName);
          this._playingEvents.set(playingID, fullEventName);
          eventUsed = true;
        }
      }
    }

    if (eventUsed)
    {
      this.UpdateMaxAttenuationRadiusForEvent(fullEventName);
      if (repository.EventIs2D(fullEventName))
      {
        this.playing2DSound = true;
      }
      if (eventIsVital)
      {
        this.playingVitalSound = true;
      }
    }
    return playingID;
  }

  /**
   * Carbon method StopEvent: stops every playing instance of the (prefixed) event; returns whether any matched.
   *
   * @implemented
   */
  StopEvent(eventName, fadeOutDuration = 1000)
  {
    const fullEventName = PrepareEvent(this.eventPrefix, eventName, false);
    let stopped = false;
    for (const [playingID, playing] of this._playingEvents)
    {
      if (playing === fullEventName)
      {
        this.StopSound(playingID, fadeOutDuration);
        stopped = true;
      }
    }
    return stopped;
  }

  /**
   * Carbon method StopSound: request stop for one playing id (removal happens in EventFinishedCallback).
   *
   * @implemented
   */
  StopSound(playingID, fadeOutDuration = 1000)
  {
    if (AudGameObjResource.manager?.enabled)
    {
      this.MarkPlayingIDStoppedByRequest(playingID);
      this.ExecuteActionOnPlayingID(playingID, "stop", fadeOutDuration);
    }
  }

  /**
   * Carbon method BreakSound: loops stop, one-shots play out.
   *
   * @implemented
   * @carbon
   */

  BreakSound(playingID, fadeOutDuration = 1000)
  {
    if (AudGameObjResource.manager?.enabled)
    {
      this.MarkPlayingIDStoppedByRequest(playingID);
      this.ExecuteActionOnPlayingID(playingID, "break", fadeOutDuration);
    }
  }

  /**
   * Carbon method SeekOnEventPercent: seek a playing event owned by this object.
   *
   * @implemented
   */
  SeekOnEventPercent(playingID, percentToSeek)
  {
    if (!AudGameObjResource.manager?.enabled || !this._playingEvents.has(playingID))
    {
      return false;
    }
    return AudGameObjResource.backend?.SeekOnEventPercent(playingID, percentToSeek) === true;
  }

  /**
   * Carbon method SeekOnEventMs: seek a playing event owned by this object.
   *
   * @implemented
   */
  SeekOnEventMs(playingID, msToSeek)
  {
    if (!AudGameObjResource.manager?.enabled || !this._playingEvents.has(playingID))
    {
      return false;
    }
    return AudGameObjResource.backend?.SeekOnEventMs(playingID, msToSeek) === true;
  }

  /**
   * Carbon method StopAll.
   *
   * @implemented
   */
  StopAll()
  {
    if (AudGameObjResource.manager?.enabled)
    {
      for (const playingID of this._playingEvents.keys())
      {
        this.StopSound(playingID);
      }
    }
  }

  /**
   * Carbon method ExecuteActionOnPlayingID: backend stop/break when the id is tracked.
   *
   * @implemented
   * @carbon
   */

  ExecuteActionOnPlayingID(playingID, action, fadeOutDuration = 1000)
  {
    if (!AudGameObjResource.manager?.enabled || !this._playingEvents.has(playingID))
    {
      return false;
    }
    AudGameObjResource.backend?.ExecuteActionOnPlayingID(action, playingID, fadeOutDuration);
    const actionName = String(action).toLowerCase() === "break" ? "Break" : "Stop";
    AudGameObjResource.manager?.LogExecuteActionOnPlayingID(this.ID, playingID, actionName);
    return true;
  }

  /**
   * Carbon method MarkPlayingIDStoppedByRequest: a stopped loop must not resume on wake.
   *
   * @implemented
   * @carbon
   */

  MarkPlayingIDStoppedByRequest(playingID)
  {
    const playing = this._playingEvents.get(playingID);
    if (playing !== undefined)
    {
      this._pendingStoppedPlayingIDs.add(playingID);
      this._eventsOnWake.delete(playing);
      this.UpdateEventSoundPrioritizationAttributes();
    }
  }

  /**
   * Carbon method EventFinishedCallback: the only place playing entries are removed (backend end-of-event).
   *
   * @implemented
   * @carbon
   */

  EventFinishedCallback(playingID)
  {
    this._pendingStoppedPlayingIDs.delete(playingID);
    this._playingEvents.delete(playingID);
    this.UpdateEventSoundPrioritizationAttributes();
  }

  /**
   * Carbon method SetRTPC: value always stored; true only when live-applied.
   *
   * @implemented
   */
  SetRTPC(rtpcName, rtpcValue)
  {
    this._rtpcValues.set(String(rtpcName), Number(rtpcValue));
    if (!AudGameObjResource.manager?.enabled)
    {
      return false;
    }
    if (this._gameObjRegistered)
    {
      if (AudGameObjResource.backend?.SetRTPCValue(rtpcName, rtpcValue, this.ID) === false)
      {
        return false;
      }
      AudGameObjResource.manager?.LogSetRTPC(this.ID, rtpcName, rtpcValue);
      return true;
    }
    return false;
  }

  /**
   * Carbon method SetSwitch: value always stored; true only when live-applied.
   *
   * @implemented
   */
  SetSwitch(switchGroup, switchState)
  {
    this._switchValues.set(String(switchGroup), String(switchState));
    if (!AudGameObjResource.manager?.enabled)
    {
      return false;
    }
    if (this._gameObjRegistered)
    {
      if (AudGameObjResource.backend?.SetSwitch(switchGroup, switchState, this.ID) === false)
      {
        return false;
      }
      AudGameObjResource.manager?.LogSetSwitch(this.ID, switchGroup, switchState);
      return true;
    }
    return false;
  }

  /**
   * Carbon method Wake: register, restore position/params/attenuation, replay queued events.
   *
   * @implemented
   */
  Wake()
  {
    if (!AudGameObjResource.manager?.enabled || this.forceCullingState || this._muted || !this._hasReceivedPosition)
    {
      return;
    }
    // AudGameObjResource.cpp:641 (commit 2756050): a NaN/infinite position
    // must not wake and register - Carbon culls it. Carbon calls the FREE
    // function on m_position here, not the virtual accessor, so the UI and
    // music players' always-false overrides do not block their wake.
    if (!IsUsableWorldPosition(this.position))
    {
      return;
    }
    this.RegisterWwiseObject();
    this.ApplyEffectivePlacement(this._effectiveFront, this._effectiveTop, this.position);
    this._culled = false;
    if (this._waitingOneShotName && this.listenerInRange)
    {
      this.PostEvent(this._waitingOneShotName, true);
      this._waitingOneShotTime = NowMs();
      this._waitingOneShotName = "";
    }
    for (const [rtpcName, rtpcValue] of this._rtpcValues)
    {
      this.SetRTPC(rtpcName, rtpcValue);
    }
    for (const [switchGroup, switchState] of this._switchValues)
    {
      this.SetSwitch(switchGroup, switchState);
    }
    this.SetAttenuationScalingFactor(this.scalingFactor);
    const queued = [...this._eventsOnWake];
    this._eventsOnWake.clear();
    for (const queuedEvent of queued)
    {
      this.PostEvent(queuedEvent, true);
    }
  }

  /**
   * Carbon method Cull: loops saved to events-on-wake; in-range one-shots break, others stop.
   *
   * @implemented
   */
  Cull()
  {
    if (!AudGameObjResource.manager?.enabled || this.forceCullingState)
    {
      return;
    }
    const repository = AudGameObjResource.staticDataRepository;
    for (const [playingID, playing] of this._playingEvents)
    {
      if (repository?.EventIsLoop(playing))
      {
        if (!this._pendingStoppedPlayingIDs.has(playingID) && this.ExecuteActionOnPlayingID(playingID, "stop", 3000))
        {
          this._eventsOnWake.add(playing);
        }
      }
      else if (this.listenerInRange)
      {
        this.ExecuteActionOnPlayingID(playingID, "break");
      }
      else
      {
        this.ExecuteActionOnPlayingID(playingID, "stop");
      }
    }
    this.UnregisterWwiseObject();
    this._culled = true;
  }

  /**
   * Carbon method IsCulled.
   *
   * @implemented
   */
  IsCulled()
  {
    return this._culled;
  }

  /**
   * Carbon method ForceCullingStateChange: toggle culled state, then hold it forced.
   *
   * @implemented
   */
  ForceCullingStateChange()
  {
    this.forceCullingState = false;
    if (this._culled)
    {
      this.Wake();
    }
    else
    {
      this.Cull();
    }
    this.forceCullingState = true;
  }

  /**
   * Carbon method ReleaseForcedCullingState.
   *
   * @implemented
   */
  ReleaseForcedCullingState()
  {
    this.forceCullingState = false;
  }

  /**
   * Carbon method Mute: muting is forcibly culling.
   *
   * @implemented
   */
  Mute()
  {
    if (this._muted)
    {
      return;
    }
    if (!this._culled)
    {
      this.ForceCullingStateChange();
    }
    this._muted = true;
  }

  /**
   * Carbon method Unmute (cpp:1026-1040), in Carbon's order: the forced wake
   * runs while the object is still muted, so `Wake` returns early and a culled
   * object stays culled until the prioritization system wakes it; the muted
   * flag clears last. Kept as shipped (carbon-known-defects: Unmute order).
   *
   * @implemented
   */
  Unmute()
  {
    if (!this._muted)
    {
      return;
    }
    if (this._culled)
    {
      this.ForceCullingStateChange();
    }
    this.ReleaseForcedCullingState();
    this._muted = false;
  }

  /**
   * Carbon method IsMuted.
   *
   * @implemented
   */
  IsMuted()
  {
    return this._muted;
  }

  /**
   * Forces an orientation to unit-length, mutually perpendicular axes while
   * preserving the supplied front direction.
   *
   * @implemented
   * @carbon
   */

  static Orthonormalize(outFront, outTop, front, top, normalizedTop, cross)
  {
    vec3.normalize(outFront, front);
    vec3.normalize(normalizedTop, top);
    vec3.cross(cross, outFront, normalizedTop);
    vec3.cross(outTop, cross, outFront);
    vec3.normalize(outTop, outTop);
  }

  /**
   * Carbon method SetPlacementFromParent: stores the parent pose, resolves authored rotation, then applies it.
   *
   * @adapted The RH->LH conversion and Wwise SetPosition happen in the backend seam; the
   *   headless graph stores the position.
   * @carbon
   */

  SetPlacementFromParent(front, top, positionValue)
  {
    vec3.copy(this._parentFront, front);
    vec3.copy(this._parentTop, top);
    const orientation = this.GetEffectiveOrientation();
    return this.ApplyEffectivePlacement(orientation.front, orientation.top, positionValue);
  }

  /**
   * Carbon method ApplyEffectivePlacement: corrects, stores, exposes, and pushes the effective pose.
   *
   * @adapted The RH->LH conversion and Wwise call remain in the backend seam; the runtime
   *   owns the effective orientation buffers.
   * @carbon
   */

  ApplyEffectivePlacement(front, top, positionValue)
  {
    AudGameObjResource.Orthonormalize(
      this._effectiveFront,
      this._effectiveTop,
      front,
      top,
      this._normalizedTop,
      this._cross);
    vec3.copy(this.position, positionValue);
    if (AudGameObjResource.manager?.enabled && this._gameObjRegistered)
    {
      AudGameObjResource.backend?.SetPosition(
        this.ID,
        this._effectiveFront,
        this._effectiveTop,
        this.position);
    }
    return 1;
  }

  /**
   * Submits a retained pose to a backend created after placement. A game
   * object's pose reaches the backend through ApplyEffectivePlacement, so the
   * base has nothing to submit; AudListener retains its pose and overrides this.
   *
   * Ours: Carbon's audio backend exists before any placement; browser audio
   * can start after it.
   *
   * @returns {boolean} False: nothing was submitted.
   */
  RealizePlacement()
  {
    return false;
  }

  /**
   * Carbon method HasAuthoredRotation (cpp:415-418): the authored rotation is not identity.
   *
   * @implemented
   * @carbon
   */

  HasAuthoredRotation()
  {
    return this.rotation[0] !== 0
      || this.rotation[1] !== 0
      || this.rotation[2] !== 0
      || this.rotation[3] !== 1;
  }

  /**
   * Carbon method GetEffectiveOrientation: resolves parent axes through authored rotation into owned buffers.
   *
   * @adapted Carbon returns a value struct; CarbonEngineJS returns a stable object backed by
   *   owned buffers to avoid placement-path allocations.
   * @carbon
   */

  GetEffectiveOrientation()
  {
    if (!this.HasAuthoredRotation() || quat.squaredLength(this.rotation) <= 0)
    {
      vec3.copy(this._candidateFront, this._parentFront);
      vec3.copy(this._candidateTop, this._parentTop);
      return this._candidateOrientation;
    }

    quat.normalize(this._normalizedRotation, this.rotation);
    vec3.transformQuat(this._candidateFront, this._parentFront, this._normalizedRotation);
    vec3.transformQuat(this._candidateTop, this._parentTop, this._normalizedRotation);
    return this._candidateOrientation;
  }

  /**
   * Carbon method RefreshPlacementFromRotation.
   *
   * @implemented
   * @carbon
   */

  RefreshPlacementFromRotation()
  {
    const orientation = this.GetEffectiveOrientation();
    return this.ApplyEffectivePlacement(orientation.front, orientation.top, this.position);
  }

  /**
   * Carbon method SetAttenuationScalingFactor: stored only when live-applied (Carbon parity).
   *
   * @implemented
   */
  SetAttenuationScalingFactor(value)
  {
    if (AudGameObjResource.manager?.enabled && this._gameObjRegistered)
    {
      if (AudGameObjResource.backend?.SetScalingFactor(this.ID, value) === false)
      {
        return false;
      }
      this.scalingFactor = value;
      return true;
    }
    return false;
  }

  /**
   * Carbon method SetEventName: replays the event when the name changes.
   *
   * @implemented
   * @carbon
   */

  SetEventName(eventName)
  {
    const changed = this.eventName !== eventName;
    this.eventName = String(eventName ?? "");
    if (changed)
    {
      this.PostEvent(this.eventName);
    }
  }

  /**
   * Carbon method GetEventName.
   *
   * @implemented
   * @carbon
   */

  GetEventName()
  {
    return this.eventName;
  }

  /**
   * Carbon method ApplyEventStopRelationships: purge queued/playing events this event stops.
   *
   * @adapted Carbon relies on Wwise to execute the posted Stop action; the portable backend
   *   executes an installed authored program or falls back to the equivalent metadata stop.
   * @carbon
   */

  ApplyEventStopRelationships(stoppingEventName)
  {
    const repository = AudGameObjResource.staticDataRepository;
    if (!repository)
    {
      return;
    }
    const backendOwnsStop = AudGameObjResource.backend?.HandlesEventStops(stoppingEventName) === true;
    let changed = false;
    const playingIDsToStop = [];
    for (const queued of [...this._eventsOnWake])
    {
      if (repository.EventIsStopped(queued, stoppingEventName))
      {
        this._eventsOnWake.delete(queued);
        changed = true;
      }
    }
    for (const [playingID, playing] of this._playingEvents)
    {
      if (repository.EventIsStopped(playing, stoppingEventName))
      {
        if (!backendOwnsStop)
        {
          this._pendingStoppedPlayingIDs.add(playingID);
          playingIDsToStop.push(playingID);
          changed = true;
        }
      }
    }
    if (!backendOwnsStop)
    {
      for (const playingID of playingIDsToStop)
      {
        this.ExecuteActionOnPlayingID(playingID, "stop", 1000);
      }
    }
    if (changed)
    {
      this.UpdateEventSoundPrioritizationAttributes();
    }
  }

  /**
   * Carbon method RegisterWwiseObject.
   *
   * @implemented
   * @carbon
   */

  RegisterWwiseObject()
  {
    if (AudGameObjResource.manager?.enabled && !this._gameObjRegistered)
    {
      AudGameObjResource.backend?.RegisterGameObj(this.ID, this.name);
      this._gameObjRegistered = true;
    }
  }

  /**
   * Carbon method UnregisterWwiseObject (cpp:134-146): any state but uninitialized.
   *
   * @implemented
   * @carbon
   */

  UnregisterWwiseObject()
  {
    if (AudGameObjResource.manager && AudGameObjResource.manager.GetStateValue() !== 0 && this._gameObjRegistered)
    {
      AudGameObjResource.backend?.UnregisterGameObj(this.ID);
      this._gameObjRegistered = false;
    }
  }

  /**
   * Carbon method UpdateMaxAttenuationRadiusForEvent.
   *
   * @implemented
   * @carbon
   */

  UpdateMaxAttenuationRadiusForEvent(eventName)
  {
    const repository = AudGameObjResource.staticDataRepository;
    if (repository)
    {
      this._maxAttenuationRadiusSq = Math.max(this._maxAttenuationRadiusSq, repository.GetEventRadiusSq(eventName));
    }
  }

  /**
   * Carbon method GetMaxAttenuationRadius: radiusSq scaled by the attenuation scaling factor.
   *
   * Carbon multiplies the squared radius by the factor, so the effective
   * culling radius is `authoredRadius * sqrt(scalingFactor)` while Wwise
   * playback range scales linearly. With a factor above 1 a scaled voice can
   * be culled before its distance curve reaches its endpoint; the quirk is
   * kept as shipped.
   *
   * @implemented
   * @carbon
   */

  GetMaxAttenuationRadius()
  {
    return this._maxAttenuationRadiusSq * this.scalingFactor;
  }

  /**
   * maxAttenuationRadius (MAP_PROPERTY_READONLY): Carbon's property over GetMaxAttenuationRadius, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (audio/src/AudGameObjResource_Blue.cpp:36).
   *
   * @implemented
   */
  @type.float32
  get maxAttenuationRadius()
  {
    return this.GetMaxAttenuationRadius();
  }

  /**
   * Carbon method UpdateEventSoundPrioritizationAttributes (cpp:896-939):
   * recomputes the 2D and vital flags from playing and queued events. The max
   * attenuation radius only GROWS here (through UpdateMaxAttenuationRadiusForEvent)
   * and resets to zero only when nothing plays or waits, as in Carbon.
   *
   * @implemented
   * @carbon
   */

  UpdateEventSoundPrioritizationAttributes()
  {
    const repository = AudGameObjResource.staticDataRepository;
    if (this._playingEvents.size === 0 && this._eventsOnWake.size === 0)
    {
      this._maxAttenuationRadiusSq = 0;
      this.playing2DSound = false;
      this.playingVitalSound = false;
      return;
    }
    if (!repository)
    {
      return;
    }
    let is2D = false;
    let isVital = false;
    for (const collection of [this._playingEvents.values(), this._eventsOnWake.values()])
    {
      for (const playing of collection)
      {
        this.UpdateMaxAttenuationRadiusForEvent(playing);
        is2D = is2D || repository.EventIs2D(playing);
        isVital = isVital || repository.EventIsVital(playing);
      }
    }
    this.playing2DSound = is2D;
    this.playingVitalSound = isVital;
  }

  /**
   * Carbon method CalculateCullingWeight: refresh in-range/one-shot state and store the weight.
   *
   * @adapted Carbon reads complete authored radii and manager property delegates.
   *   CarbonEngineJS reads the manager's SoundPrioritization directly and treats a nonpositive
   *   radius as unknown/unbounded so optional metadata cannot make an event inaudible.
   * @carbon
   */

  CalculateCullingWeight(now = NowMs())
  {
    const prioritization = AudGameObjResource.manager?.soundPrioritization;
    if (!prioritization)
    {
      return;
    }
    if (!this._muted)
    {
      // Carbon AudGameObjResource.cpp:741 compares the squared distance
      // strictly against complete authored metadata. Portable libraries may
      // omit that optional radius; zero therefore means unknown, not silent.
      const maxAttenuationRadius = this.GetMaxAttenuationRadius();
      this.listenerInRange = this.playing2DSound
        || maxAttenuationRadius <= 0
        || this.distanceFromListener < maxAttenuationRadius;
    }
    let waitingOneShotWeight = 0;
    if (this._culled && this._waitingOneShotName)
    {
      if (now - this._waitingOneShotTime > prioritization.GetOneShotWindow())
      {
        this._waitingOneShotTime = now;
        this._waitingOneShotName = "";
      }
      else if (this.listenerInRange)
      {
        waitingOneShotWeight = prioritization.GetWaitingOneShotWeight();
      }
    }
    this.cumulativeWeight = SoundPrioritization.calculateObjectWeight(
      this.distanceFromListener, this._muted, this.listenerInRange, this.isUsed, this.isVisible,
      this.playing2DSound, this.playingVitalSound, this.additionalCullingWeight, this._playingEvents.size,
      waitingOneShotWeight, prioritization.GetUsedEmitterWeight(), prioritization.GetRangeWeight(),
      prioritization.GetPlayingEventsWeight(), prioritization.GetVisibleWeight(),
      prioritization.GetPlaying2DWeight(), prioritization.GetPlayingVitalSoundWeight());
  }

  /**
   * Carbon method GetCullingWeight.
   *
   * @implemented
   * @carbon
   */

  GetCullingWeight()
  {
    return this.cumulativeWeight;
  }

  /**
   * Carbon method GetID.
   *
   * @implemented
   * @carbon
   */

  GetID()
  {
    return this.ID;
  }

  /**
   * Carbon method GetPosition.
   *
   * @implemented
   * @carbon
   */

  GetPosition()
  {
    return this.position;
  }

  /**
   * Carbon method GetFront.
   *
   * @implemented
   * @carbon
   */

  GetFront()
  {
    return this._effectiveFront;
  }

  /**
   * Carbon method GetTop.
   *
   * @implemented
   * @carbon
   */

  GetTop()
  {
    return this._effectiveTop;
  }

  /**
   * Carbon method SetDistanceSqFromListener.
   *
   * @implemented
   * @carbon
   */

  SetDistanceSqFromListener(distanceSq)
  {
    this.distanceFromListener = distanceSq;
  }

  /**
   * Carbon method GetPlayingEvents: copy of playingID -> full event name.
   *
   * @implemented
   */
  GetPlayingEvents()
  {
    return new Map(this._playingEvents);
  }

  /**
   * Carbon method GetSwitches.
   *
   * @implemented
   */
  GetSwitches()
  {
    return this._switchValues;
  }

  /**
   * Queued events replayed on Wake (introspection/test surface).
   *
   * Adapted: CarbonEngineJS-only accessor over private wake-queue state; Carbon exposes no
   * equivalent read.
   */
  GetEventsOnWake()
  {
    return [...this._eventsOnWake];
  }

  /**
   * The pending culled one-shot event name, "" when none.
   *
   * Adapted: CarbonEngineJS-only accessor over private one-shot state; Carbon exposes no
   * equivalent read.
   */
  GetWaitingOneShot()
  {
    return this._waitingOneShotName;
  }

  /**
   * Whether the position is a real world placement: finite on all three
   * components and not Carbon's FLT_MAX WWISE_INIT_POSITION sentinel.
   * Source: audio/src/Audio2.h:35 IsUsableWorldPosition,
   * AudGameObjResource.cpp:1067 (commit 2756050).
   *
   * @implemented
   */
  HasUsableWorldPosition()
  {
    return IsUsableWorldPosition(this.position);
  }

  /**
   * Values settle hook: refresh notified event-name and rotation consequences.
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName)
  {
    if (IsMatch(propertyName, "rotation"))
    {
      this.RefreshPlacementFromRotation();
    }
    if (IsMatch(propertyName, "eventName"))
    {
      this.StopAll();
      if (this.eventName) this.PostEvent(this.eventName);
    }
    return true;
  }

  /**
   * Binds only a newly inserted, non-loading parameter to this object.
   *
   * @adapted Carbon friendship assigning AudParameter::m_ID uses the class-owned
   *   SetGameObjectID seam.
   * @carbon
   */

  OnListModified(event, _key, _key2, value, list = this.parameters)
  {
    if (!(event & BLUELISTEVENT.BELIST_LOADING) && list === this.parameters
      && (event & BLUELISTEVENT.BELIST_EVENTMASK) === BLUELISTEVENT.BELIST_INSERTED)
    {
      value.SetGameObjectID(this.ID);
    }
  }

  /**
   * Carbon PrepareEvent (AudGameObjResource.cpp:610-620): trim the event name
   * and, unless bypassed, prepend this emitter's prefix. The module helper
   * below carries the logic so the two internal call sites (cpp:184, cpp:311
   * equivalents) can use it without an instance.
   *
   * @implemented
   * @carbon
   */

  PrepareEvent(event, bypassPrefix = false)
  {
    return PrepareEvent(this.eventPrefix, event, bypassPrefix);
  }

  // Realization seams (Carbon globals g_audioManager / g_staticDataRepository
  // and the AK:: call surface). Managers remain optional; Blue supplies silent audio.
  static manager = null;

  static staticDataRepository = null;

  /** The Wwise-shaped call surface is the currently installed Blue audio slot. */
  static get backend()
  {
    return blue.audio;
  }

  /** Legacy attachment writes the same slot; detaching restores a fresh silent engine. */
  static set backend(value)
  {
    blue.audio = value ?? new CjsWwiseSoundEngineStub();
  }

}

// C++ AudGameObjResource::PrepareEvent - trim always, prefix only when
// non-empty and not bypassed.
/** Trims an event name and conditionally prepends its game-object prefix. */
export function PrepareEvent(prefix, event, bypassPrefix)
{
  const trimmed = String(event).trim();
  return prefix && !bypassPrefix ? `${prefix}${trimmed}` : trimmed;
}

