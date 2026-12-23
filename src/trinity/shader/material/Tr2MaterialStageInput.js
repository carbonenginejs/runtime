import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { Tr2ConstantBufferAL } from "../../../trinityal/Tr2ConstantBufferAL/index.js";

/**
 * Organizes one shader stage's constants, parameters, textures, UAVs, and CPU-side constant mirror.
 *
 * @carbon
 */
@meta.define("Tr2MaterialStageInput")
export class Tr2MaterialStageInput
{

  /**
   * m_constantBufferDirty (bool)
   *
   * @carbon
   */
  @type.boolean
  constantBufferDirty = false;

  /**
   * m_sharedBufferKey (Tr2SharedConstantBuffers::Key)
   *
   * @carbon
   */
  @type.rawStruct("Tr2SharedConstantBuffers::Key")
  sharedBufferKey = null;

  /**
   * m_shaderParameters (Tr2EffectParamVector)
   *
   * @carbon
   */
  @type.object.embed.array("Tr2EffectParam")
  shaderParameters = [];

  /**
   * m_shaderParametersWithNotification (Tr2EffectParamVector)
   *
   * @carbon
   */
  @type.object.embed.array("Tr2EffectParam")
  shaderParametersWithNotification = [];

  /**
   * m_textures (Tr2EffectParamVector)
   *
   * @carbon
   */
  @type.object.embed.array("Tr2EffectParam")
  textures = [];

  /**
   * m_uavs (Tr2EffectParamVector)
   *
   * @carbon
   */
  @type.object.embed.array("Tr2EffectParam")
  uavs = [];

  /**
   * m_constantBuffer (Tr2ConstantBufferAL, Shader/Tr2Material.h:98), by value; invalid until the first apply creates it.
   *
   * @carbon
   */
  constantBuffer = new Tr2ConstantBufferAL();

  /**
   * m_constantMirror (CcpMallocBuffer): empty until AllocateConstants sizes it.
   *
   * @carbon
   */
  @type.uint8Array
  constantMirror = new Uint8Array(0); // alloc: kept, the empty mirror until AllocateConstants sizes it.

  /**
   * Releases the native stage's constant-buffer value member.
   * Carbon: ~Tr2MaterialStageInput (trinity/trinity/Shader/Tr2Material.cpp:93-96) and Tr2Material.h:98.
   * @adapted No shared-constant-buffer table is acquired here, so there is no shared key to release.
   * @adapted Explicit AL release replaces the native value member's destructor in JavaScript.
   * @returns {void}
   */
  _Destructor()
  {
    this.constantBuffer.Destroy();
  }

  // States against Tr2Material.cpp:158-199, both adapted: no GPU constant buffer or shared-buffer table (Tr2SharedConstantBuffers) is involved, so
  // AllocateConstants only sizes the zeroed mirror and GetSharedConstantBuffer keeps a copy of the contents where Carbon clears the mirror and
  // shares a GPU buffer.

  /**
   * Allocates the CPU-side constant mirror rounded up to a 16-byte multiple and marks it dirty; a zero size empties the mirror instead. No GPU buffer is created.
   *
   * @adapted not yet ported: the GPU constant buffer and the shared-buffer key release; only the mirror is sized. A
   *   zero size empties the mirror, which Carbon leaves as it was, and does not reset the constant buffer. size
   *   defaults to 0, where Carbon's parameter has no default, and is coerced to a number no less than 0.
   * @param size requested mirror size in bytes
   * @carbon
   */
  AllocateConstants(size = 0)
  {
    const byteSize = Math.max(0, Number(size) || 0);
    const alignedSize = byteSize % 16 ? byteSize + 16 - byteSize % 16 : byteSize;
    this.constantMirror = new Uint8Array(alignedSize);
    this.constantBufferDirty = alignedSize > 0;
  }

  /**
   * Replaces the constant mirror with a copy of already-built buffer contents and clears the dirty flag; a zero size empties the mirror instead.
   *
   * @adapted not yet ported: the shared constant-buffer table; the mirror keeps a copy of the contents where Carbon
   *   clears it and takes a shared GPU buffer. The contents are an ArrayBuffer, a view or an array-like, told apart by
   *   shape, where Carbon takes a byte pointer; size is coerced to a number no less than 0.
   * @param {ArrayBuffer|ArrayBufferView|ArrayLike<number>} contents The buffer contents.
   * @param size byte count to copy
   * @carbon
   */
  GetSharedConstantBuffer(contents, size)
  {
    const byteSize = Math.max(0, Number(size) || 0);
    this.constantMirror = byteSize ? Tr2MaterialStageInput.copyBytes(contents, byteSize) : new Uint8Array(0); // alloc: kept, the empty mirror.
    this.constantBufferDirty = false;
  }

  /**
   * Copies up to `size` bytes out of an ArrayBuffer, typed-array view or
   * array-like into a new zero-padded Uint8Array the caller owns.
   *
   * @param {ArrayBuffer|ArrayBufferView|ArrayLike<number>} contents The bytes to copy.
   * @param {number} size The size of the new array in bytes.
   * @returns {Uint8Array} The new array.
   */
  static copyBytes(contents, size)
  {
    const out = new Uint8Array(size);
    if (contents instanceof ArrayBuffer)
    {
      out.set(new Uint8Array(contents, 0, Math.min(size, contents.byteLength)));
    }
    else if (ArrayBuffer.isView(contents))
    {
      out.set(new Uint8Array(contents.buffer, contents.byteOffset, Math.min(size, contents.byteLength)));
    }
    else if (contents && typeof contents.length === "number")
    {
      out.set(Array.from(contents).slice(0, size));
    }
    return out;
  }

}
