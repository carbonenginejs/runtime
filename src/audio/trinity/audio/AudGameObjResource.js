// Source: audio/src/AudGameObjResource.h + AudGameObjResource.cpp
import { exposure as be } from "#be";
import { BlueOS, BlueWeakRef, IsMatch } from "#blue";
import { CjsWwiseSoundEngineStub } from "../../CjsWwiseSoundEngineStub.js";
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
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { INotify } from "#exposure/interfaces/INotify";
import { meta, type } from "#schema";
import * as CcpLog from "#logging";
import { BlueList } from "#exposure/BlueList";
import { AudParameter } from "./AudParameter.js";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { IPrioritizedObject } from "./IPrioritizedObject.js";
import { SoundPrioritization } from "./SoundPrioritization.js";
import { AudManager } from "./AudManager.js";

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
  notOwned: [
    "parentBall"
  ],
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
    [ be.PROP, "parentBall" ],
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
export class AudGameObjResource extends IInitialize
{

  /** m_eventPrefix (std::wstring) [READWRITE, PERSIST] */
  @type.wstring
  eventPrefix = "";

  /** m_additionalCullingWeight (float) [READ] */
  @type.float32
  @meta.ui({
    hidden: true
  })
  additionalCullingWeight = 0;

  /** m_ID (AkGameObjectID) [READ] */
  @type.uint64
  @meta.ui({
    hidden: true
  })
  ID = 0;

  /** m_parameters (PAudParameterVector) [READ, PERSIST] */
  @type.list("AudParameter")
  parameters = new BlueList();

  /** m_name (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.string
  name = "";

  /** m_playingVitalSound (bool) [READ] */
  @type.boolean
  @meta.ui({
    hidden: true
  })
  playingVitalSound = false;

  /** m_playing2DSound (bool) [READ] */
  @type.boolean
  @meta.ui({
    hidden: true
  })
  playing2DSound = false;

  /** m_listenerInRange (bool) [READ] */
  @type.boolean
  @meta.ui({
    hidden: true
  })
  listenerInRange = false;

  /** m_isUsed (bool) [READ] */
  @type.boolean
  @meta.ui({
    hidden: true
  })
  isUsed = false;

  /** m_eventName (std::wstring) [READWRITE, PERSIST, NOTIFY] */


  @type.wstring
  eventName = "";

  /** m_cumulativeWeight (float) [READ] */
  @type.float32
  @meta.ui({
    hidden: true
  })
  cumulativeWeight = 0;

  /** m_distanceSqFromListener (float) [READ] */
  @type.float32
  @meta.ui({
    hidden: true
  })
  distanceFromListener = 0;

  /** m_scalingFactor (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Attenuation Scaling"
  })
  scalingFactor = 1;

  /** m_isVisible (bool) [READ] */
  @type.boolean
  @meta.ui({
    hidden: true
  })
  isVisible = false;

  /** m_forceCullingState (bool) [READ] */
  @type.boolean
  @meta.ui({
    hidden: true
  })
  forceCullingState = false;

  /**
   * m_position (Vector3) [READ]. Starts at the `WWISE_INIT_POSITION` sentinel
   * (cpp:30,69), so an object nobody has placed reports no usable position.
   */
  @type.vec3
  @meta.ui({
    hidden: true
  })
  position = vec3.fromValues(WWISE_INIT_POSITION, WWISE_INIT_POSITION, WWISE_INIT_POSITION);

  /**
   * m_parentBall (BlueWeakRef<IRoot>, h:174-175): the ball this game object is mounted on, held weakly so audio
   * never keeps a ball alive. Blue reads and writes it through the `parentBall` property.
   *
   * @carbon
   */
  @type.object.embed("BlueWeakRef")
  _parentBall = new BlueWeakRef();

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

  /**
   * m_hasPlayingVoices (AudGameObjResource.h:262): set when an event is posted, cleared when the last one finishes.
   * @carbon
   */
  _hasPlayingVoices = false;

  /** @carbon */
  _eventsOnWake = new Set();

  /** @carbon */
  _pendingStoppedPlayingIDs = new Set();

  /** @carbon */
  _rtpcValues = new Map();

  /** @carbon */
  _switchValues = new Map();

  /** m_waitingOneShotInRange.first: when the waiting one-shot was posted. @carbon */
  _waitingOneShotTime = 0;

  /** m_waitingOneShotInRange.second: the one-shot event waiting for the listener to come in range, or empty. @carbon */
  _waitingOneShotName = "";

