import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { Tr2ConstantBufferAL } from "../../../trinityal/Tr2ConstantBufferAL/index.js";
import { g_sharedConstantBuffers } from "./Tr2SharedConstantBuffers.js";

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
   * Lets go of the stage's shared buffer and its constant-buffer value member.
   * Carbon: ~Tr2MaterialStageInput (trinity/trinity/Shader/Tr2Material.cpp:93-96) and Tr2Material.h:98.
   * @adapted Explicit AL release replaces the native value member's destructor in JavaScript.
   * @returns {void}
   */
  _Destructor()
  {
    g_sharedConstantBuffers.ReleaseBuffer(this.sharedBufferKey);
    this.constantBuffer.Destroy();
  }

  /**
   * Carbon Tr2MaterialStageInput::AllocateConstants (Tr2Material.cpp:155-181): lets go of a shared buffer, then sizes
   * the CPU-side constant mirror, rounded up to a 16-byte multiple, and marks it dirty; a zero size leaves the mirror
   * as it is and clears the dirty flag.
   *
   * @adapted the stage's own buffer is let go of here and made by the first ApplyConstants from the mirror, where
   *   Carbon creates it here; the mirror is a new zeroed array where Carbon resizes it.
   * @param {number} size requested mirror size in bytes
   * @carbon
   */
  AllocateConstants(size)
  {
    g_sharedConstantBuffers.ReleaseBuffer(this.sharedBufferKey);
    this.sharedBufferKey = null;
    this.constantBuffer.Destroy();

    if (size)
    {
      const alignedSize = size % 16 ? size + 16 - size % 16 : size;
      this.constantMirror = new Uint8Array(alignedSize);
      this.constantBufferDirty = true;
    }
    else
    {
      this.constantBufferDirty = false;
    }
  }

  /**
   * Carbon Tr2MaterialStageInput::GetSharedConstantBuffer (Tr2Material.cpp:184-194): lets go of the shared buffer the
   * stage held and takes the one holding these contents. The stage keeps no mirror, and nothing is dirty.
   *
   * @param {Uint8Array} contents The `size` bytes of constants.
   * @param {number} size The contents' size in bytes.
   * @carbon
   */
  GetSharedConstantBuffer(contents, size)
  {
    g_sharedConstantBuffers.ReleaseBuffer(this.sharedBufferKey);

    const cb = g_sharedConstantBuffers.GetBuffer(contents, size);
    this.constantBuffer.Destroy();
    this.constantBuffer = new Tr2ConstantBufferAL({ copy: cb.buffer });
    this.sharedBufferKey = cb.key;

    this.constantMirror = new Uint8Array(0); // alloc: kept, the empty mirror.
    this.constantBufferDirty = false;
  }

}
