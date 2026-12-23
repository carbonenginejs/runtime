import { meta } from "#schema";
// Source: audio/src/AudObstructionOcclusion.h + AudObstructionOcclusion.cpp
// Headless behavior port. The host supplies blockage; this class performs no
// ray casting and leaves the audible obstruction/occlusion law to the backend.

import { BlueOS } from "#blue";
import { LISTENER_GAME_OBJ_ID } from "../SoundPrioritization.js";
import { AudObstructionOcclusionEmitterState } from "./AudObstructionOcclusionEmitterState.js";
import { FadingValue } from "./FadingValue.js";

const DEFAULT_FADE_RATE = 1;

/** std::chrono::steady_clock::now() (AudObstructionOcclusion.cpp:32), as blue's host seconds. */
function NowSeconds()
{
  return BlueOS.monotonic() / 1000;
}


/**
 * Owns Carbon's caller-supplied line-of-sight state and backend delivery.
 *
 * This collaborator is intentionally not exported from the package. Hosts use
 * the Carbon-facing AudManager methods; the installed ICjsWwiseSoundEngine
 * backend realizes the values through SetObjectObstructionAndOcclusion.
 *
 * @carbon
 */
@meta.define("AudObstructionOcclusion")
export class AudObstructionOcclusion
{
  /** @carbon */
  _audioManager = null;

  /** @carbon */
  _emitters = new Map();

  /**
   * m_lastResults (AudObstructionOcclusion.h:163-164): the last sightline pass, emitter id to blocked.
   *
   * @carbon
   * @type {Map<number, boolean>}
   */
  _lastResults = new Map();

  /** @carbon */
  _fadeRate = DEFAULT_FADE_RATE;

  /** @carbon */
  _hasUpdated = false;

  /** @carbon */
  _lastUpdateTime = 0;

  /** @carbon */
  _enabled = true;

  /** Ours: the clock in seconds, given at construction, in place of std::chrono::steady_clock. */
  _now = null;

  /**
   * Creates Carbon's obstruction/occlusion collaborator for one manager.
   *
   * @param {import("../AudManager.js").AudManager} audioManager The owning manager.
   * @param {function(): number} [now=NowSeconds] The clock, in seconds.
   */
  constructor(audioManager, now = NowSeconds)
  {
    this._audioManager = audioManager;
    this._now = now;
  }

  /**
   * Advances every fade and sends changed awake-emitter values (cpp:28-91).
   *
   * @adapted No Wwise in the browser, so values go to the passed backend; the sightline pass (cpp:48) is not ported.
   * @carbon
   * @param {?object} backend The sound-engine backend the values go to, or null.
   */
  Update(backend)
  {
    if (!this._audioManager
      || this._audioManager.GetState() !== "enabled")
    {
      return;
    }

    const now = Number(this._now());
    const deltaSeconds = this._hasUpdated && Number.isFinite(now)
      ? Math.max(0, now - this._lastUpdateTime)
      : 0;

    this._lastUpdateTime = Number.isFinite(now) ? now : NowSeconds();
    this._hasUpdated = true;

    // @notImplemented RunSightlinePass(now) (cpp:48, 143-268): the sightline pass is not ported, so nothing
    // queries AudManager.obstructionQuery and _lastResults stays empty.

    for (const [ emitterID, state ] of this._emitters)
    {
      let culled = false;
      const exists = this._audioManager.WithCallbackGameObject(
        emitterID,
        emitter =>
        {
          culled = emitter.IsCulled();
        },
      );

      if (!exists)
      {
        this._emitters.delete(emitterID);
        continue;
      }

      const obstructionChanged = state.obstruction.Advance(
        deltaSeconds,
        this._fadeRate,
      );
      const occlusionChanged = state.occlusion.Advance(
        deltaSeconds,
        this._fadeRate,
      );

      if (culled)
      {
        state.needsSend = true;
      }
      else if (obstructionChanged || occlusionChanged || state.needsSend)
      {
        state.needsSend = !this._SendToBackend(
          backend,
          emitterID,
          state,
        );
      }

      // The backend already has it as clear, and a culled emitter comes back clear when it wakes, so stop tracking
      // it (cpp:82-87).
      if (state.IsClear() && (!state.needsSend || culled))
      {
        this._emitters.delete(emitterID);
      }
    }
  }

  /**
   * Carbon method SetObstructionOcclusion (cpp:92-128): sets the obstruction and occlusion targets for a registered
   * emitter, jumping to them when the emitter is culled or has no playing voice, so nothing audible fades.
   *
   * @implemented
   * @carbon
   * @param {number} emitterID The emitter's game-object ID.
   * @param {number} obstruction The obstruction target, clamped to 0..1.
   * @param {number} occlusion The occlusion target, clamped to 0..1.
   * @returns {boolean} False when disabled, when the manager is not enabled, or when the emitter is the listener or not
   *   registered; otherwise true.
   */
  SetObstructionOcclusion(emitterID, obstruction, occlusion)
  {
    if (!this._enabled || this._audioManager === null || this._audioManager.GetState() !== "enabled" || emitterID === LISTENER_GAME_OBJ_ID)
    {
      return false;
    }

    // Only emitters that exist are asked whether they are culled or playing.
    let culled = false;
    let playing = false;
    const exists = this._audioManager.WithCallbackGameObject(emitterID, emitter =>
    {
      culled = emitter.IsCulled();
      playing = emitter.HasPlayingVoices();
    });
    if (!exists)
    {
      return false;
    }

    let state = this._emitters.get(emitterID);
    if (state === undefined)
    {
      state = new AudObstructionOcclusionEmitterState();
      this._emitters.set(emitterID, state);
    }
    state.SetTargets(obstruction, occlusion, culled || !playing);
    return true;
  }

