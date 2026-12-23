// Source: trinity/trinity/Particle/Tr2GpuUniqueEmitter.h
// Source: trinity/trinity/Particle/Tr2GpuUniqueEmitter.cpp
// Source: trinity/trinity/Particle/Tr2GpuUniqueEmitter_Blue.cpp
import { exposure as be } from "#be";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { Tr2GpuSharedEmitter } from "./Tr2GpuSharedEmitter.js";


const DECOMPOSE_ROTATION = new Float32Array(4);
const DECOMPOSE_TRANSLATION = vec3.create();
const DECOMPOSE_SCALE = vec3.create();
// Kept separate from Shared's spawn scratch: scaled structs remain live while
// a shared spawn makes its own value copy, then Emit synchronously copies it.
const SCALED_EMITTER = Tr2GpuSharedEmitter._createEmitter();
const SCALED_PARAMS = Tr2GpuSharedEmitter._createParams();


/**
 * GPU emitter owned by a single instance, adding parent scaling and a
 * per-instance attractor on top of the shared emitter parameters.
 */
@be.define({
  name: "Tr2GpuUniqueEmitter",
  // Tr2GpuUniqueEmitter.h:17-18: the C++ base list, in Carbon's order.
  inherit: [ Tr2GpuSharedEmitter ],
  // Tr2GpuUniqueEmitter_Blue.cpp:11-31, in Carbon's order.
  members: [
    [ be.ATTR, "scaledByParent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "attractorPosition", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "attractorStrength", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ],
  chainTo: Tr2GpuSharedEmitter
})
export class Tr2GpuUniqueEmitter extends Tr2GpuSharedEmitter
{
  /** m_scaledByParent (bool) [READWRITE, PERSIST] */
  @type.boolean
  scaledByParent = false;


  /** m_attractorPosition (Vector3) [READWRITE, PERSIST, NOTIFY] */
  @type.vec3
  attractorPosition = vec3.create();


  /** m_params.attractorStrength (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  attractorStrength = 0;

  /**
   * JavaScript has no native address/timestamp identity. A monotonic instance
   * key above the uint32 hash range preserves uniqueness and the native bit-7
   * marker without colliding with shared emitters (cpp:6-11).
   */
  constructor()
  {
    super();
    this._id = 0x100000000 + Tr2GpuUniqueEmitter._nextID++ * 256 + 128;
  }

  /**
   * Retains the constructor's unique identity when parameters change.
   *
   * @implemented
   * @carbon
   */
  GenerateID()
  {
  }

  /**
   * Copies the subclass's authored strength into the CPU parameter struct.
   */
  _ReadParameters()
  {
    super._ReadParameters();
    this._params.attractorStrength = this.attractorStrength;
  }

  /**
   * Updates the world attractor, temporarily scales native structs, and runs
   * shared emission (cpp:18-53). Module scratch replaces C++ stack copies;
   * the schema's local attractor and other authored values remain unchanged.
   *
   * @adapted no struct value copies: scaling swaps in scratch copies of the emitter and its parameters, restored in a
   *   finally where Carbon restores after the call. Class fields cannot alias struct members: reads the exposed
   *   fields into the records first, then runs the base body through _Update.
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The frame's system, time, parent transform, origin shift
   *   and emit count factor.
   * @carbon
   */
  Update(arguments_)
  {
    this._ReadParameters();
    if (this._params.attractorStrength !== 0)
    {
      vec3.transformMat4(this._params.attractorPosition, this.attractorPosition, arguments_.parentTransform);
      vec3.subtract(this._params.attractorPosition, this._params.attractorPosition, arguments_.originShift);
    }
    const emitter = this._emitter;
    const params = this._params;
    if (this.scaledByParent) this._ScaleParameters(arguments_.parentTransform);
    if (this.attractorStrength !== 0 || this.scaledByParent) this.UpdateHash();
    try
    {
      this._Update(arguments_);
    }
    finally
    {
      if (this.scaledByParent)
      {
        this._emitter = emitter;
        this._params = params;
      }
    }
  }

  /**
   * Carbon's point SpawnParticles overload (cpp:55-120); the start/end
   * overload is SpawnParticles__StartEnd. Scaling uses reusable value copies.
   * As in Carbon, spawning does not update the attractor's world position.
   *
   * @adapted no struct value copies: scaling swaps in scratch copies of the emitter and its parameters, restored in a
   *   finally where Carbon restores after the call. Class fields cannot alias struct members: reads the exposed
   *   fields into the records first, then runs the base body through _SpawnPoint.
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The system, parent transform and emit count factor.
   * @param {?vec3} [position=null] The local spawn position; the emitter's position when null.
   * @param {?vec3} [velocity=null] The local velocity to inherit; zero when null.
   * @param {number} [rateModifier=1] Passed on as the time step that scales the emission rate.
   * @carbon
   */
  SpawnParticles(arguments_, position = null, velocity = null, rateModifier = 1)
  {
    this._ReadParameters();
    const emitter = this._emitter;
    const params = this._params;
    if (this.scaledByParent)
    {
      this._ScaleParameters(arguments_.parentTransform);
      this.UpdateHash();
    }
    try
    {
      this._SpawnPoint(arguments_, position, velocity, rateModifier);
    }
    finally
    {
      this._emitter = emitter;
      this._params = params;
    }
  }

  /**
   * Scales Carbon's segment overload (cpp:88-120) with separate scratch from
   * shared spawning. The renamed entry remains available to existing callers.
   * Formerly SpawnParticlesSegment.
   *
   * @adapted no overloading: Carbon's start/end overload under a suffixed name. No struct value copies: scaling swaps
   *   in scratch copies of the emitter and its parameters, restored in a finally where Carbon restores after the
   *   call. Class fields cannot alias struct members: reads the exposed fields into the records first, then runs
   *   the base body through _SpawnSegment.
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The system, parent transform, origin shift and emit count
   *   factor.
   * @param {?vec3} positionStart The local segment start; the end when null.
   * @param {?vec3} positionEnd The local segment end; the emitter's position when null.
   * @param {?vec3} velocityStart The local velocity at the start.
   * @param {?vec3} velocityEnd The local velocity at the end; both velocities are needed, else zero is used.
   * @param {number} deltaTime The time step in seconds, capped at the maximum frame time.
   * @carbon
   */
  SpawnParticles__StartEnd(arguments_, positionStart, positionEnd, velocityStart, velocityEnd, deltaTime)
  {
    this._ReadParameters();
    const emitter = this._emitter;
    const params = this._params;
    if (this.scaledByParent)
    {
      this._ScaleParameters(arguments_.parentTransform);
      this.UpdateHash();
    }
    try
    {
      this._SpawnSegment(arguments_, positionStart, positionEnd, velocityStart, velocityEnd, deltaTime);
    }
    finally
    {
      this._emitter = emitter;
      this._params = params;
    }
  }

  /**
   * Shares the repeated native scaling body between Update and both spawn
   * forms. Module scratch models C++ stack temporaries without allocating
   * per call or mutating authored fields. Emit must copy before returning.
   *
   * @param {mat4} parentTransform The parent transform; the mean of its scale factors scales sizes, gravity,
   *   turbulence amplitude, attractor strength, radius and speeds.
   */
  _ScaleParameters(parentTransform)
  {
    // Carbon ignores XMMatrixDecompose failure and consumes its scale output.
    mat4.decomposeDirectX(parentTransform, DECOMPOSE_ROTATION, DECOMPOSE_TRANSLATION, DECOMPOSE_SCALE);
    const uniform = (DECOMPOSE_SCALE[0] + DECOMPOSE_SCALE[1] + DECOMPOSE_SCALE[2]) / 3;
    this._emitter = Tr2GpuSharedEmitter._copyEmitter(SCALED_EMITTER, this._emitter);
    this._params = Tr2GpuSharedEmitter._copyParams(SCALED_PARAMS, this._params);
    vec3.scale(this._params.sizes, this._params.sizes, uniform);
    this._params.gravity *= uniform;
    this._params.turbulenceAmplitude *= uniform;
    this._params.attractorStrength *= uniform;
    this._emitter.radius *= uniform;
    this._emitter.maxSpeed *= uniform;
    this._emitter.minSpeed *= uniform;
  }

  static _nextID = 0;
}

