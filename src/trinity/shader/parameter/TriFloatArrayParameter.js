// Source: trinity/trinity/Shader/Parameter/TriFloatArrayParameter.h
// Source: trinity/trinity/Shader/Parameter/TriFloatArrayParameter.cpp
import { exposure as be } from "#be";
import { IInitialize, BlueList } from "#blue";
import { INotify } from "#blue";
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { type } from "#schema";
import { FNV1_INITIAL, hashFnv1Floats, hashFnv1String } from "#utils/hash";
import { TriVector4 } from "./TriVector4.js";


/**
 * An ordered list of vec4 rows uploaded into one named shader constant array.
 * @adapted No own teardown hook: native Shader/Parameter/TriFloatArrayParameter.cpp:30-33 only returns; the value list acquires no observer, and cached shader references retain their existing lifetime policy.
 */
@be.define({
  name: "TriFloatArrayParameter",
  // TriFloatArrayParameter.h:34-37: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectParameter, INotify, IInitialize ],
  // TriFloatArrayParameter_Blue.cpp:22-31, in Carbon's order.
  interfaces: [ ITriEffectParameter, INotify, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "value", be.READ | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "usedByCurrentTechnique", be.READ ],
    [ be.ATTR, "usedByCurrentEffect", be.READ ]
  ]
})
export class TriFloatArrayParameter extends ITriEffectParameter
{

  /** m_value (PTriVector4Vector) [READ, NOTIFY, PERSIST] */
  @type.list("TriVector4")
  value = new BlueList();

  /** m_isUsedByEffect (bool) [READ], exposed as "usedByCurrentTechnique" (TriFloatArrayParameter_Blue.cpp:30). */
  @type.boolean
  usedByCurrentTechnique = false;


  /** m_name (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */
  @type.sharedString
  name = "";

  /** @carbon */
  _cachedEffect = null;

  /**
   * Carbon's second name for m_isUsedByEffect, "usedByCurrentEffect" (TriFloatArrayParameter_Blue.cpp:31): reads usedByCurrentTechnique.
   *
   * @implemented
   * @returns {boolean} Whether the current technique uses the parameter.
   */
  @type.boolean
  get usedByCurrentEffect()
  {
    return this.usedByCurrentTechnique;
  }

  /**
   * The shader constant-array name these rows bind to.
   *
   * @implemented
   * @returns {string} The parameter's name.
   * @carbon
   */
  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: each row's vec4 bytes, then name.
   *
   * @adapted JavaScript has no interned name pointer to hash, so the name's characters are hashed; startingHash
   *   defaults to the FNV-1 initial value, where Carbon's parameter has no default.
   * @param {number} [startingHash] The hash to continue from; the FNV-1 initial value by default.
   * @returns {number} The hash.
   * @carbon
   */
  GetHashValue(startingHash = FNV1_INITIAL)
  {
    for (const row of this.value)
    {
      startingHash = hashFnv1Floats(row.data, startingHash);
    }
    return hashFnv1String(this.name, startingHash);
  }

  /**
   * Nothing to resolve - the rows are authored data; returns true.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    return true;
  }

  /**
   * Re-resolves effect handles against the cached shader after any notified
   * field changes.
   *
   * @param {*} [_options] The changed member's name; unused.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_options = {})
  {
    this.RebuildEffectHandles(this._cachedEffect);
    return true;
  }

  /**
   * Caches the shader and records whether it reflects a constant of this name;
   * no GPU handle is bound.
   *
   * @implemented
   * @param {object|null} effectRes The shader to resolve against; null when there is none.
   * @carbon
   */
  RebuildEffectHandles(effectRes)
  {
    this._cachedEffect = effectRes;
    // TriFloatArrayParameter.cpp:82
    const used = !!this.name && !!effectRes && !!effectRes.GetConstant(this.name);
    this.usedByCurrentTechnique = used;
  }

  /**
   * Carbon TriFloatArrayParameter::CopyValueToEffect (TriFloatArrayParameter.cpp:59-76): packs the rows contiguously
   * into the destination, a whole row at a time, until the bytes copied reach the size.
   *
   * Bug (TriFloatArrayParameter.cpp:66-75; Carbon known defect CE-441): each row is copied whole before the size is
   * tested, so a size that is not a multiple of 16 bytes, or 0, writes past it. Here a row past the size lands in
   * `out`; past `out`'s end the typed array drops the write, where Carbon writes past the destination.
   *
   * @adapted a Float32Array view replaces the byte pointer, and a write past its end is dropped
   * @param {number} _inputType The shader stage; unused.
   * @param {Float32Array} out The destination the rows are packed into.
   * @param {number} [size] byte budget in the destination, four bytes per float
   * Carbon declaration: TriFloatArrayParameter::CopyValueToEffect (trinity/trinity/Shader/Parameter/TriFloatArrayParameter.h:56).
   * @carbon
   */
  CopyValueToEffect(_inputType, out, size = Number.POSITIVE_INFINITY)
  {
    let offset = 0;
    let bytesCopied = 0;
    for (const entry of this.value)
    {
      TriFloatArrayParameter.copyVector4ToDestination(out, entry.data, offset, 4);
      offset += 4;
      bytesCopied += 16;
      if (bytesCopied >= size)
      {
        break;
      }
    }
  }

  /**
   * Copies `count` components of one row into `out` starting at `offset`,
   * allowing a truncated tail row.
   *
   * @param {Float32Array} out The destination.
   * @param {ArrayLike<number>} value The row's components.
   * @param {number} offset Where in out the row starts.
   * @param {number} count The number of components copied.
   */
  static copyVector4ToDestination(out, value, offset, count)
  {
    for (let i = 0; i < count; i++)
    {
      out[offset + i] = value[i];
    }
  }

}

// Exact identities from TriFloatArrayParameter_Blue.cpp; no exposure chain.