  /**
   * Maps caller-supplied blockage to Carbon's acoustics-aware targets.
   *
   * @adapted OcclusionForBlockage (cpp:135-141) is inlined, as the sightline pass that shares it is not ported (cpp:130-133).
   * @carbon
   * @param {number} emitterID The emitter's game-object ID.
   * @param {number} blockage The blockage: the occlusion target, or 0 while spatial-audio geometry is enabled.
   * @returns {boolean} Whether the target was accepted.
   */
  SetEmitterLineOfSightBlockage(emitterID, blockage)
  {
    // Carbon: m_audioManager != nullptr && m_audioManager->GetSpatialAudioGeometryEnabled() (cpp:139).
    const acousticsEnabled = this._audioManager !== null && this._audioManager.GetSpatialAudioGeometryEnabled();

    return this.SetObstructionOcclusion(
      emitterID,
      0,
      acousticsEnabled ? 0 : blockage,
    );
  }

  /**
   * Returns the live, mid-fade occlusion value for one emitter.
   *
   * @implemented
   * @carbon
   * @param {number} emitterID The emitter's game-object ID.
   * @returns {number} The current occlusion, or 0 when the emitter is not tracked.
   */
  GetEmitterOcclusion(emitterID)
  {
    const state = this._emitters.get(emitterID);
    return state === undefined ? 0 : state.occlusion.currentValue;
  }

  /**
   * Carbon method GetLastSightlineResults (cpp:283-287): the last sightline pass, emitter id to blocked. Emitters
   * that were not checked are missing.
   *
   * @implemented
   * @carbon
   * @returns {Map<number, boolean>} The results, held by this object.
   */
  GetLastSightlineResults()
  {
    return this._lastResults;
  }

  /**
   * Drops one emitter immediately when its game object is unregistered.
   *
   * @implemented
   * @carbon
   * @param {number} emitterID The emitter's game-object ID.
   */
  RemoveEmitter(emitterID)
  {
    this._emitters.delete(emitterID);
    this._lastResults.delete(emitterID);
  }

  /**
   * Forgets every emitter and resets the fade clock.
   *
   * @adapted no m_hasRefreshed to clear (cpp:313): it belongs to the sightline pass, which is not ported.
   * @carbon
   */
  Reset()
  {
    this._emitters.clear();
    this._lastResults.clear();
    this._hasUpdated = false;
    this._lastUpdateTime = 0;
  }

  /**
   * Fades every tracked emitter back to clear.
   *
   * @implemented
   * @carbon
   */
  ClearAll()
  {
    this._lastResults.clear();
    for (const state of this._emitters.values())
    {
      state.obstruction.SetTarget(0);
      state.occlusion.SetTarget(0);
    }
  }

  /**
   * Returns whether new caller-supplied targets are accepted.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether new targets are accepted.
   */
  IsEnabled()
  {
    return this._enabled;
  }

  /**
   * Enables target input or fades every existing target to clear.
   *
   * @implemented
   * @carbon
   * @param {boolean} value Whether new targets are accepted.
   */
  SetEnabled(value)
  {
    const enabled = Boolean(value);

    if (this._enabled === enabled)
    {
      return;
    }
    this._enabled = enabled;
    if (!enabled)
    {
      this.ClearAll();
    }
  }

  /**
   * Returns the linear fade speed in value units per second.
   *
   * @implemented
   * @carbon
   * @returns {number} The fade rate in value units per second.
   */
  GetFadeRate()
  {
    return this._fadeRate;
  }

  /**
   * Stores Carbon's nonnegative linear fade speed.
   *
   * @implemented
   * @carbon
   * @param {number} value The fade rate in value units per second; a negative value stores 0.
   */
  SetFadeRate(value)
  {
    this._fadeRate = Math.max(0, Number(value));
  }

  /**
   * Delivers one live value to the installed ICjsWwiseSoundEngine backend, if any.
   *
   * @adapted the passed backend stands in for AK::SoundEngine::SetObjectObstructionAndOcclusion (cpp:290-298).
   * @renamed SendToWwise
   * @carbon
   * @param {?object} backend The sound-engine backend, or null.
   * @param {number} emitterID The emitter's game-object ID.
   * @param {AudObstructionOcclusionEmitterState} state The emitter's fading values.
   * @returns {boolean} False with no backend or when the backend returns false; otherwise true.
   */
  _SendToBackend(backend, emitterID, state)
  {
    if (!backend)
    {
      return false;
    }
    // Runtime-audio backend setters conventionally accept a void return and
    // reserve explicit false for rejection. A rejection retains needsSend so
    // the next Process retries, matching Carbon's failed AKRESULT behavior.
    return backend.SetObjectObstructionAndOcclusion(
      emitterID,
      LISTENER_GAME_OBJ_ID,
      state.obstruction.currentValue,
      state.occlusion.currentValue,
    ) !== false;
  }

  /**
   * Carbon AudObstructionOcclusion::FadingValue (private, AudObstructionOcclusion.h:90-99).
   *
   * @carbon
   */
  static FadingValue = FadingValue;

  /**
   * Carbon AudObstructionOcclusion::EmitterState (private, AudObstructionOcclusion.h:102-109).
   *
   * @carbon
   */
  static EmitterState = AudObstructionOcclusionEmitterState;
}