  /** m_parentOrientation.front (Vector3) @carbon */
  _parentFront = vec3.fromValues(0, 0, 1);

  /** m_parentOrientation.top (Vector3) @carbon */
  _parentTop = vec3.fromValues(0, 1, 0);

  /** m_effectiveOrientation.front (Vector3) @carbon */
  _effectiveFront = vec3.fromValues(0, 0, 1);

  /** m_effectiveOrientation.top (Vector3) @carbon */
  _effectiveTop = vec3.fromValues(0, 1, 0);

  /** Scratch for the orientation's front before it is accepted. */
  _candidateFront = vec3.fromValues(0, 0, 1);

  /** Scratch for the orientation's top before it is accepted. */
  _candidateTop = vec3.fromValues(0, 1, 0);

  /** The candidate front and top as one Orientation record. */
  _candidateOrientation = {
    front: this._candidateFront,
    top: this._candidateTop
  };

  /** Scratch for Orthonormalize's normalized top. */
  _normalizedTop = vec3.fromValues(0, 1, 0);

  /** Scratch for Orthonormalize's cross product. */
  _cross = vec3.fromValues(-1, 0, 0);

  /** Scratch for the normalized authored rotation. */
  _normalizedRotation = quat.create();



  // Mirrors Carbon's two ctors: default generates an entity id; the protected
  // (AkGameObjectID) variant takes a fixed id (AudListener passes 4) so the
  // id is correct BEFORE manager registration.
  /**
   * Creates a generated-id game object or Carbon's fixed-id protected variant. Registers it with the installed manager,
   * unculled when that manager's audio culling is off.
   *
   * @param {number} [gameObjID] A fixed game-object ID; omitted, the next generated ID is used.
   */
  constructor(gameObjID)
  {
    super();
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
   * Leaves the audio manager, then stops this object's sounds and unregisters it from the engine.
   *
   * Carbon: ~AudGameObjResource (audio/src/AudGameObjResource.cpp:106-121).
   * @adapted Carbon cancels the callbacks posted with this object as their cookie (cpp:117); the engine interface cancels
   *   by game object, and every event on this ID is posted with this object as its receiver (PostEvent).
   * @returns {void}
   */
  _Destructor()
  {
    const manager = AudGameObjResource.manager;
    if (manager === null) return;

    manager.RemoveCallbackGameObject(this.ID);
    manager.UnregisterGameObject(this.ID);

    if (manager.GetStateValue() !== 0)
    {
      AudGameObjResource.backend.CancelEventCallbackGameObject(this.ID);
      this.StopAll();
      this.UnregisterWwiseObject();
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
   * @param {string} eventName The event's name.
   * @param {boolean} [bypassPrefix=false] Whether to skip `eventPrefix`.
   * @param {number} [additionalFlags=0] Flags passed to the backend's PostEvent.
   * @returns {number} The playing ID, or 0 when the event was queued, culled or failed.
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
      // Carbon: the switch on CheckSoundBanksForEvent (AudGameObjResource.cpp:254-264).
      const loading = AudGameObjResource._loadingSoundBank;
      switch (this._CheckSoundBanksForEvent(fullEventName, loading))
      {
        case AudGameObjResource.SoundBankReadiness.Loading:
          manager.RegisterEventAfterSoundBankLoad(loading.soundBank, fullEventName, this);
          return INVALID_PLAYING_ID;
        case AudGameObjResource.SoundBankReadiness.Unavailable:
          return INVALID_PLAYING_ID;
        case AudGameObjResource.SoundBankReadiness.Loaded:
          break;
      }
      const eventID = repository.GetEventID(fullEventName);
      playingID = AudGameObjResource.backend.PostEvent(eventID, this.ID, additionalFlags, this, fullEventName);
      manager.LogPostEvent(this.ID, playingID, eventID, fullEventName);
      if (playingID !== INVALID_PLAYING_ID)
      {
        this.ApplyEventStopRelationships(fullEventName);
        this._playingEvents.set(playingID, fullEventName);
        this._hasPlayingVoices = true;
        eventUsed = true;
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
   * @param {string} eventName The event's name, without `eventPrefix`.
   * @param {number} [fadeOutDuration=1000] The fade-out in milliseconds.
   * @returns {boolean} True when any playing instance matched.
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
   * @param {number} playingID The playing ID.
   * @param {number} [fadeOutDuration=1000] The fade-out in milliseconds.
   */
  StopSound(playingID, fadeOutDuration = 1000)
  {
    if (AudGameObjResource.manager !== null && AudGameObjResource.manager.enabled)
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
   * @param {number} playingID The playing ID.
   * @param {number} [fadeOutDuration=1000] The fade-out in milliseconds.
   */
  BreakSound(playingID, fadeOutDuration = 1000)
  {
    if (AudGameObjResource.manager !== null && AudGameObjResource.manager.enabled)
    {
      this.MarkPlayingIDStoppedByRequest(playingID);
      this.ExecuteActionOnPlayingID(playingID, "break", fadeOutDuration);
    }
  }

  /**
   * Carbon method SeekOnEventPercent: seek a playing event owned by this object.
   *
   * @implemented
   * @param {number} playingID The playing ID.
   * @param {number} percentToSeek The position as a fraction of the duration.
   * @returns {boolean} True when the backend's seek returns true; false while not enabled or when this object does not
   *   own the playing ID.
   */
  SeekOnEventPercent(playingID, percentToSeek)
  {
    if (AudGameObjResource.manager === null || !AudGameObjResource.manager.enabled || !this._playingEvents.has(playingID))
    {
      return false;
    }
    return AudGameObjResource.backend.SeekOnEventPercent(playingID, percentToSeek) === true;
  }

  /**
   * Carbon method SeekOnEventMs: seek a playing event owned by this object.
   *
   * @implemented
   * @param {number} playingID The playing ID.
   * @param {number} msToSeek The position in milliseconds.
   * @returns {boolean} True when the backend's seek returns true; false while not enabled or when this object does not
   *   own the playing ID.
   */
  SeekOnEventMs(playingID, msToSeek)
  {
    if (AudGameObjResource.manager === null || !AudGameObjResource.manager.enabled || !this._playingEvents.has(playingID))
    {
      return false;
    }
    return AudGameObjResource.backend.SeekOnEventMs(playingID, msToSeek) === true;
  }

  /**
   * Carbon method StopAll.
   *
   * @implemented
   */
  StopAll()
  {
    if (AudGameObjResource.manager !== null && AudGameObjResource.manager.enabled)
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
   * @param {number} playingID The playing ID.
   * @param {string} action "stop" or "break".
   * @param {number} [fadeOutDuration=1000] The fade-out in milliseconds.
   * @returns {boolean} True when the action was sent; false while not enabled or when this object does not own the
   *   playing ID.
   */
  ExecuteActionOnPlayingID(playingID, action, fadeOutDuration = 1000)
  {
    if (AudGameObjResource.manager === null || !AudGameObjResource.manager.enabled || !this._playingEvents.has(playingID))
    {
      return false;
    }
    AudGameObjResource.backend.ExecuteActionOnPlayingID(action, playingID, fadeOutDuration);
    const actionName = String(action).toLowerCase() === "break" ? "Break" : "Stop";
    AudGameObjResource.manager.LogExecuteActionOnPlayingID(this.ID, playingID, actionName);
    return true;
  }

  /**
   * Carbon method MarkPlayingIDStoppedByRequest: a stopped loop must not resume on wake.
   *
   * @implemented
   * @carbon
   * @param {number} playingID The playing ID.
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
   * @param {number} playingID The finished event's playing ID.
   */
  EventFinishedCallback(playingID)
  {
    this._pendingStoppedPlayingIDs.delete(playingID);
    this._playingEvents.delete(playingID);
    this._hasPlayingVoices = this._playingEvents.size !== 0;
    this.UpdateEventSoundPrioritizationAttributes();
  }

  /**
   * Carbon method HasPlayingVoices (cpp:443-446): whether an event posted here is still playing.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether a posted event has not finished.
   */
  HasPlayingVoices()
  {
    return this._hasPlayingVoices;
  }

  /**
   * Carbon method SetRTPC: value always stored; true only when live-applied.
   *
   * @implemented
   * @param {string} rtpcName The parameter's name.
   * @param {number} rtpcValue The new value.
   * @returns {boolean} True when the value was applied on the backend.
   */
  SetRTPC(rtpcName, rtpcValue)
  {
    this._rtpcValues.set(String(rtpcName), Number(rtpcValue));
    if (AudGameObjResource.manager === null || !AudGameObjResource.manager.enabled)
    {
      return false;
    }
    if (this._gameObjRegistered)
    {
      if (AudGameObjResource.backend.SetRTPCValue(rtpcName, rtpcValue, this.ID) === false)
      {
        return false;
      }
      AudGameObjResource.manager.LogSetRTPC(this.ID, rtpcName, rtpcValue);
      return true;
    }
    return false;
  }

  /**
   * Carbon method SetSwitch: value always stored; true only when live-applied.
   *
   * @implemented
   * @param {string} switchGroup The switch group's name.
   * @param {string} switchState The switch state's name.
   * @returns {boolean} True when the switch was applied on the backend.
   */
  SetSwitch(switchGroup, switchState)
  {
    this._switchValues.set(String(switchGroup), String(switchState));
    if (AudGameObjResource.manager === null || !AudGameObjResource.manager.enabled)
    {
      return false;
    }
    if (this._gameObjRegistered)
    {
      if (AudGameObjResource.backend.SetSwitch(switchGroup, switchState, this.ID) === false)
      {
        return false;
      }
      AudGameObjResource.manager.LogSetSwitch(this.ID, switchGroup, switchState);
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
    if (AudGameObjResource.manager === null || !AudGameObjResource.manager.enabled
      || this.forceCullingState || this._muted || !this._hasReceivedPosition)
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
    if (AudGameObjResource.manager === null || !AudGameObjResource.manager.enabled || this.forceCullingState)
    {
      return;
    }
    const repository = AudGameObjResource.staticDataRepository;
    for (const [playingID, playing] of this._playingEvents)
    {
      if (repository.EventIsLoop(playing))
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
   * @returns {boolean} Whether the object is culled.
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
   * Carbon method Unmute (cpp:1243-1257): wakes a culled object and hands it back to the prioritization system.
   *
   * Fix (AudGameObjResource.cpp:1243-1257, Wake :841-844; Carbon known defect CE-384): Carbon runs the forced wake while
   * the object is still muted, so `Wake` returns early and a culled object stays silent until the prioritization
   * system wakes it. Here the muted flag clears first, so the wake takes.
   *
   * @adapted fixes CE-384 (the muted flag clears before the forced wake)
   */
  Unmute()
  {
    if (!this._muted)
    {
      return;
    }
    this._muted = false;
    if (this._culled)
    {
      this.ForceCullingStateChange();
    }
    this.ReleaseForcedCullingState();
  }

  /**
   * Carbon method IsMuted.
   *
   * @implemented
   * @returns {boolean} Whether the object is muted.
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
   * @param {Float32Array} outFront Receives the normalized front.
   * @param {Float32Array} outTop Receives the top, made perpendicular to the front and normalized.
   * @param {ArrayLike<number>} front The front direction.
   * @param {ArrayLike<number>} top The top direction.
   * @param {Float32Array} normalizedTop Scratch for the normalized top.
   * @param {Float32Array} cross Scratch for the cross product.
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
   * @param {ArrayLike<number>} front The parent's front direction.
   * @param {ArrayLike<number>} top The parent's top direction.
   * @param {ArrayLike<number>} positionValue The world position.
   * @returns {number} The ApplyEffectivePlacement result, 1.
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
   * @param {ArrayLike<number>} front The front direction.
   * @param {ArrayLike<number>} top The top direction.
   * @param {ArrayLike<number>} positionValue The world position, copied into `position`.
   * @returns {number} 1.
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
    if (AudGameObjResource.manager !== null && AudGameObjResource.manager.enabled && this._gameObjRegistered)
    {
      AudGameObjResource.backend.SetPosition(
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
   * @returns {boolean} True when `rotation` is not the identity quaternion.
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
   * @returns {{front: Float32Array, top: Float32Array}} The orientation, backed by this object's scratch buffers.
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
   * @returns {number} The ApplyEffectivePlacement result, 1.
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
   * @param {number} value The scaling factor.
   * @returns {boolean} True when the backend applied the factor and it was stored in `scalingFactor`.
   */
  SetAttenuationScalingFactor(value)
  {
    if (AudGameObjResource.manager !== null && AudGameObjResource.manager.enabled && this._gameObjRegistered)
    {
      if (AudGameObjResource.backend.SetScalingFactor(this.ID, value) === false)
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
   * @param {string} eventName The event's name.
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
   * @returns {string} The event's name.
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
   * @param {string} stoppingEventName The full name of the event that stops others.
   */
  ApplyEventStopRelationships(stoppingEventName)
  {
    const repository = AudGameObjResource.staticDataRepository;
    if (!repository)
    {
      return;
    }
    const backendOwnsStop = AudGameObjResource.backend.HandlesEventStops(stoppingEventName) === true;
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
    if (AudGameObjResource.manager !== null && AudGameObjResource.manager.enabled && !this._gameObjRegistered)
    {
      AudGameObjResource.backend.RegisterGameObj(this.ID, this.name);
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
      AudGameObjResource.backend.UnregisterGameObj(this.ID);
      this._gameObjRegistered = false;
    }
  }

  /**
   * Carbon method UpdateMaxAttenuationRadiusForEvent.
   *
   * @implemented
   * @carbon
   * @param {string} eventName The full event name whose squared radius can raise the maximum.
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
   * Carbon method GetMaxAttenuationRadius (AudGameObjResource.cpp:1172-1176): the largest squared event radius,
   * scaled by the square of the attenuation scaling factor, as the factor scales distance.
   *
   * @implemented
   * @carbon
   * @returns {number} The largest squared event radius times the scaling factor squared.
   */
  GetMaxAttenuationRadius()
  {
    return this._maxAttenuationRadiusSq * this.scalingFactor * this.scalingFactor;
  }

  /**
   * maxAttenuationRadius (MAP_PROPERTY_READONLY): Carbon's property over GetMaxAttenuationRadius, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (audio/src/AudGameObjResource_Blue.cpp:37-41).
   *
   * @implemented
   * @returns {number} The largest squared event radius times the scaling factor squared.
   */
  @type.float32
  @meta.ui({
    group: "Attenuation Scaling"
  })
  get maxAttenuationRadius()
  {
    return this.GetMaxAttenuationRadius();
  }

  /**
   * Carbon method SetParentBall (cpp:364-371): sets the ball this game object is mounted on. Trinity calls it every
   * frame, so the weak reference is only reassigned when the ball changed.
   *
   * The sightline query that reads the ball (AudObstructionOcclusion.cpp:204) is not ported; see
   * AudObstructionOcclusion#Update.
   *
   * @implemented
   * @carbon
   * @param {?object} ball The ball, or null when the game object is free.
   * @returns {void}
   */
  SetParentBall(ball)
  {
    if (this._parentBall.Get() !== ball)
    {
      this._parentBall.Assign(ball);
    }
  }

  /**
   * Carbon method GetParentBall (cpp:373-376): the ball this game object is mounted on, or null when it is free or
   * the ball has gone away.
   *
   * @implemented
   * @carbon
   * @returns {?object} The ball, or null.
   */
  GetParentBall()
  {
    return this._parentBall.Get();
  }

  /**
   * parentBall (MAP_PROPERTY): Carbon's property over GetParentBall/SetParentBall, which the macro calls.
   * Carbon: MAP_PROPERTY (audio/src/AudGameObjResource_Blue.cpp:35).
   *
   * @implemented
   * @returns {?object} The ball, or null.
   */
  @type.object.ref("IRoot")
  @meta.ui({
    hidden: true
  })
  get parentBall()
  {
    return this.GetParentBall();
  }

  /**
   * Sets parentBall through SetParentBall.
   *
   * @implemented
   * @param {?object} value The ball, or null when the game object is free.
   */
  set parentBall(value)
  {
    this.SetParentBall(value);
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
   * @param {number} [now=NowMs()] The current time in monotonic milliseconds.
   */
  CalculateCullingWeight(now = NowMs())
  {
    const prioritization = AudGameObjResource.manager.soundPrioritization;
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
   * @returns {number} The last calculated culling weight.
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
   * @returns {number} The game-object ID.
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
   * @returns {Float32Array} The world position, held by this object.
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
   * @returns {Float32Array} The effective front, held by this object.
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
   * @returns {Float32Array} The effective top, held by this object.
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
   * @param {number} distanceSq The squared distance to the listener, stored as `distanceFromListener`.
   */
  SetDistanceSqFromListener(distanceSq)
  {
    this.distanceFromListener = distanceSq;
  }

  /**
   * Carbon method GetPlayingEvents: copy of playingID -> full event name.
   *
   * @implemented
   * @returns {Map<number, string>} A copy of the playing ID to full event name map.
   */
  GetPlayingEvents()
  {
    return new Map(this._playingEvents);
  }

  /**
   * Carbon method GetSwitches.
   *
   * @implemented
   * @returns {Map<string, string>} The stored switch group to state map, held by this object.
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
   *
   * @returns {string[]} The queued full event names.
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
   *
   * @returns {string} The waiting one-shot event name, or an empty string.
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
   * @returns {boolean} Whether `position` is a usable world position.
   */
  HasUsableWorldPosition()
  {
    return IsUsableWorldPosition(this.position);
  }

  /**
   * Values settle hook: refresh notified event-name and rotation consequences.
   *
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @carbon
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   */
  _OnNotifyMember(propertyName)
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
   * @param {number} event A `BLUELISTEVENT` value.
   * @param {number} _key The index acted on; unused.
   * @param {number} _key2 The second index; unused.
   * @param {AudParameter} value The item inserted, removed or moved.
   * @param {BlueList} [list=this.parameters] The list that changed.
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
   * @param {string} event The event's name.
   * @param {boolean} [bypassPrefix=false] Whether to skip `eventPrefix`.
   * @returns {string} The trimmed name, prefixed unless bypassed or the prefix is empty.
   */
  PrepareEvent(event, bypassPrefix = false)
  {
    return PrepareEvent(this.eventPrefix, event, bypassPrefix);
  }

  /**
   * Whether every SoundBank an event needs is loaded; when one is still loading, it is named in `loading`. Logs why
   * when the event cannot be played at all.
   *
   * Carbon: AudGameObjResource::CheckSoundBanksForEvent (AudGameObjResource.cpp:328-352)
   *
   * @adapted Carbon writes the loading bank to a std::wstring& out-parameter; here it is `loading.soundBank`.
   * @param {string} fullEventName The event, prefixed.
   * @param {{ soundBank: string }} loading Receives the bank still loading.
   * @returns {number} A `SoundBankReadiness` value.
   * @carbon
   */
  _CheckSoundBanksForEvent(fullEventName, loading)
  {
    const eventSoundBanks = AudGameObjResource.staticDataRepository.SoundBanksRequiredForEvent(fullEventName);
    if (!eventSoundBanks.length)
    {
      CcpLog.CCP_LOGERR("Wwise event %s failed to send because it does not exist in any SoundBanks.", fullEventName);
      return AudGameObjResource.SoundBankReadiness.Unavailable;
    }

    for (const soundBank of eventSoundBanks)
    {
      const status = AudGameObjResource.manager.GetSoundBankStatus(soundBank);
      if (status === AudManager.SoundBankStatus.LOADING)
      {
        loading.soundBank = soundBank;
        return AudGameObjResource.SoundBankReadiness.Loading;
      }
      if (status !== AudManager.SoundBankStatus.LOADED)
      {
        CcpLog.CCP_LOGERR("Wwise event %s will not be sent to Wwise because SoundBank %s is currently not loaded.", fullEventName, soundBank);
        return AudGameObjResource.SoundBankReadiness.Unavailable;
      }
    }
    return AudGameObjResource.SoundBankReadiness.Loaded;
  }

  /**
   * Carbon's private `SoundBankReadiness` (AudGameObjResource.h:271): whether the SoundBanks an event needs are
   * loaded, one is still loading, or the event cannot be played.
   *
   * @carbon
   */
  static SoundBankReadiness = {
    Loaded: 0,
    Loading: 1,
    Unavailable: 2
  };

  /** PostEvent's out-record for _CheckSoundBanksForEvent's loading bank. */
  static _loadingSoundBank = { soundBank: "" };

  /** Carbon's global g_audioManager (AudManager.h:494), held as a class static; null until the audio system installs one. */
  static manager = null;

  /** Carbon's global g_staticDataRepository (AudStaticDataRepository.h:105), held as a class static, or null. */
  static staticDataRepository = null;

  /**
   * Audio's sound-engine slot: the Wwise-shaped call surface (Carbon's AK:: calls). It holds the silent
   * stub until CjsAudioSystem installs the playback engine, and the stub again when that system detaches.
   */
  static backend = new CjsWwiseSoundEngineStub();

}

// C++ AudGameObjResource::PrepareEvent - trim always, prefix only when
// non-empty and not bypassed.
/**
 * Trims an event name and conditionally prepends its game-object prefix.
 *
 * @param {string} prefix The game object's event prefix.
 * @param {string} event The event's name.
 * @param {boolean} bypassPrefix Whether to skip the prefix.
 * @returns {string} The trimmed name, prefixed when the prefix is not empty and not bypassed.
 */
export function PrepareEvent(prefix, event, bypassPrefix)
{
  const trimmed = String(event).trim();
  return prefix && !bypassPrefix ? `${prefix}${trimmed}` : trimmed;
}

