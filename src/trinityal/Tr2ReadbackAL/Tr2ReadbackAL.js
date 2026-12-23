// Source: trinity/trinityal/include/Tr2TextureAL.h
// Source: trinity/trinityal/src/Tr2TextureAL.cpp
import { BeClasses } from "#exposure/registry";
import { meta } from "#schema";
import { ALResult } from "../ALResult.js";

/** An owned snapshot of a texture copy, independently retained until consumption. */
export class Tr2ReadbackAL
{
  /** m_readback (std::shared_ptr<TrinityALImpl::Tr2ReadbackAL>) @carbon */
  _readback = null;

  /**
   * Explicit ownership replaces native shared_ptr construction and copying.
   *
   * @param {object} [options] Construction options.
   * @param {object|null} [options.implementation=null] A backend readback this value takes the first share of; null makes an empty value.
   * @param {Tr2ReadbackAL|null} [options.copy=null] A value whose readback this one shares and adds an owner to; wins over `implementation`.
   */
  constructor({ implementation = null, copy = null } = {})
  {
    this._readback = copy ? copy._readback : implementation ? { implementation, owners: 0 } : null;
    if (this._readback) this._readback.owners++;
  }

  /**
   * True only once this snapshot can be mapped without waiting.
   *
   * @implemented
   * @param {object} renderContext The primary context, passed on to the implementation.
   * @returns {boolean} False for an empty value, else the implementation's answer.
   */
  IsReady(renderContext)
  {
    return this._readback !== null && this._readback.implementation.IsReady(renderContext);
  }

  /**
   * An empty, released, or device-lost readback is invalid.
   *
   * @implemented
   * @returns {boolean} False for an empty value, else the implementation's answer.
   */
  IsValid()
  {
    return this._readback !== null && this._readback.implementation.IsValid();
  }

  /**
   * Returns native out-parameters as a mapping record. WebGPU returns a Promise
   * while pending because the browser cannot block; a ready mapping is immediate.
   * The bytes remain owned by this readback until its last owner releases it.
   *
   * @adapted JavaScript has no out-parameters, so the mapping comes back as a record; a page cannot block, so a pending WebGPU map gives a promise
   * @param {object} renderContext The primary context, passed on to the implementation.
   * @returns {{result: number, data: Uint8Array|null, pitch: number}|Promise<{result: number, data: Uint8Array|null, pitch: number}>} The mapping, or a promise of it while a WebGPU map is pending; `E_INVALIDCALL` when invalid.
   */
  Map(renderContext)
  {
    return this.IsValid() ? this._readback.implementation.Map(renderContext)
      : { result: ALResult.E_INVALIDCALL, data: null, pitch: 0 };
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
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * Explicit release replaces shared_ptr destruction; other copies remain valid.
   * Carbon: ~Tr2ReadbackAL (trinity/trinityal/dx11/Tr2TextureALDx11.cpp:338-341).
   *
   * @adapted Existing JS cleanup runs through graph dispatch; ownership and callers are unchanged.
   */
  _Destructor()
  {
    const readback = this._readback;
    this._readback = null;
    if (readback && --readback.owners === 0) readback.implementation.Destroy();
  }
}

meta.define({ name: "Tr2ReadbackAL", carbon: "Tr2ReadbackAL" })(Tr2ReadbackAL);
