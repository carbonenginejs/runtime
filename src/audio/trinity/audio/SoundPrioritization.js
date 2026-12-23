// Source: audio/src/SoundPrioritization.h + SoundPrioritization.cpp (not Blue-exposed; pure logic port)
// Hand-owned since 2026-07-18; the generator skips this file.
import { meta } from "#schema";

// Audio2.h:19 - the listener's fixed game-object id.
export const LISTENER_GAME_OBJ_ID = 4;
// Audio2.h:21 - ids below this are reserved (UI 2, music 3, listener 4).
export const START_GAME_OBJ_COUNT = 5;

/**
 * Returns whether an id belongs to a reserved built-in game object. Source: Audio2.h:24.
 *
 * @param {number} id The game-object ID.
 * @returns {boolean} True when the ID is below START_GAME_OBJ_COUNT.
 */
export function IsReservedGameObjectID(id)
{
  return id < START_GAME_OBJ_COUNT;
}
const FLOAT_MAX = 3.4028234663852886e38;

function DefaultSettings()
{
  return {
    maxAwakeGameObjects: 75,
    oneShotWindow: 50,
    weightMultiplier: 10000000,
    playingVitalSoundWeight: FLOAT_MAX,
    playing2DWeight: 999,
    rangeWeight: 400,
    activeSoundsWeight: 200,
    waitingOneShotWeight: 100,
    visibleWeight: 100,
    usedEmitterWeight: 50
  };
}

/**
 * Ranks audio game objects by weight and keeps the configured highest-priority set awake.
 *
 * @carbon
 */
@meta.define("SoundPrioritization")
export class SoundPrioritization
{

  /** @carbon */
  _settings = DefaultSettings();

  /** @carbon */
  _gameObjects = [];

  /** @carbon */
  _listener = null;

  /** m_audioCullingEnabled (bool) @carbon */
  _audioCullingEnabled = true;

  /**
   * Carbon method RegisterGameObject: listener recognized by its fixed id.
   *
   * @implemented
   * @carbon
   * @param {?import("./IPrioritizedObject.js").IPrioritizedObject} object The object to rank; null registers nothing.
   */
  RegisterGameObject(object)
  {
    if (!object)
    {
      return;
    }
    this._gameObjects.push(object);
    if (object.GetID() === LISTENER_GAME_OBJ_ID)
    {
      this._listener = object;
    }
  }

  /**
   * Carbon method UnregisterGameObject (by id).
   *
   * @implemented
   * @carbon
   * @param {number} objectID The object's ID.
   */
  UnregisterGameObject(objectID)
  {
    if (this._listener && this._listener.GetID() === objectID)
    {
      this._listener = null;
    }
    this._gameObjects = this._gameObjects.filter(object => object.GetID() !== objectID);
  }

  // Carbon quirk preserved: the strict `>` keeps maxAwakeGameObjects + 1
  // objects awake (SoundPrioritization.cpp:146-171). Do not "fix".
  /**
   * Carbon method CullAudio: distance + weight every object, sort ascending, wake the top set.
   *
   * @implemented
   * @carbon
   * @param {number} [now] The current time in monotonic milliseconds, passed to each object's CalculateCullingWeight.
   */
  CullAudio(now)
  {
    if (!this._audioCullingEnabled || !this._gameObjects.length || !this._listener)
    {
      return;
    }
    const listenerPosition = this._listener.GetPosition();
    for (const gameObject of this._gameObjects)
    {
      if (gameObject !== this._listener)
      {
        const objectPosition = gameObject.GetPosition();
        const dx = objectPosition[0] - listenerPosition[0];
        const dy = objectPosition[1] - listenerPosition[1];
        const dz = objectPosition[2] - listenerPosition[2];
        gameObject.SetDistanceSqFromListener(dx * dx + dy * dy + dz * dz);
      }
      gameObject.CalculateCullingWeight(now);
    }
    this._gameObjects.sort((a, b) => a.GetCullingWeight() - b.GetCullingWeight());
    let numAwake = 0;
    for (const gameObject of this._gameObjects)
    {
      if (numAwake > this._settings.maxAwakeGameObjects)
      {
        if (!gameObject.IsCulled())
        {
          gameObject.Cull();
        }
      }
      else
      {
        if (gameObject.IsCulled())
        {
          gameObject.Wake();
        }
        numAwake++;
      }
    }
  }

  /**
   * Carbon method ResetCullingSettings: restore constructor defaults.
   *
   * @implemented
   * @carbon
   */
  ResetCullingSettings()
  {
    this._settings = DefaultSettings();
  }

  /**
   * Carbon method GetAudioCullingEnabled.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Whether audio culling is enabled.
   */
  GetAudioCullingEnabled()
  {
    return this._audioCullingEnabled;
  }

  /**
   * Carbon method SetAudioCullingEnabled.
   *
   * @implemented
   * @param {boolean} enabled Whether audio culling is enabled.
   */
  SetAudioCullingEnabled(enabled)
  {
    this._audioCullingEnabled = !!enabled;
  }

