// CarbonEngineJS extension (no Carbon counterpart): the Wwise stand-in's
// interface. Carbon Audio calls Wwise through free `AK::` functions
// (audio/src), not a Blue interface, so this layer has no
// Carbon class to port. Methods represent `AK::` functions or explicitly
// documented CarbonEngineJS backend capabilities.
// The Trinity -> Carbon Audio layer is a different one: trinityaudioapi.

import { meta } from "#schema";

/**
 * What Carbon Audio (`AudManager`, `AudGameObjResource`, `AudGeometry` ...)
 * calls on `AudGameObjResource.backend`. Every method is required; an
 * implementation with nothing to do for one says so in its own body.
 * `CjsWebAudioSoundEngine` (Web Audio) and `CjsWwiseSoundEngineStub` (headless) implement it.
 */
@meta.interface("ICjsWwiseSoundEngine")
export class ICjsWwiseSoundEngine
{

    /**
     * Initializes the sound engine (`AK::SoundEngine::Init`).
     *
     * @abstract
     * @returns {boolean} Whether the engine is usable.
     */
    @meta.abstract
    Init() {}

    /**
     * Whether the sound engine is initialized (`AK::SoundEngine::IsInitialized`).
     * @abstract
     * @returns {boolean} Whether Init completed successfully.
     */
    @meta.abstract
    IsInitialized() {}

    /**
     * Terminates the sound engine (`AK::SoundEngine::Term`), preserving the host AudioContext.
     * @abstract
     * @returns {void}
     */
    @meta.abstract
    Term() {}

    /**
     * Loads a sound bank (`AK::SoundEngine::LoadBank`).
     *
     * @abstract
     * @param {string} _name - Bank name.
     * @param {Function} [_callback] - Called with whether the load succeeded.
     */
    @meta.abstract
    LoadBank(_name, _callback) {}

    /**
     * Unloads a sound bank (`AK::SoundEngine::UnloadBank`).
     *
     * @abstract
     * @param {string} _name - Bank name.
     * @param {Function} [_callback] - Called when the unload completes.
     */
    @meta.abstract
    UnloadBank(_name, _callback) {}

    /**
     * Unloads every bank (`AK::SoundEngine::ClearBanks`).
     *
     * @abstract
     */
    @meta.abstract
    ClearBanks() {}

    /**
     * Registers a game object (`AK::SoundEngine::RegisterGameObj`).
     *
     * @abstract
     * @param {number} _gameObjID - Game object.
     */
    @meta.abstract
    RegisterGameObj(_gameObjID) {}

    /**
     * Unregisters a game object (`AK::SoundEngine::UnregisterGameObj`).
     *
     * @abstract
     * @param {number} _gameObjID - Game object.
     */
    @meta.abstract
    UnregisterGameObj(_gameObjID) {}

    /**
     * Suppresses external completion delivery for this object's current events
     * (`AK::SoundEngine::CancelEventCallbackGameObject`) without stopping them.
     * Future posts are unaffected. Already delivered callbacks and work they
     * queued in the caller cannot be retracted.
     *
     * @abstract
     * @param {number} _gameObjID - Game object whose current callbacks are cancelled.
     * @returns {void}
     */
    @meta.abstract
    CancelEventCallbackGameObject(_gameObjID) {}

    /**
     * Whether an installed authored program owns execution of an event's Stops.
     * This is a CarbonEngineJS backend capability, not a Wwise function.
     *
     * @abstract
     * @param {string} _eventName - Event name.
     * @returns {boolean} Whether the backend owns authored Stop execution.
     */
    @meta.abstract
    HandlesEventStops(_eventName) {}

    /**
     * Posts an event on a game object (`AK::SoundEngine::PostEvent`).
     *
     * @abstract
     * @param {number} _eventID - Event.
     * @param {number} _gameObjID - Game object.
     * @param {number} [_additionalFlags] - AkCallbackType flags.
     * @param {object} [_emitter] - Receives `EventFinishedCallback(playingID)`.
     * @param {string} [_eventName] - Event name.
     * @returns {number} The playing ID, or 0 when nothing was posted.
     */
    @meta.abstract
    PostEvent(_eventID, _gameObjID, _additionalFlags, _emitter, _eventName) {}

    /**
     * Stops or breaks one playing ID (`AK::SoundEngine::ExecuteActionOnPlayingID`). Carbon Audio issues only Stop and
     * Break (`ActionTypes`, AudGameObjResource.h:164-168), so those are the actions a backend must take.
     *
     * @abstract
     * @param {string} _action - "stop" or "break".
     * @param {number} _playingID - Playing ID.
     * @param {number} [_fadeOutDuration] - Fade in milliseconds.
     */
    @meta.abstract
    ExecuteActionOnPlayingID(_action, _playingID, _fadeOutDuration) {}

    /**
     * Seeks a playing ID by milliseconds (`AK::SoundEngine::SeekOnEvent`).
     *
     * @abstract
     * @param {number} _playingID - Playing ID.
     * @param {number} _msToSeek - Position in milliseconds.
     * @returns {boolean} Whether the seek applied.
     */
    @meta.abstract
    SeekOnEventMs(_playingID, _msToSeek) {}

    /**
     * Seeks a playing ID by fraction of its duration (`AK::SoundEngine::SeekOnEvent`).
     *
     * @abstract
     * @param {number} _playingID - Playing ID.
     * @param {number} _percentToSeek - Position as a fraction of the duration.
     * @returns {boolean} Whether the seek applied.
     */
    @meta.abstract
    SeekOnEventPercent(_playingID, _percentToSeek) {}

