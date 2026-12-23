// Source: trinity/trinity/Tr2PerObjectData.h:100-150
// Source: trinity/trinity/Tr2PerObjectData.cpp:75-145
import { meta } from "#schema";
import { mat4 } from "#math/mat4";
import { vec4 } from "#math/vec4";
import { ShaderType } from "#consts/render-context";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2PerObjectData } from "../../../trinity/core/rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2PerObjectDataPSBuffer } from "../../../trinity/core/rawData/perObjectData/Tr2PerObjectDataPSBuffer.js";
import { Tr2RenderUtils } from "../../../trinity/core/Tr2RenderUtils.js";
import { PER_OBJECT_VS } from "../../../trinity/core/Tr2Renderer.js";

/** Carbon's per-area joint limit (Tr2PerObjectData.h:98). */
export const TR2_MAX_BONES_PER_MESHAREA = 69;

/**
 * Shared world/mirror and pixel data; the area supplies the remapped palette.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2PerObjectDataSkinned",
  chainTo: Tr2PerObjectDataPSBuffer
})
export class Tr2PerObjectDataSkinned extends Tr2PerObjectDataPSBuffer
{
  /** Native VS allocation: 207 joint registers, world, one unwritten register, mirror. */
  static vertexBufferSize = (TR2_MAX_BONES_PER_MESHAREA * 3 + 5 + 4) * 16;

  /**
   * Ours: a float view of each mapped AL buffer `UpdateVertexShaderCBMirror` writes, taken once: a constant buffer maps
   * the same shadow copy at every lock, and this runs for every skinned draw.
   * @type {WeakMap<Uint8Array, Float32Array>}
   */
  static _mirrorViews = new WeakMap();

  /**
   * m_jointCount: number of matrices in the borrowed animation palette.
   *
   * @carbon
   */
  _jointCount = 0;

  /**
   * m_data: borrowed packed 3x4 animation matrices.
   *
   * @carbon
   */
  _data = null;

  /**
   * m_worldMat: native identity, copied raw at upload.
   *
   * @carbon
   */
  _worldMat = mat4.create(); // alloc: retained per-object transform

  /**
   * m_mirrorMatrix: native identity, copied raw at upload.
   *
   * @carbon
   */
  _mirrorMatrix = mat4.create(); // alloc: retained per-object mirror transform

  /**
   * m_worldPos: native stored value; this donor does not upload it.
   *
   * @carbon
   */
  _worldPos = vec4.create(); // alloc: retained per-object position

  /**
   * Puts the fields back to the constructor's values, for the pool's next lease: no joints, identity world and mirror,
   * a zero position.
   *
   * @adapted JavaScript cannot run a constructor on pooled storage (placement new)
   * @returns {void}
   */
  Reconstruct()
  {
    super.Reconstruct();
    this._jointCount = 0;
    this._data = null;
    mat4.identity(this._worldMat);
    mat4.identity(this._mirrorMatrix);
    vec4.set(this._worldPos, 0, 0, 0, 0);
  }

  /**
   * Borrows the animation buffer, as Carbon's float pointer does (cpp:136).
   *
   * @implemented
   * @param {number} n The number of matrices in the palette.
   * @param {Float32Array} data The animation palette: twelve floats per joint.
   * @carbon
   */
  SetSkinningMatrices(n, data)
  {
    this._jointCount = n;
    this._data = data;
  }

  /**
   * Returns the borrowed palette (h:119).
   *
   * @implemented
   * @returns {Float32Array|null} The animation palette, or null before one is set.
   * @carbon
   */
  GetSkinningMatrices()
  {
    return this._data;
  }

  /**
   * Returns one joint's packed 3x4 matrix from the borrowed palette (cpp:141-144).
   *
   * @adapted a typed view replaces the pointer into twelve packed floats (cpp:142); an unbound joint (Carbon bug) answers the identity.
   *   Tr2MeshBase::BindToRig leaves 0xffffffff for a joint the animation rig lacks (Tr2MeshBase.cpp:172-195), and
   *   Carbon's `&m_data[ix * 3 * 4]` then points outside the palette (undefined behaviour). JavaScript cannot read
   *   there, so the joint's vertices stay at their bind pose.
   * @param {number} ix The joint's index in the palette, or 0xffffffff for an unbound joint.
   * @returns {Float32Array} The joint's packed 3x4 matrix, a view into the palette, or the shared identity for an
   *   unbound joint.
   * @carbon
   */
  GetSkinningMatrix(ix)
  {
    const offset = Tr2PerObjectDataSkinned.skinningMatrixOffset(ix);
    return Tr2PerObjectDataSkinned.skinningMatrixSource(this._data, ix).subarray(offset, offset + 12);
  }

  /**
   * The array a joint's packed 3x4 matrix is read from: the palette, or the shared identity for an unbound joint, as
   * GetSkinningMatrix answers. With `skinningMatrixOffset`, a caller copies the joint without a view.
   *
   * @param {Float32Array} palette The palette (`GetSkinningMatrices`).
   * @param {number} ix The joint's index in the palette, or 0xffffffff for an unbound joint.
   * @returns {Float32Array} The palette, or `unboundJoint`.
   */
  static skinningMatrixSource(palette, ix)
  {
    return ix === 0xffffffff ? Tr2PerObjectDataSkinned.unboundJoint : palette;
  }

  /**
   * Where a joint's packed 3x4 matrix starts in `skinningMatrixSource`'s array: 0 for an unbound joint.
   *
   * @param {number} ix The joint's index in the palette, or 0xffffffff for an unbound joint.
   * @returns {number} The offset in floats.
   */
  static skinningMatrixOffset(ix)
  {
    return ix === 0xffffffff ? 0 : ix * 12;
  }

  /** The packed 3x4 identity an unbound joint answers (see GetSkinningMatrix); never written. */
  static unboundJoint = new Float32Array([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ]); // alloc: one packed 3x4, which no math type covers

  /**
   * Copies the world matrix without changing its byte orientation (h:124).
   *
   * @implemented
   * @param {mat4} worldMat The world matrix.
   * @carbon
   */
  SetWorldMatrix(worldMat)
  {
    mat4.copy(this._worldMat, worldMat);
  }

  /**
   * Copies the mirror matrix (h:128).
   *
   * @implemented
   * @param {mat4} mirrorMat The mirror matrix.
   * @carbon
   */
  SetMirrorMatrix(mirrorMat)
  {
    mat4.copy(this._mirrorMatrix, mirrorMat);
  }

  /**
   * Returns the retained mirror matrix (h:132).
   *
   * @implemented
   * @returns {mat4} The stored mirror matrix.
   * @carbon
   */
  GetMirrorMatrix()
  {
    return this._mirrorMatrix;
  }

  /**
   * Stores the native position with w=0 (h:136).
   *
   * @implemented
   * @param {vec3} worldPos The world position.
   * @carbon
   */
  SetWorldPosition(worldPos)
  {
    vec4.set(this._worldPos, worldPos[0], worldPos[1], worldPos[2], 0);
  }

  /**
   * Copies only world and mirror; leaves the palette and reserved register untouched.
   *
   * @adapted the AL's mapped Uint8Array replaces void* (cpp:128-132).
   *   These two memcpy sites do not transpose, unlike most per-object producers.
   * @param {Uint8Array} destination The mapped vertex-stage buffer.
   * @param {object} _renderContext The render context; unused.
   * @carbon
   */
  UpdateVertexShaderCBMirror(destination, _renderContext)
  {
    let floats = Tr2PerObjectDataSkinned._mirrorViews.get(destination);
    if (floats === undefined)
    {
      floats = new Float32Array(destination.buffer, destination.byteOffset, destination.byteLength / 4); // alloc: view of the AL's mapped shader buffer, kept for it
      Tr2PerObjectDataSkinned._mirrorViews.set(destination, floats);
    }
    floats.set(this._worldMat, TR2_MAX_BONES_PER_MESHAREA * 12);
    floats.set(this._mirrorMatrix, TR2_MAX_BONES_PER_MESHAREA * 12 + 20);
  }

  /**
   * The inherited RawData PS lease replaces Carbon's inline PS storage.
   *
   * @returns {object[]} The pixel payload, or an empty array when none is leased.
   */
  GetPayloads()
  {
    return this.ps ? [ this.ps ] : [];
  }

  /**
   * Native stage gating and partial VS write (cpp:75-111).
   *
   * @adapted the inherited RawData lease supplies PS bytes, the AL returns its mapped byte view instead of filling
   *   an output pointer, and the upload count is returned where Carbon returns void.
   * @param {object[]} buffers A `Tr2ConstantBufferAL` per `ShaderType`.
   * @param {number} constantTypeMask A bit per `ShaderType`.
   * @param {object} renderContext The context to upload and bind against.
   * @returns {number} How many payloads were uploaded.
   * @carbon
   */
  SetPerObjectDataToDevice(buffers, constantTypeMask, renderContext)
  {
    // cpp:77-85: the pixel constants when the technique has a pixel stage. Its one payload goes up directly: the
    // generic upload asks GetPayloads, a new array and an iterator at every draw.
    const pixelMask = constantTypeMask & Tr2PerObjectData.StageBits.ps;
    let uploaded = pixelMask && this.ps ? Tr2PerObjectData._setPayloadToDevice(this.ps, buffers, pixelMask, renderContext) : 0;
    const mask = constantTypeMask & Tr2PerObjectData.VertexFamilyMask;
    if (!mask) return uploaded;

    const buffer = buffers[ShaderType.VERTEX_SHADER];
    const size = Tr2PerObjectDataSkinned.vertexBufferSize;
    if (!buffer.IsValid() || buffer.GetSize() < size) buffer.Create__Size(size, renderContext);
    const mapped = buffer.Lock(renderContext);
    if (!Failed(mapped.result) && mapped.data)
    {
      this.UpdateVertexShaderCBMirror(mapped.data, renderContext);
      buffer.Unlock(renderContext);
      uploaded += 1;
    }
    Tr2RenderUtils.setConstants(buffer, mask, PER_OBJECT_VS, renderContext);
    return uploaded;
  }

  /**
   * Native indirect writer (cpp:113).
   *
   * @notImplemented not yet ported: indirect draw; Tr2IndirectDrawBufferWriter is unported.
   * @param {object} _writer The indirect draw buffer writer; unused.
   * @param {object} _renderContext The render context; unused.
   * @throws {Error} Always: indirect draw is not ported.
   * @carbon
   */
  ApplyConstantBuffers(_writer, _renderContext)
  {
    throw new Error("Tr2PerObjectDataSkinned.ApplyConstantBuffers: indirect draw is unported.");
  }

  /**
   * Native PS-only indirect writer (cpp:125).
   *
   * @notImplemented not yet ported: indirect draw; Tr2IndirectDrawBufferWriter is unported.
   * @param {object} _writer The indirect draw buffer writer; unused.
   * @param {object} _renderContext The render context; unused.
   * @throws {Error} Always: indirect draw is not ported.
   * @carbon
   */
  ApplyPsConstantBuffers(_writer, _renderContext)
  {
    throw new Error("Tr2PerObjectDataSkinned.ApplyPsConstantBuffers: indirect draw is unported.");
  }
}