  /**
   * Carbon method EnableAudioCulling.
   *
   * @implemented
   * @carbon
   */
  EnableAudioCulling()
  {
    this._audioCullingEnabled = true;
  }

  /**
   * Wakes every culled registered object before disabling prioritization.
   * Carbon DisableAudioCulling (SoundPrioritization.cpp:180-194).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  DisableAudioCulling()
  {
    for (const object of this._gameObjects)
    {
      if (object.IsCulled())
      {
        object.Wake();
      }
    }
    this._audioCullingEnabled = false;
  }

  // Carbon asymmetry preserved: weight getters return weightMultiplier x the
  // stored raw field; setters store raw (SoundPrioritization.cpp:228-296).
  /**
   * Carbon method GetMaxAwakeGameObjects (plain, no multiply).
   *
   * @implemented
   * @carbon
   * @returns {number} The maximum number of awake objects.
   */
  GetMaxAwakeGameObjects()
  {
    return this._settings.maxAwakeGameObjects;
  }

  /**
   * Carbon method SetMaxAwakeGameObjects.
   *
   * @implemented
   * @carbon
   * @param {number} value The maximum number of awake objects.
   */
  SetMaxAwakeGameObjects(value)
  {
    this._settings.maxAwakeGameObjects = value;
  }

  /**
   * Carbon method GetOneShotWindow (ms, plain).
   *
   * @implemented
   * @carbon
   * @returns {number} The one-shot window in milliseconds.
   */
  GetOneShotWindow()
  {
    return this._settings.oneShotWindow;
  }

  /**
   * Carbon method SetOneShotWindow.
   *
   * @implemented
   * @carbon
   * @param {number} value The one-shot window in milliseconds.
   */
  SetOneShotWindow(value)
  {
    this._settings.oneShotWindow = value;
  }

  /**
   * Carbon method GetWeightMultiplier (plain).
   *
   * @implemented
   * @carbon
   * @returns {number} The weight multiplier.
   */
  GetWeightMultiplier()
  {
    return this._settings.weightMultiplier;
  }

  /**
   * Carbon method SetWeightMultiplier.
   *
   * @implemented
   * @carbon
   * @param {number} value The weight multiplier.
   */
  SetWeightMultiplier(value)
  {
    this._settings.weightMultiplier = value;
  }

  /**
   * Carbon method GetPlayingVitalSoundWeight (multiplied).
   *
   * @implemented
   * @carbon
   * @returns {number} The vital-sound weight times the weight multiplier.
   */
  GetPlayingVitalSoundWeight()
  {
    return this._settings.weightMultiplier * this._settings.playingVitalSoundWeight;
  }

  /**
   * Carbon method SetPlayingVitalSoundWeight (raw).
   *
   * @implemented
   * @carbon
   * @param {number} value The raw vital-sound weight.
   */
  SetPlayingVitalSoundWeight(value)
  {
    this._settings.playingVitalSoundWeight = value;
  }

  /**
   * Carbon method GetPlaying2DWeight (multiplied).
   *
   * @implemented
   * @carbon
   * @returns {number} The playing-2D weight times the weight multiplier.
   */
  GetPlaying2DWeight()
  {
    return this._settings.weightMultiplier * this._settings.playing2DWeight;
  }

  /**
   * Carbon method SetPlaying2DWeight (raw).
   *
   * @implemented
   * @carbon
   * @param {number} value The raw playing-2D weight.
   */
  SetPlaying2DWeight(value)
  {
    this._settings.playing2DWeight = value;
  }

  /**
   * Carbon method GetRangeWeight (multiplied).
   *
   * @implemented
   * @carbon
   * @returns {number} The range weight times the weight multiplier.
   */
  GetRangeWeight()
  {
    return this._settings.weightMultiplier * this._settings.rangeWeight;
  }

  /**
   * Carbon method SetRangeWeight (raw).
   *
   * @implemented
   * @carbon
   * @param {number} value The raw range weight.
   */
  SetRangeWeight(value)
  {
    this._settings.rangeWeight = value;
  }

  /**
   * Carbon method GetPlayingEventsWeight (multiplied activeSoundsWeight).
   *
   * @implemented
   * @carbon
   * @returns {number} The playing-events weight times the weight multiplier.
   */
  GetPlayingEventsWeight()
  {
    return this._settings.weightMultiplier * this._settings.activeSoundsWeight;
  }

  /**
   * Carbon method SetPlayingEventsWeight (raw).
   *
   * @implemented
   * @carbon
   * @param {number} value The raw playing-events weight.
   */
  SetPlayingEventsWeight(value)
  {
    this._settings.activeSoundsWeight = value;
  }

  /**
   * Carbon method GetWaitingOneShotWeight (multiplied).
   *
   * @implemented
   * @carbon
   * @returns {number} The waiting-one-shot weight times the weight multiplier.
   */
  GetWaitingOneShotWeight()
  {
    return this._settings.weightMultiplier * this._settings.waitingOneShotWeight;
  }

