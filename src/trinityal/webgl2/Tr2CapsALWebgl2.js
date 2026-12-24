// Source: trinity/trinityal/dx11/Tr2CapsALDx11.h
// Source: trinity/trinityal/dx11/Tr2CapsALDx11.cpp
//
// What the WebGL2 backend says it can do: dx11's six questions and its platform
// constants, answered for this backend.
//
// A CAP DESCRIBES THIS BACKEND, NOT THE API (the lesson recorded at
// `webgpu/CjsWebgpuCapsAL.js`): a caller reads a cap to choose a branch, and a
// cap that says yes to something the backend then refuses leaves the caller no
// branch to take. So compute is denied until dispatch works here, even though
// the plan is to lower it to fragment passes.

import { meta } from "#schema";

/**
 * The platform capability constants (`Tr2CapsALDx11.h:9-18`), WebGL2's answers.
 */
export const Tr2Webgl2PlatformCaps = Object.freeze({
  /** A buffer is read through a data texture (`Tr2BufferALWebgl2.GetShaderResourceTexture`). */
  SUPPORTS_BUFFER_SHADER_RESOURCES: true,

  SUPPORTS_BUFFER_COUNTERS: false,

  /** No WebGL2 buffer or texture is created with unordered access. */
  SUPPORTS_UNORDERED_ACCESS: false,

  /** Not until dispatch is lowered to fragment passes; see the head comment. */
  SUPPORTS_COMPUTE: false,

  SUPPORTS_TEXTURE_ARRAYS: true,

  /** WebGL2 cannot sample a multisampled surface: MSAA is a renderbuffer, resolved by blit. */
  SUPPORTS_MSAA_SAMPLE: false,

  SUPPORTS_RENDER_PASS_HINTS: false,

  IS_LOW_PERFORMANCE: false,

  /**
   * WebGL2's guaranteed `MAX_UNIFORM_BLOCK_SIZE`, 16 KiB, which bounds a
   * `std140` constant buffer. An `array`-style buffer is bounded instead by the
   * stage's uniform vector budget, which is device-dependent.
   */
  MAX_CONSTANT_BUFFER_SIZE: 16 * 1024,

  SUPPORTS_RAY_TRACING: false,
  /** Bones travel in a uniform block sized by the emitter: no vertex-stage structured buffers here. */
  BONE_BLOCK_CAPACITY: 69
});

/**
 * The capabilities the WebGL2 backend reports.
 *
 * Carbon: Tr2CapsAL (trinity/trinityal/dx11/Tr2CapsALDx11.h:21)
 */
export class Tr2CapsALWebgl2
{
  /**
   * Carbon: TRINITY_PLATFORM_SUPPORTS_COMPUTE (trinity/trinityal/dx11/Tr2CapsALDx11.h:12).
   * @adapted A per-backend value instead of a compile-time macro, since JS ships multiple ALs.
   * @returns {boolean} Whether this backend takes the native compute path.
   */
  get SUPPORTS_COMPUTE()
  {
    return Tr2Webgl2PlatformCaps.SUPPORTS_COMPUTE;
  }

  /**
   * Bones ride a per-object uniform block, the output ccpwgl also reads; the emitter sizes it to this default.
   *
   * Not a Carbon capability: every Carbon platform has vertex structured buffers.
   *
   * @returns {number} Bones one uniform block carries, or 0 where structured buffers reach the vertex stage.
   */
  get BONE_BLOCK_CAPACITY()
  {
    return Tr2Webgl2PlatformCaps.BONE_BLOCK_CAPACITY;
  }

  /** The context asked about optional features, or null. */
  _gl = null;

  /**
   * @param {WebGL2RenderingContext|null} [gl] The context the render context owns.
   */
  constructor(gl = null)
  {
    this._gl = gl;
  }

  /**
   * Whether half-precision floats are available. dx11 answers true outright;
   * WebGL2 samples half-float textures in core but renders into them only
   * with a colour-buffer extension, so the device is asked.
   *
   * @adapted WebGL2 renders to half floats only with a colour-buffer extension, so the device is asked.
   * @returns {boolean} Whether half-float render targets work.
   */
  SupportsFloat16()
  {
    const gl = this._gl;
    if (!gl) return false;

    return Boolean(gl.getExtension("EXT_color_buffer_half_float") || gl.getExtension("EXT_color_buffer_float"));
  }

  /**
   * The largest buffer the device creates, in bytes.
   *
   * Not a Carbon capability: WebGPU caps a buffer at the device's maxBufferSize, which can be under the shared
   * geometry buffer's 2 GB (TriGeometryRes.h:16), so Tr2SuballocatedBuffer reads it.
   *
   * @returns {number} Infinity: WebGL2 has no buffer-size limit to ask.
   */
  GetMaxBufferSize()
  {
    return Infinity;
  }

  /**
   * Whether a shader can read a buffer resource: yes, through a data texture.
   *
   * @implemented
   * @returns {boolean} True.
   */
  SupportsGpuBuffer()
  {
    return true;
  }

  /**
   * Whether a swap chain can exist apart from the device's own. dx11 says
   * yes; a WebGL2 context draws to the one canvas it was created on.
   *
   * @adapted A WebGL2 context draws only to the canvas it was created on.
   * @returns {boolean} False.
   */
  SupportsStandaloneSwapChain()
  {
    return false;
  }

  /**
   * Whether a vertex shader can sample a texture; WebGL2 guarantees 16 units.
   *
   * @implemented
   * @returns {boolean} True.
   */
  SupportsVertexShaderTextures()
  {
    return true;
  }

  /**
   * Whether the display can refresh at a variable rate.
   *
   * @implemented
   * @returns {boolean} False.
   */
  SupportsVariableRefreshRate()
  {
    return false;
  }

  /**
   * Whether hardware ray tracing is available.
   *
   * @implemented
   * @returns {boolean} False.
   */
  SupportsRaytracing()
  {
    return false;
  }
}

// States against dx11/Tr2CapsALDx11.cpp: true, true, false, false, statement for statement.
meta.define("Tr2CapsALWebgl2")(Tr2CapsALWebgl2);
