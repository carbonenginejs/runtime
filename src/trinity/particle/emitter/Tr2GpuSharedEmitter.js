
import { exposure as be } from "#be";
// Source: trinity/trinity/Particle/Tr2GpuSharedEmitter.h
// Source: trinity/trinity/Particle/Tr2GpuSharedEmitter.cpp
// Source: trinity/trinity/Particle/Tr2GpuSharedEmitter_Blue.cpp
// Source: trinity/trinity/Particle/Tr2GpuParticleSystem.h
import { ccpHashFnv1 } from "#utils/hash";
import { color } from "#math/color";
import { vec3 } from "#math/vec3";
import { IInitialize, INotify, CcpTime } from "#blue";
import { meta, type } from "#schema";
import { ITr2GenericEmitter } from "../ITr2GenericEmitter/index.js";

/** Carbon `const float MAXIMUM_FRAME_TIME = 1.f / 15.f` (Tr2GpuSharedEmitter.cpp:8): the float clamp on a frame delta. */
const MAXIMUM_FRAME_TIME = Math.fround(1 / 15);


/**
 * Authored parameters of a GPU particle emitter: emission cone and rate,
 * particle lifetime and speed range, size and colour ramp, and the drag,
 * turbulence and gravity terms the simulation applies.
 */
@be.define({
  name: "Tr2GpuSharedEmitter",
  // Tr2GpuSharedEmitter.h:20-23: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify, ITr2GenericEmitter ],
  interfaces: [ IInitialize, INotify, ITr2GenericEmitter ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "continuousEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rate", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "emissionDensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxEmissionDensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxDisplacement", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "direction", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "angle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerAngle", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "inheritVelocity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minLifeTime", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "maxLifeTime", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "sizes", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "sizeVariance", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "color0", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "color1", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "color2", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "color3", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "textureIndex", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "colorMidpoint", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "velocityStretchRotation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "drag", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "turbulenceAmplitude", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "turbulenceFrequency", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "gravity", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
export class Tr2GpuSharedEmitter extends IInitialize
{

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";


  /** m_continuousEmitter (bool) [READWRITE, PERSIST] */
  @type.boolean
  continuousEmitter = true;


  /** m_rate (float) [READWRITE, PERSIST] */
  @type.float32
  rate = 0;


  /** m_emissionDensity (float) [READWRITE, PERSIST] */
  @type.float32
  emissionDensity = 0;


  /** m_maxDensity (float) [READWRITE, PERSIST] */
  @type.float32
  maxEmissionDensity = 10000;


  /** m_maxDisplacement (float) [READWRITE, PERSIST] */
  @type.float32
  maxDisplacement = 1000;


  /** m_position (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  position = vec3.create();


  /** m_direction (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  direction = vec3.fromValues(0, 1, 0);


  /** m_emitter.angle (float) [READWRITE, PERSIST] */
  @type.float32
  angle = 0;


  /** m_emitter.innerAngle (float) [READWRITE, PERSIST] */
  @type.float32
  innerAngle = 0;


  /** m_emitter.radius (float) [READWRITE, PERSIST] */
  @type.float32
  radius = 0;


  /** m_inheritVelocity (float) [READWRITE, PERSIST] */
  @type.float32
  inheritVelocity = 1;


  /** m_emitter.minSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  minSpeed = 0;


  /** m_emitter.maxSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  maxSpeed = 0;



  /** m_params.minLifeTime (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Particle"
  })
  minLifeTime = 0;



  /** m_params.maxLifeTime (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Particle"
  })
  maxLifeTime = 0;



  /** m_params.sizes (Vector3) [READWRITE, PERSIST, NOTIFY] */
  @type.vec3
  @meta.ui({
    group: "Particle"
  })
  sizes = vec3.create();



  /** m_params.sizeVariance (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Particle"
  })
  sizeVariance = 0;



  /** m_params.colors[0] (Color) [READWRITE, PERSIST, NOTIFY] */
  @type.color
  @meta.ui({
    group: "Particle"
  })
  color0 = color.create();



  /** m_params.colors[1] (Color) [READWRITE, PERSIST, NOTIFY] */
  @type.color
  @meta.ui({
    group: "Particle"
  })
  color1 = color.create();



  /** m_params.colors[2] (Color) [READWRITE, PERSIST, NOTIFY] */
  @type.color
  @meta.ui({
    group: "Particle"
  })
  color2 = color.create();



  /** m_params.colors[3] (Color) [READWRITE, PERSIST, NOTIFY] */
  @type.color
  @meta.ui({
    group: "Particle"
  })
  color3 = color.create();



  /** m_params.textureIndex (uint32_t) [READWRITE, PERSIST, NOTIFY] */
  @type.uint32
  @meta.ui({
    group: "Particle"
  })
  textureIndex = 0;



  /** m_params.colorMidpoint (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Particle"
  })
  colorMidpoint = 0.5;



  /** m_params.velocityStretchRotation (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Particle"
  })
  velocityStretchRotation = 0;



  /** m_params.drag (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Dynamics"
  })
  drag = 0;



  /** m_params.turbulenceAmplitude (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Dynamics"
  })
  turbulenceAmplitude = 0;



  /** m_params.turbulenceFrequency (uint32_t) [READWRITE, PERSIST, NOTIFY] */
  @type.uint32
  @meta.ui({
    group: "Dynamics"
  })
  turbulenceFrequency = 1;



  /** m_params.gravity (float) [READWRITE, PERSIST, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "Dynamics"
  })
  gravity = 0;

  /** @carbon */
  _id = 0;

  /** @carbon */
  _paramsHash = 0;

  /** @carbon */
  _carryOver = 0;

  /** @carbon */
  _prevPosition = vec3.create();

  /** @carbon */
  _prevVelocity = vec3.create();

  // Persistent native value structs; temporary copies use module scratch.
  /** @carbon */
  _emitter = Tr2GpuSharedEmitter._createEmitter();

  /** @carbon */
  _params = Tr2GpuSharedEmitter._createParams();

  /** @carbon */
  _enabled = true;

  /**
   * m_previousTime (Be::Time, Blue 100ns ticks); -1 until the first Update.
   *
   * @carbon
   */
  _previousTime = -1;

  /**
   * Hashes the native parameter bytes and selects the shared parameter ID.
   *
   * @adapted class fields cannot alias struct members: reads the exposed fields into the emitter and parameter records first.
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    this._ReadParameters();
    this.UpdateHash();
    this.GenerateID();
    return true;
  }

  /**
   * Carbon OnModified (Tr2GpuSharedEmitter.cpp:41-46): rehashes the parameters
   * and regenerates the shared ID.
   *
   * @adapted the Blue members are separate JS fields, so they are first copied
   *   into the packed parameter block Carbon maps them onto directly.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember()
  {
    this._ReadParameters();
    this.UpdateHash();
    this.GenerateID();
    return true;
  }

  /**
   * Turns emission on or off; disabling also clears the spawn-time cursor so
   * re-enabling restarts timing instead of catching up on the idle interval.
   *
   * @implemented
   * @param {boolean} value True to emit.
   * @carbon
   */
  Enable(value)
  {
    this._enabled = !!value;
    if (!this._enabled) this._previousTime = -1;
  }

  /**
   * Reports whether this emitter is currently emitting.
   *
   * @adapted
   * @returns {boolean} True when enabled.
   */
  IsEnabled()
  {
    return this._enabled;
  }

  /**
   * Sets the emission cone axis in place (cpp:81-84).
   *
   * @implemented
   * @param {vec3} value The local direction, copied.
   * @carbon
   */
  SetDirection(value)
  {
    vec3.copy(this.direction, value);
  }

  /**
   * Sets the emitter origin in place (cpp:90-93).
   *
   * @implemented
   * @param {vec3} value The local position, copied.
   * @carbon
   */
  SetPosition(value)
  {
    vec3.copy(this.position, value);
  }

  /**
   * Advances the emitter's clock and motion history (cpp:110-147); the frame
   * delta is TimeAsFloat of the Be::Time tick difference.
   *
   * @adapted authored schema fields are projected onto the native structs at entry.
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The frame's system, time, parent transform, origin shift
   *   and emit count factor.
   * @carbon
   */
  Update(arguments_)
  {
    this._ReadParameters();
    this._Update(arguments_);
  }

  /**
   * Shared Update body after schema projection or unique-emitter scaling.
   *
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The frame's system, time, parent transform, origin shift
   *   and emit count factor; without a system the clock resets.
   * @carbon
   */
  _Update(arguments_)
  {
    if (!arguments_.system)
    {
      this._previousTime = -1;
      return;
    }
    if (!this._enabled) return;
    const firstUpdate = this._previousTime === -1;
    const dt = firstUpdate ? 0 : CcpTime.timeAsFloat(arguments_.time - this._previousTime);
    this._previousTime = arguments_.time;
    if (dt <= 0 && !firstUpdate) return;

    const position = vec3.transformMat4(UPDATE_POSITION, this.position, arguments_.parentTransform);
    const velocity = vec3.set(UPDATE_VELOCITY, 0, 0, 0);
    if (!firstUpdate)
    {
      vec3.subtract(velocity, position, this._prevPosition);
      vec3.subtract(velocity, velocity, arguments_.originShift);
      vec3.scale(velocity, velocity, 1 / dt);
    }
    else
    {
      vec3.subtract(this._prevPosition, position, arguments_.originShift);
    }
    if (this.continuousEmitter)
    {
      const start = vec3.add(UPDATE_START, this._prevPosition, arguments_.originShift);
      this._carryOver = this._SpawnParticles(this._emitter, arguments_, start, position,
        this._prevVelocity, velocity, this._carryOver, Math.min(dt, MAXIMUM_FRAME_TIME));
    }
    vec3.copy(this._prevPosition, position);
    vec3.copy(this._prevVelocity, velocity);
  }

  /**
   * Carbon's point SpawnParticles overload (cpp:149-162); the start/end
   * overload is SpawnParticles__StartEnd. A reusable value copy preserves the
   * continuous emitter's direction history.
   *
   * @adapted no overloading: the body is in _SpawnPoint; the exposed fields are read into the records first.
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The system, parent transform and emit count factor.
   * @param {?vec3} [position=null] The local spawn position; the emitter's position when null.
   * @param {?vec3} [velocity=null] The local velocity to inherit; zero when null.
   * @param {number} [rateModifier=1] Passed on as the time step that scales the emission rate.
   * @carbon
   */
  SpawnParticles(arguments_, position = null, velocity = null, rateModifier = 1)
  {
    this._ReadParameters();
    this._SpawnPoint(arguments_, position, velocity, rateModifier);
  }

  /**
   * Emits along a segment (Tr2GpuSharedEmitter.cpp:165-191). The distinct name
   * also exposes Carbon's second overload explicitly for existing JS callers.
   * Formerly SpawnParticlesSegment.
   *
   * @adapted no overloading: Carbon's start/end overload under a suffixed name, its body in _SpawnSegment; the exposed
   *   fields are read into the records first.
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
    this._SpawnSegment(arguments_, positionStart, positionEnd, velocityStart, velocityEnd, deltaTime);
  }

  /**
   * Point overload body shared with the subclass after parameter scaling.
   *
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The system, parent transform and emit count factor.
   * @param {?vec3} position The local spawn position; the emitter's position when null.
   * @param {?vec3} velocity The local velocity to inherit; zero when null.
   * @param {number} rateModifier Passed on as the time step that scales the emission rate.
   */
  _SpawnPoint(arguments_, position, velocity, rateModifier)
  {
    if (!arguments_.system || !this._enabled) return;
    const transform = arguments_.parentTransform;
    const emitter = Tr2GpuSharedEmitter._copyEmitter(SPAWN_EMITTER, this._emitter);
    const worldPosition = vec3.transformMat4(SPAWN_END, position ?? this.position, transform);
    const worldVelocity = velocity
      ? this._TransformNormal(SPAWN_VELOCITY_END, velocity, transform)
      : vec3.set(SPAWN_VELOCITY_END, 0, 0, 0);
    this._SpawnParticles(emitter, arguments_, worldPosition, worldPosition,
      worldVelocity, worldVelocity, 0, rateModifier);
  }

  /**
   * Segment overload body shared with the subclass after parameter scaling.
   *
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The system, parent transform, origin shift and emit count
   *   factor.
   * @param {?vec3} positionStart The local segment start; the end when null.
   * @param {?vec3} positionEnd The local segment end; the emitter's position when null.
   * @param {?vec3} velocityStart The local velocity at the start.
   * @param {?vec3} velocityEnd The local velocity at the end; both velocities are needed, else zero is used.
   * @param {number} deltaTime The time step in seconds, capped at the maximum frame time.
   */
  _SpawnSegment(arguments_, positionStart, positionEnd, velocityStart, velocityEnd, deltaTime)
  {
    if (!arguments_.system || !this._enabled) return;
    const transform = arguments_.parentTransform;
    const emitter = Tr2GpuSharedEmitter._copyEmitter(SPAWN_EMITTER, this._emitter);
    const end = vec3.transformMat4(SPAWN_END, positionEnd ?? this.position, transform);
    const start = positionStart
      ? vec3.transformMat4(SPAWN_START, positionStart, transform)
      : vec3.copy(SPAWN_START, end);
    if (positionStart) vec3.subtract(start, start, arguments_.originShift);
    const startVelocity = vec3.set(SPAWN_VELOCITY_START, 0, 0, 0);
    const endVelocity = vec3.set(SPAWN_VELOCITY_END, 0, 0, 0);
    if (velocityStart && velocityEnd)
    {
      this._TransformNormal(startVelocity, velocityStart, transform);
      // Fix (Tr2GpuSharedEmitter.cpp:183; Carbon known defect CE-46): Carbon subtracts the frame's origin shift, a
      // position, from the end velocity too, so particles spawned on a frame where the origin shifts get a wrong end
      // velocity; here only the start position takes it.
      this._TransformNormal(endVelocity, velocityEnd, transform);
    }
    this._carryOver = this._SpawnParticles(emitter, arguments_, start, end,
      startVelocity, endVelocity, this._carryOver, Math.min(deltaTime, MAXIMUM_FRAME_TIME));
  }

  /**
   * Carbon's protected SpawnParticles overload, with a distinct JS name.
   *
   * @adapted no overloading: Carbon's protected SpawnParticles overload under its own name.
   * @param {object} emitter The emitter record to fill and emit.
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The system, parent transform and emit count factor.
   * @param {vec3} positionStart The world start of the movement.
   * @param {vec3} positionEnd The world end of the movement.
   * @param {vec3} velocityStart The world velocity at the start.
   * @param {vec3} velocityEnd The world velocity at the end.
   * @param {number} carryOverCount The fractional particle count left from the last spawn.
   * @param {number} deltaTime The time step in seconds.
   * @returns {number} The fractional count to carry over, or 0 when the movement is longer than maxDisplacement.
   * @carbon
   */
  _SpawnParticles(emitter, arguments_, positionStart, positionEnd, velocityStart, velocityEnd, carryOverCount, deltaTime)
  {
    vec3.copy(emitter.position, positionEnd);
    let total = carryOverCount + deltaTime * this.rate * arguments_.emitCountFactor;
    const moveLength = vec3.distance(positionEnd, positionStart);
    if (moveLength > this.maxDisplacement) return 0;
    if (this.emissionDensity > 0) total += Math.min(this.maxEmissionDensity, moveLength * this.emissionDensity);
    carryOverCount = total - Math.floor(total);
    emitter.count = Math.max(Math.trunc(total), 0);
    if (emitter.count)
    {
      vec3.copy(emitter.positionPrevious, positionStart);
      vec3.scale(emitter.velocity, velocityEnd, this.inheritVelocity);
      vec3.scale(emitter.velocityPrevious, velocityStart, this.inheritVelocity);
      vec3.copy(emitter.directionPrevious, emitter.direction);
      this._TransformNormal(emitter.direction, this.direction, arguments_.parentTransform);
      arguments_.system.Emit(emitter, this._id, this._paramsHash, this._params);
    }
    return carryOverCount;
  }

  /**
   * Emits one scaled burst (cpp:236-276). Reusable scratch replaces native
   * stack value copies; the supplied velocity is already in world coordinates.
   *
   * @adapted no struct value copies: fills reusable scratch copies of the emitter and its parameters; the exposed
   *   fields are read into the records first.
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The system and parent transform.
   * @param {vec3} velocity The world velocity of the burst.
   * @param {number} [scale=1] Scales the radius, speeds, sizes and turbulence; a scale other than 1 rehashes the
   *   parameters.
   * @param {number} [rateModifier=1] Multiplies the rate to give the particle count.
   * @carbon
   */
  SpawnOnce(arguments_, velocity, scale = 1, rateModifier = 1)
  {
    if (!arguments_.system || !this._enabled) return;
    this._ReadParameters();
    const emitter = Tr2GpuSharedEmitter._copyEmitter(SPAWN_EMITTER, this._emitter);
    // Carbon quirk: cpp:244 assigns signed int to the uint32 count field.
    emitter.count = Math.trunc(this.rate * rateModifier) >>> 0;
    if (!emitter.count) return;
    emitter.radius *= scale;
    emitter.minSpeed *= scale;
    emitter.maxSpeed *= scale;
    vec3.transformMat4(emitter.position, this.position, arguments_.parentTransform);
    vec3.copy(emitter.positionPrevious, emitter.position);
    vec3.copy(emitter.velocity, velocity);
    vec3.copy(emitter.velocityPrevious, velocity);
    this._TransformNormal(emitter.direction, this.direction, arguments_.parentTransform);
    vec3.copy(emitter.directionPrevious, emitter.direction);
    let id = this._id;
    let hash = this._paramsHash;
    const params = Tr2GpuSharedEmitter._copyParams(SPAWN_PARAMS, this._params);
    if (scale !== 1)
    {
      vec3.scale(params.sizes, params.sizes, scale);
      params.turbulenceAmplitude *= scale;
      params.turbulenceFrequency = Math.trunc(params.turbulenceFrequency / scale) >>> 0;
      hash = this.GetHash(params);
      id = this.GetID(hash);
    }
    arguments_.system.Emit(emitter, id, hash, params);
  }

  /**
   * Selects the parameter-sharing ID from the current native-byte hash.
   *
   * @implemented
   * @carbon
   */
  GenerateID()
  {
    this._id = this.GetID(this._paramsHash);
  }

  /**
   * Carbon's 64-bit-host mask, including its byte-count shift quirk:
   * cpp:74 uses sizeof(uintptr_t)-1, so the cleared bit is 7, not 63.
   * JS hashes are uint32; the unused high native bits are zero.
   *
   * @adapted hashes are uint32 where Carbon's uintptr_t is 64-bit; the same bit 7 is cleared.
   * @param {number} hash The parameter hash.
   * @returns {number} The hash with bit 7 cleared.
   * @carbon
   */
  GetID(hash)
  {
    return (hash & ~128) >>> 0;
  }

  /**
   * Hashes the current CPU parameters without changing the stable ID.
   *
   * @implemented
   * @carbon
   */
  UpdateHash()
  {
    this._paramsHash = this.GetHash(this._params);
  }

  /**
   * Packs EmitterParams (Tr2GpuParticleSystem.h:45-63) into its 132 native
   * little-endian bytes before Carbon's signed-byte FNV-1. JavaScript has no
   * native struct memory to hash; integer fields retain their uint32 bit patterns.
   * All bytes in the module scratch buffer are overwritten before each hash.
   *
   * @adapted no struct memory to hash: packs the parameters into their 132 native bytes first.
   * @param {object} params The particle parameter record.
   * @returns {number} The FNV-1 hash.
   * @carbon
   */
  GetHash(params)
  {
    const data = HASH_DATA;
    data.setFloat32(0, params.minLifeTime, true);
    data.setFloat32(4, params.maxLifeTime, true);
    data.setUint32(8, params.textureIndex, true);
    data.setFloat32(12, params.colorMidpoint, true);
    for (let i = 0; i < 4; i++)
    {
      for (let j = 0; j < 4; j++) data.setFloat32(16 + i * 16 + j * 4, params.colors[i][j], true);
    }
    for (let i = 0; i < 3; i++) data.setFloat32(80 + i * 4, params.sizes[i], true);
    data.setFloat32(92, params.sizeVariance, true);
    data.setFloat32(96, params.drag, true);
    data.setFloat32(100, params.turbulenceAmplitude, true);
    data.setUint32(104, params.turbulenceFrequency, true);
    data.setFloat32(108, params.gravity, true);
    for (let i = 0; i < 3; i++) data.setFloat32(112 + i * 4, params.attractorPosition[i], true);
    data.setFloat32(124, params.attractorStrength, true);
    data.setFloat32(128, params.velocityStretchRotation, true);
    return ccpHashFnv1(HASH_BYTES);
  }

  /**
   * Projects flat schema fields onto Carbon's structs without allocating.
   * Deliberate divergence: native Blue properties address struct members,
   * whereas JS direct writes and vector mutations bypass OnModified. In
   * particular, TriValueBinding animates the non-notifying shape fields, so
   * projection must run at call entry, not just on notifications. It does not
   * rehash or replace native motion history and the transformed world attractor.
   */
  _ReadParameters()
  {
    const emitter = this._emitter;
    emitter.radius = this.radius;
    emitter.angle = this.angle;
    emitter.innerAngle = this.innerAngle;
    emitter.minSpeed = this.minSpeed;
    emitter.maxSpeed = this.maxSpeed;
    const params = this._params;
    params.minLifeTime = this.minLifeTime;
    params.maxLifeTime = this.maxLifeTime;
    params.textureIndex = this.textureIndex;
    params.colorMidpoint = this.colorMidpoint;
    params.sizeVariance = this.sizeVariance;
    params.drag = this.drag;
    params.turbulenceAmplitude = this.turbulenceAmplitude;
    params.turbulenceFrequency = this.turbulenceFrequency;
    params.gravity = this.gravity;
    params.velocityStretchRotation = this.velocityStretchRotation;
    vec3.copy(params.sizes, this.sizes);
    color.copy(params.colors[0], this.color0);
    color.copy(params.colors[1], this.color1);
    color.copy(params.colors[2], this.color2);
    color.copy(params.colors[3], this.color3);
  }

  /**
   * Native XMVector3TransformNormal, writing into caller-owned storage.
   *
   * @param {vec3} out Receives the result.
   * @param {vec3} value The direction.
   * @param {mat4} matrix The transform; its translation is ignored.
   * @returns {vec3} out.
   */
  _TransformNormal(out, value, matrix)
  {
    const x = value[0], y = value[1], z = value[2];
    return vec3.set(out,
      matrix[0] * x + matrix[4] * y + matrix[8] * z,
      matrix[1] * x + matrix[5] * y + matrix[9] * z,
      matrix[2] * x + matrix[6] * y + matrix[10] * z);
  }

  /**
   * Copies Carbon's emitter and particle-parameter structs whole (cpp:99-108): the exposed members go onto the
   * schema-backed fields in one event-free write and are projected into the native structs, the rest is copied
   * into the native structs directly; then the structs are hashed once.
   *
   * @adapted fields cannot alias struct members: the exposed members are copied onto the fields, then projected.
   * @param {number} rate The emission rate, in particles per second.
   * @param {object} emitterData The whole emitter struct (Tr2GpuParticleSystem::Emitter).
   * @param {object} paramsData The whole parameter struct (Tr2GpuParticleSystem::EmitterParams); attractorStrength
   *   is also written to the field on subclasses that expose it.
   * @carbon
   */
  Setup(rate, emitterData, paramsData)
  {
    const colors = paramsData.colors;
    const values = {
      rate,
      radius: emitterData.radius,
      angle: emitterData.angle,
      innerAngle: emitterData.innerAngle,
      minSpeed: emitterData.minSpeed,
      maxSpeed: emitterData.maxSpeed,
      minLifeTime: paramsData.minLifeTime,
      maxLifeTime: paramsData.maxLifeTime,
      textureIndex: paramsData.textureIndex,
      colorMidpoint: paramsData.colorMidpoint,
      color0: colors[0],
      color1: colors[1],
      color2: colors[2],
      color3: colors[3],
      sizes: paramsData.sizes,
      sizeVariance: paramsData.sizeVariance,
      drag: paramsData.drag,
      turbulenceAmplitude: paramsData.turbulenceAmplitude,
      turbulenceFrequency: paramsData.turbulenceFrequency,
      gravity: paramsData.gravity,
      velocityStretchRotation: paramsData.velocityStretchRotation
    };
    if ("attractorStrength" in this)
    {
      values.attractorStrength = paramsData.attractorStrength;
    }

    // Carbon memcpys both structs (Tr2GpuSharedEmitter.cpp:99-108); the exposed
    // fields stand in for them here, vectors copied into their existing storage.
    const items = Object.entries(values);
    for (let i = 0; i < items.length; i++)
    {
      const entry = items[i];
      const name = entry[0];
      const value = entry[1];
      if (ArrayBuffer.isView(this[name])) this[name].set(value);
      else this[name] = value;
    }
    this._ReadParameters();
    const list = ["position", "positionPrevious", "direction", "directionPrevious", "velocity", "velocityPrevious", "unused"];
    for (let j = 0; j < list.length; j++)
    {
      const name = list[j];
      vec3.copy(this._emitter[name], emitterData[name]);
    }
    this._emitter.count = emitterData.count;
    this._emitter.emitterSeed = emitterData.emitterSeed;
    vec3.copy(this._params.attractorPosition, paramsData.attractorPosition);
    this._params.attractorStrength = paramsData.attractorStrength;

    this.UpdateHash();
    this.GenerateID();
  }

  /**
   * Carbon's GPU emitter thread-safety hook is intentionally empty.
   *
   * @implemented
   * @carbon
   */
  SetThreadSafeFlag()
  {
  }

  /**
   * Allocates a native emitter record once for instance state or module scratch.
   *
   * @returns {object} A zeroed emitter record.
   */
  static _createEmitter()
  {
    return {
      position: vec3.create(), count: 0, positionPrevious: vec3.create(), radius: 0,
      direction: vec3.create(), angle: 0, directionPrevious: vec3.create(), emitterSeed: 0,
      velocity: vec3.create(), minSpeed: 0, velocityPrevious: vec3.create(), maxSpeed: 0,
      innerAngle: 0, unused: vec3.create()
    };
  }

  /**
   * Allocates native parameter defaults once for instance state or module scratch.
   *
   * @returns {object} A particle parameter record with Carbon's defaults.
   */
  static _createParams()
  {
    return {
      minLifeTime: 0, maxLifeTime: 0, textureIndex: 0, colorMidpoint: 0.5,
      colors: [color.create(), color.create(), color.create(), color.create()],
      sizes: vec3.create(), sizeVariance: 0, drag: 0, turbulenceAmplitude: 0,
      turbulenceFrequency: 1, gravity: 0, attractorPosition: vec3.create(),
      attractorStrength: 0, velocityStretchRotation: 0
    };
  }

  /**
   * Models native Emitter value assignment without allocating JS storage.
   *
   * @param {object} out The emitter record to fill.
   * @param {object} value The emitter record to copy.
   * @returns {object} out.
   */
  static _copyEmitter(out, value)
  {
    vec3.copy(out.position, value.position);
    out.count = value.count;
    vec3.copy(out.positionPrevious, value.positionPrevious);
    out.radius = value.radius;
    vec3.copy(out.direction, value.direction);
    out.angle = value.angle;
    vec3.copy(out.directionPrevious, value.directionPrevious);
    out.emitterSeed = value.emitterSeed;
    vec3.copy(out.velocity, value.velocity);
    out.minSpeed = value.minSpeed;
    vec3.copy(out.velocityPrevious, value.velocityPrevious);
    out.maxSpeed = value.maxSpeed;
    out.innerAngle = value.innerAngle;
    vec3.copy(out.unused, value.unused);
    return out;
  }

  /**
   * Models native EmitterParams value assignment without allocating JS storage.
   *
   * @param {object} out The parameter record to fill.
   * @param {object} value The parameter record to copy.
   * @returns {object} out.
   */
  static _copyParams(out, value)
  {
    out.minLifeTime = value.minLifeTime;
    out.maxLifeTime = value.maxLifeTime;
    out.textureIndex = value.textureIndex;
    out.colorMidpoint = value.colorMidpoint;
    for (let i = 0; i < 4; i++) color.copy(out.colors[i], value.colors[i]);
    vec3.copy(out.sizes, value.sizes);
    out.sizeVariance = value.sizeVariance;
    out.drag = value.drag;
    out.turbulenceAmplitude = value.turbulenceAmplitude;
    out.turbulenceFrequency = value.turbulenceFrequency;
    out.gravity = value.gravity;
    vec3.copy(out.attractorPosition, value.attractorPosition);
    out.attractorStrength = value.attractorStrength;
    out.velocityStretchRotation = value.velocityStretchRotation;
    return out;
  }
}

// Native Emit copies its inputs synchronously (Tr2GpuParticleSystem.cpp:716-729).
// These buffers model stack temporaries for that non-reentrant call chain;
// systems must own their queued request data, not retain these input records.
// Unique scaling uses separate scratch because it surrounds shared spawning.
const SPAWN_EMITTER = Tr2GpuSharedEmitter._createEmitter();
const SPAWN_PARAMS = Tr2GpuSharedEmitter._createParams();
const UPDATE_POSITION = vec3.create();
const UPDATE_VELOCITY = vec3.create();
const UPDATE_START = vec3.create();
const SPAWN_START = vec3.create();
const SPAWN_END = vec3.create();
const SPAWN_VELOCITY_START = vec3.create();
const SPAWN_VELOCITY_END = vec3.create();
const HASH_BYTES = new Uint8Array(132);
const HASH_DATA = new DataView(HASH_BYTES.buffer);