  /**
   * Carbon method SetWaitingOneShotWeight (raw).
   *
   * @implemented
   * @carbon
   * @param {number} value The raw waiting-one-shot weight.
   */
  SetWaitingOneShotWeight(value)
  {
    this._settings.waitingOneShotWeight = value;
  }

  /**
   * Carbon method GetVisibleWeight (multiplied).
   *
   * @implemented
   * @carbon
   * @returns {number} The visibility weight times the weight multiplier.
   */
  GetVisibleWeight()
  {
    return this._settings.weightMultiplier * this._settings.visibleWeight;
  }

  /**
   * Carbon method SetVisibleWeight (raw).
   *
   * @implemented
   * @carbon
   * @param {number} value The raw visibility weight.
   */
  SetVisibleWeight(value)
  {
    this._settings.visibleWeight = value;
  }

  /**
   * Carbon method GetUsedEmitterWeight (multiplied).
   *
   * @implemented
   * @carbon
   * @returns {number} The used-emitter weight times the weight multiplier.
   */
  GetUsedEmitterWeight()
  {
    return this._settings.weightMultiplier * this._settings.usedEmitterWeight;
  }

  /**
   * Carbon method SetUsedEmitterWeight (raw).
   *
   * @implemented
   * @carbon
   * @param {number} value The raw used-emitter weight.
   */
  SetUsedEmitterWeight(value)
  {
    this._settings.usedEmitterWeight = value;
  }

  /**
   * Carbon method GetPrioritizedAudioObjects: defensive current-order snapshot.
   *
   * @adapted Carbon returns a const vector reference; CarbonEngineJS returns a defensive
   *   array.
   * @carbon
   * @returns {Array<import("./IPrioritizedObject.js").IPrioritizedObject>} A copy of the registered objects in their
   *   current order.
   */
  GetPrioritizedAudioObjects()
  {
    return this._gameObjects.slice();
  }

  /**
   * Carbon method ForEachAwakeAudioObject: visits every non-culled tracked object. Source: SoundPrioritization.h:264-274 (commit c9b986d).
   *
   * @implemented
   * @carbon
   * @param {function(import("./IPrioritizedObject.js").IPrioritizedObject): void} visitor Called with each object that
   *   is not culled.
   */
  ForEachAwakeAudioObject(visitor)
  {
    for (const gameObject of this._gameObjects)
    {
      if (!gameObject.IsCulled())
      {
        visitor(gameObject);
      }
    }
  }

  /**
   * Carbon static CalculateObjectWeight: lower weight = higher priority; pure subtraction, no clamps.
   *
   * @implemented
   * @carbon
   * @param {number} distanceSq The squared distance to the listener.
   * @param {boolean} isMuted Whether the object is muted; a muted object weighs the float maximum less
   *   `additionalWeight`.
   * @param {boolean} isInRange Whether the listener is in range; subtracts `rangeWeight`.
   * @param {boolean} isUsed Whether the object has posted an event; subtracts `usedEmitterWeight`.
   * @param {boolean} isVisible Whether the object is visible; subtracts `visibleWeight`.
   * @param {boolean} isPlaying2D Whether a 2D event plays; subtracts `playing2DWeight`.
   * @param {boolean} isPlayingVital Whether a vital event plays; subtracts `playingVitalSoundWeight`.
   * @param {number} additionalWeight Always subtracted.
   * @param {number} activeEventCount The number of playing events; above 0 subtracts `activeSoundsWeight`.
   * @param {number} waitingOneShotWeight Always subtracted; 0 when no one-shot waits.
   * @param {number} usedEmitterWeight The used-emitter weight.
   * @param {number} rangeWeight The range weight.
   * @param {number} activeSoundsWeight The playing-events weight.
   * @param {number} visibleWeight The visibility weight.
   * @param {number} playing2DWeight The playing-2D weight.
   * @param {number} playingVitalSoundWeight The vital-sound weight.
   * @returns {number} The weight; a lower weight ranks higher.
   */
  static calculateObjectWeight(distanceSq, isMuted, isInRange, isUsed, isVisible, isPlaying2D, isPlayingVital,
    additionalWeight, activeEventCount, waitingOneShotWeight, usedEmitterWeight, rangeWeight,
    activeSoundsWeight, visibleWeight, playing2DWeight, playingVitalSoundWeight)
  {
    if (isMuted)
    {
      return FLOAT_MAX - additionalWeight;
    }
    return (distanceSq
      - (activeEventCount > 0 ? activeSoundsWeight : 0)
      - (isInRange ? rangeWeight : 0)
      - (isVisible ? visibleWeight : 0)
      - (isUsed ? usedEmitterWeight : 0)
      - waitingOneShotWeight
      - (isPlaying2D ? playing2DWeight : 0)
      - (isPlayingVital ? playingVitalSoundWeight : 0))
      - additionalWeight;
  }

}
