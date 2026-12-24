// Source: trinity/trinityal/stub/Tr2CapsALStub.cpp
// Source: trinity/trinityal/stub/Tr2CapsALStub.h
//
// What the GPU-free backend says it can do.
//
// Every value here is Carbon's stub answer, and the interesting thing about
// them is that they are NOT all "no". The stub claims float16, vertex-shader
// textures, compute, texture arrays and a standalone swap chain, and denies
// GPU buffers, unordered access, buffer shader resources, variable refresh rate
// and ray tracing - and it declares itself a low-performance platform.
//
// That matters because a caller branches on these. A backend that answered "no"
// to everything would drive Trinity down paths a real device never takes, which
// is the opposite of what a headless engine carrying correct data is for.

import { meta } from "#schema";

/**
 * The platform capability constants (`Tr2CapsALStub.h:10-19`).
 *
 * Carbon spells these as preprocessor defines the compiler folds away; here
 * they are values, because nothing folds them away at build time.
 */
export const Tr2StubPlatformCaps = Object.freeze({
  SUPPORTS_BUFFER_SHADER_RESOURCES: false,
  SUPPORTS_BUFFER_COUNTERS: false,
  SUPPORTS_UNORDERED_ACCESS: false,
  SUPPORTS_COMPUTE: true,
  SUPPORTS_TEXTURE_ARRAYS: true,
  SUPPORTS_MSAA_SAMPLE: true,
  SUPPORTS_RENDER_PASS_HINTS: false,
  IS_LOW_PERFORMANCE: true,
  MAX_CONSTANT_BUFFER_SIZE: 4 * 1024,
  SUPPORTS_RAY_TRACING: false,
  /** Structured buffers reach the vertex stage, so bones read Carbon's ring. */
  BONE_BLOCK_CAPACITY: 0
});


/**
 * The capabilities the stub backend reports.
 *
 * Carbon: Tr2CapsAL (trinity/trinityal/stub/Tr2CapsALStub.h:21)
 */
export class Tr2CapsALStub
{
  /**
   * Carbon: TRINITY_PLATFORM_SUPPORTS_COMPUTE (trinity/trinityal/dx11/Tr2CapsALDx11.h:12).
   * @adapted A per-backend value instead of a compile-time macro, since JS ships multiple ALs.
   * @returns {boolean} Whether this backend takes the native compute path.
   */
  get SUPPORTS_COMPUTE()
  {
    return Tr2StubPlatformCaps.SUPPORTS_COMPUTE;
  }

  /**
   * Not a Carbon capability; see `Tr2CapsALWebgl2`.
   *
   * @returns {number} Zero: this backend has vertex-stage structured buffers.
   */
  get BONE_BLOCK_CAPACITY()
  {
    return Tr2StubPlatformCaps.BONE_BLOCK_CAPACITY;
  }

  /**
   * Whether half-precision floats are available.
   *
   * @implemented
   * @returns {boolean} True.
   */
  SupportsFloat16()
  {
    return true;
  }

  /**
   * The largest buffer the device creates, in bytes.
   *
   * Not a Carbon capability: WebGPU caps a buffer at the device's maxBufferSize, which can be under the shared
   * geometry buffer's 2 GB (TriGeometryRes.h:16), so Tr2SuballocatedBuffer reads it.
   *
   * @returns {number} Infinity: the stub has no limit.
   */
  GetMaxBufferSize()
  {
    return Infinity;
  }

  /**
   * Whether a shader can read a buffer resource.
   *
   * @implemented
   * @returns {boolean} False; the stub has no buffer views.
   */
  SupportsGpuBuffer()
  {
    return false;
  }

  /**
   * Whether a swap chain can exist apart from the device's own.
   *
   * @implemented
   * @returns {boolean} True.
   */
  SupportsStandaloneSwapChain()
  {
    return true;
  }

  /**
   * Whether a vertex shader can sample a texture.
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
   * @returns {boolean} False; Carbon's stub fails every ray-tracing path.
   */
  SupportsRaytracing()
  {
    return false;
  }
}

// DECLARED AS A CALL, NOT A DECORATOR, for the reason recorded in
// Tr2BitmapDimensions.js: the layer is imported straight from source by its
// tests and raw Node cannot parse decorator syntax.
//
// The donor is NAMED rather than left to be derived from this class's name.
// Carbon calls every backend's class the same thing and carries the backend in
// the FILE name, because only one backend compiles at a time; we ship them
// together, so the backend moves onto the class name. That divergence is the
// author's to declare, never a checker's to guess.
// States against stub/Tr2CapsALStub.cpp:8-35 (true, false, true, true, false, false), statement for statement.
meta.define("Tr2CapsALStub")(Tr2CapsALStub);