    /**
     * Places a game object (`AK::SoundEngine::SetPosition`).
     *
     * @abstract
     * @param {number} _gameObjID - Game object.
     * @param {vec3} _front - Forward direction.
     * @param {vec3} _top - Up direction.
     * @param {vec3} _position - Position.
     */
    @meta.abstract
    SetPosition(_gameObjID, _front, _top, _position) {}

    /**
     * Places the listener (`AK::SoundEngine::SetPosition` on the listener object).
     *
     * @abstract
     * @param {number} _gameObjID - Listener game object.
     * @param {vec3} _front - Forward direction.
     * @param {vec3} _top - Up direction.
     * @param {vec3} _position - Position.
     * @returns {boolean} Whether the pose was applied.
     */
    @meta.abstract
    SetListenerPosition(_gameObjID, _front, _top, _position) {}

    /**
     * Scales a game object's attenuation (`AK::SoundEngine::SetScalingFactor`).
     *
     * @abstract
     * @param {number} _gameObjID - Game object.
     * @param {number} _value - Attenuation scaling factor.
     * @returns {boolean} Whether the factor applied.
     */
    @meta.abstract
    SetScalingFactor(_gameObjID, _value) {}

    /**
     * Sets a game object's switch (`AK::SoundEngine::SetSwitch`).
     *
     * @abstract
     * @param {string} _switchGroup - Switch group name.
     * @param {string} _switchState - Switch state name.
     * @param {number} _gameObjID - Game object.
     */
    @meta.abstract
    SetSwitch(_switchGroup, _switchState, _gameObjID) {}

    /**
     * Sets a game object's RTPC (`AK::SoundEngine::SetRTPCValue`).
     *
     * @abstract
     * @param {string} _rtpcName - RTPC name.
     * @param {number} _value - Value.
     * @param {number} _gameObjID - Game object.
     * @returns {boolean} Whether the value applied.
     */
    @meta.abstract
    SetRTPCValue(_rtpcName, _value, _gameObjID) {}

    /**
     * Sets a global RTPC (`AK::SoundEngine::SetRTPCValue` on no game object).
     *
     * @abstract
     * @param {string} _rtpcName - RTPC name.
     * @param {number} _value - Value.
     * @returns {boolean} Whether the value applied.
     */
    @meta.abstract
    SetGlobalRTPCValue(_rtpcName, _value) {}

    /**
     * Reads a global RTPC (`AK::SoundEngine::Query::GetRTPCValue`).
     *
     * @abstract
     * @param {string} _rtpcName - RTPC name.
     * @param {number} [_at] - Context time in seconds to read at; the current time when omitted.
     * @returns {number|undefined} The value, or undefined when never set.
     */
    @meta.abstract
    GetGlobalRTPCValue(_rtpcName, _at) {}

    /**
     * Sets a global state (`AK::SoundEngine::SetState`).
     *
     * @abstract
     * @param {string} _stateGroup - State group name.
     * @param {string} _stateName - State name.
     */
    @meta.abstract
    SetGlobalState(_stateGroup, _stateName) {}

    /**
     * Sets a game object's obstruction and occlusion
     * (`AK::SoundEngine::SetObjectObstructionAndOcclusion`).
     *
     * @abstract
     * @param {number} _gameObjID - Game object.
     * @param {number} _listenerID - Listener game object.
     * @param {number} _obstruction - Obstruction level.
     * @param {number} _occlusion - Occlusion level.
     * @returns {boolean} Whether the values applied.
     */
    @meta.abstract
    SetObjectObstructionAndOcclusion(_gameObjID, _listenerID, _obstruction, _occlusion) {}

    /**
     * A playing ID's position in milliseconds (`AK::SoundEngine::GetSourcePlayPosition`).
     *
     * @abstract
     * @param {number} _playingID - Playing ID.
     * @returns {number} Milliseconds, or -1 when invalid or finished.
     */
    @meta.abstract
    GetSourcePlayPosition(_playingID) {}

    /**
     * Advances the engine one tick (`AK::SoundEngine::RenderAudio`).
     *
     * @abstract
     */
    @meta.abstract
    RenderAudio() {}

    /**
     * Initializes spatial-audio geometry (`AK::SpatialAudio::Init`).
     *
     * @abstract
     * @param {object} _settings - AkSpatialAudioInitSettings values.
     * @returns {boolean} Whether geometry is available.
     */
    @meta.abstract
    InitSpatialAudioGeometry(_settings) {}

    /**
     * Registers a geometry set (`AK::SpatialAudio::SetGeometry`).
     *
     * @abstract
     * @param {number} _geometrySetId - AkGeometrySetID.
     * @param {object} _params - AkGeometryParams values.
     * @returns {boolean} Whether the set was registered.
     */
    @meta.abstract
    SetGeometry(_geometrySetId, _params) {}

    /**
     * Places a geometry instance (`AK::SpatialAudio::SetGeometryInstance`).
     *
     * @abstract
     * @param {number} _geometryInstanceId - AkGeometryInstanceID.
     * @param {object} _params - AkGeometryInstanceParams values.
     * @returns {boolean} Whether the instance was placed.
     */
    @meta.abstract
    SetGeometryInstance(_geometryInstanceId, _params) {}

    /**
     * Removes a geometry set (`AK::SpatialAudio::RemoveGeometry`).
     *
     * @abstract
     * @param {number} _geometrySetId - AkGeometrySetID.
     */
    @meta.abstract
    RemoveGeometry(_geometrySetId) {}

    /**
     * Removes a geometry instance (`AK::SpatialAudio::RemoveGeometryInstance`).
     *
     * @abstract
     * @param {number} _geometryInstanceId - AkGeometryInstanceID.
     */
    @meta.abstract
    RemoveGeometryInstance(_geometryInstanceId) {}

}
