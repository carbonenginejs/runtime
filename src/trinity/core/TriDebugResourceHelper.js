import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { getRegisteredConstructor } from "../../global/blueexposure/registry.js";
// Source: trinity/trinity/TriDebugResourceHelper.h
// Source: trinity/trinity/TriDebugResourceHelper.cpp
import { meta } from "#schema";
import { Tr2Effect } from "../shader/Tr2Effect.js";
import { Tr2EffectStateManager } from "../shader/Tr2EffectStateManager.js";
import { Tr2VertexDefinition } from "./vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { TriDebugResourceHelperVertexPos } from "./TriDebugResourceHelperVertexPos.js";
import { TriDebugResourceHelperVertexPosColor } from "./TriDebugResourceHelperVertexPosColor.js";
import { Tr2DeviceResource } from "./device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "./device/deviceResourceState.js";


const DEBUG_EFFECT_PATH = "res:/Graphics/Effect/Managed/Utility/Debug.fx";
const DEBUG_LINE_EFFECT_PATH = "res:/Graphics/Effect/Managed/Utility/DebugLine.fx";


/**
 * Carbon's TriDebugResourceHelper (TriDebugResourceHelper.{h,cpp}): the debug-drawing effects and the two vertex
 * declarations debug geometry uses, a position-only one and a position-and-colour one. Carbon keeps one global
 * instance, g_debugResourceHelper; it is created here on first use (TriDebugResourceHelper.g_debugResourceHelper()).
 */
@meta.define({
  name: "TriDebugResourceHelper",
  carbon: "TriDebugResourceHelper",
  capabilities: [ "destruct" ],
  inherit: [ Tr2DeviceResource ]
})
export class TriDebugResourceHelper
{
  /** m_vertexPosColorDecl */
  _vertexPosColorDecl = Tr2EffectStateManager.Unknown;

  /** m_vertexPosDecl */
  _vertexPosDecl = Tr2EffectStateManager.Unknown;

  /** m_effect, created on first GetEffect. */
  _effect = null;

  /** m_lineEffect, created on first GetLineEffect. */
  _lineEffect = null;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; TriDebugResourceHelper.h:12).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) of the last use. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /** Registers the device-resource lifetime, as Carbon's Tr2DeviceResource base does. */
  constructor()
  {
    getRegisteredConstructor("TriDevice").RegisterResource(this);
  }

  /**
   * Carbon OnPrepareResources (cpp:22-37): interns the position and the position-and-colour declarations.
   *
   * @implemented
   */
  _OnPrepareResources()
  {
    const position = new Tr2VertexDefinition();
    position.Add("FLOAT32_3", "POSITION");
    this._vertexPosDecl = Tr2EffectStateManager.getVertexDeclarationHandle(position);

    const positionColor = new Tr2VertexDefinition();
    positionColor.Add("FLOAT32_3", "POSITION");
    positionColor.Add("UBYTE_4_NORM", "COLOR");
    this._vertexPosColorDecl = Tr2EffectStateManager.getVertexDeclarationHandle(positionColor);
    return true;
  }

  /**
   * Carbon ReleaseResources (cpp:39-43): resets both declarations. Carbon quirk, kept: it resets them to 0, not to
   * UNINITIALIZED_DECLARATION, so a released helper reports handle 0 until it is prepared again.
   *
   * @implemented
   */
  ReleaseResources(_storage)
  {
    this._vertexPosDecl = 0;
    this._vertexPosColorDecl = 0;
  }

  /**
   * Ends this object, once: its C++ destruction, level by level.
   *
   * Thin public entry. Carbon's class is not an IRoot, so it does not take IRoot's Destruct.
   *
   * @param {*} [options] Handed to an OnDestruct, where a class below this one has one.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return CjsGraph.destruct(this, options);
  }

  /**
   * Carbon: ~TriDebugResourceHelper (trinity/trinity/TriDebugResourceHelper.cpp:18-21): drops m_effect; the line effect is left to the member.
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this._effect = null;
  }

  /**
   * Carbon GetDescription (TriDebugResourceHelper.h:27-31, TRINITYDEV): the device-resource description.
   *
   * @adapted returned rather than written to an output string, as the other resource descriptions are.
   * @returns {string} "TriDebugResourceHelper".
   */
  GetDescription()
  {
    return "TriDebugResourceHelper";
  }

  /**
   * Carbon GetEffect (cpp:45-54): Debug.fx, created on first use.
   *
   * @implemented
   */
  GetEffect()
  {
    if (!this._effect)
    {
      this._effect = new Tr2Effect();
      this._effect.SetEffectPathName(DEBUG_EFFECT_PATH);
    }
    return this._effect;
  }

  /**
   * Carbon GetLineEffect (cpp:56-65): DebugLine.fx, created on first use.
   *
   * @implemented
   */
  GetLineEffect()
  {
    if (!this._lineEffect)
    {
      this._lineEffect = new Tr2Effect();
      this._lineEffect.SetEffectPathName(DEBUG_LINE_EFFECT_PATH);
    }
    return this._lineEffect;
  }

  /**
   * Carbon GetVertexPosDecl (cpp:67-70).
   *
   * @implemented
   */
  GetVertexPosDecl()
  {
    return this._vertexPosDecl;
  }

  /**
   * Carbon GetVertexPosColorDecl (cpp:72-75).
   *
   * @implemented
   */
  GetVertexPosColorDecl()
  {
    return this._vertexPosColorDecl;
  }

  /**
   * Carbon's global g_debugResourceHelper (cpp:10), created and prepared on first use.
   *
   * Ours: Carbon constructs the global during static initialization; a module-level instance here would register
   * with the device on import, so it is created on first request instead.
   * @returns {TriDebugResourceHelper} The shared helper.
   */
  static g_debugResourceHelper()
  {
    if (!TriDebugResourceHelper._instance)
    {
      TriDebugResourceHelper._instance = new TriDebugResourceHelper();
      TriDebugResourceHelper._instance.PrepareResources();
    }
    return TriDebugResourceHelper._instance;
  }

  static _instance = null;

  /** Carbon TriDebugResourceHelper::VertexPos (public, TriDebugResourceHelper.h:39-42). */
  static VertexPos = TriDebugResourceHelperVertexPos;

  /** Carbon TriDebugResourceHelper::VertexPosColor (public, TriDebugResourceHelper.h:44-48). */
  static VertexPosColor = TriDebugResourceHelperVertexPosColor;
}

// Carbon's Tr2DeviceResource base (TriDebugResourceHelper.h); JS has one base class, so it is installed.
