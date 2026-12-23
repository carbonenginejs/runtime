// Source: trinity/trinity/TriObserverLocal.h
// Source: trinity/trinity/TriObserverLocal.cpp
// Source: trinity/trinity/TriObserverLocal_Blue.cpp
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { ITriObserverLocal } from "../../../blue/interfaces/ITriObserverLocal.js";
import { type } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";


/**
 * Holds an audio or placement observer at a fixed local position and facing
 * inside an object, and republishes it in world space as the object moves.
 * Interface queries answer the class itself, ITriObserverLocal and IInitialize; it maps no INotify.
 */
@be.define({
  name: "TriObserverLocal",
  // TriObserverLocal.h:16-18: the C++ base list, in Carbon's order.
  inherit: [ ITriObserverLocal, IInitialize ],
  // TriObserverLocal_Blue.cpp:11-20, in Carbon's order.
  interfaces: [ ITriObserverLocal, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "front", be.READWRITE | be.PERSIST ],
    [ be.PROP, "mute" ],
    [ be.ATTR, "observer", be.PERSISTONLY, "_observer" ],
    [ be.PROP, "observer" ]
  ]
})
export class TriObserverLocal extends ITriObserverLocal
{
  /**
   * Label identifying this local observer binding (native std::string m_name).
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * Observer position in object-local coordinates (native Vector3 m_position).
   * @type {Float32Array}
   */
  @type.vec3
  position = vec3.create();

  /**
   * Object-local facing direction, initially +Z (native Vector3 m_front).
   * @type {Float32Array}
   */
  @type.vec3
  front = vec3.fromValues(0, 0, 1);

  /**
   * Backing state for the live mute property and native GetMute/SetMute pair (bool m_mute).
   * @type {boolean}
   * @carbon
   */
  _mute = false;

  /**
   * Gets native mute state. @returns {boolean} Current mute state.
   *
   * @implemented
   */
  @type.boolean
  get mute()
  {
    return this.GetMute();
  }

  /**
   * Applies mute through the native setter. @param {boolean} value Mute state.
   *
   * @implemented
   */
  set mute(value)
  {
    this.SetMute(value);
  }

  /**
   * m_observer (TriObserverLocal.h:53): the placement observer receiving the transformed position and orientation.
   * Readers write it directly (PERSISTONLY); the observer property goes through SetObserver.
   * @type {IBluePlacementObserver|null}
   */
  @type.object.ref("IBluePlacementObserver")
  _observer = null;

  /**
   * observer (MAP_PROPERTY, TriObserverLocal_Blue.cpp:20): Carbon's property over GetObserver/SetObserver.
   *
   * @returns {object|null} What `GetObserver` returns: the `IBluePlacementObserver`, or null.
   * @implemented
   */
  @type.object.ref("IBluePlacementObserver")
  get observer()
  {
    return this.GetObserver();
  }

  /**
   * @implemented
   * @param {IBluePlacementObserver|null} value Placement observer.
   */
  set observer(value)
  {
    this.SetObserver(value);
  }

  /**
   * m_parentBall (TriObserverLocal.h:54): the observer cast to ITr2AudParentBall, null when the observer is not an
   * audio emitter. Nothing assigns it yet: the cast in SetObserver and Initialize is not ported.
   * @type {object|null}
   * @carbon
   */
  _parentBall = null;

  /**
   * Transforms the local position and front vector by the given world transform
   * and pushes the resulting placement to the observer; a degenerate front falls
   * back to +Z with +Y up. A present observer requires UpdatePlacement.
   * JavaScript returns a boolean and leases invocation-local pooled vectors,
   * released even on nested calls or failure; the native method returns void.
   *
   * @adapted JavaScript has no stack vectors: the three temporaries are leased from the pool and returned in a finally,
   *   two of them tested for null first. Answers whether an observer was updated where Carbon returns nothing
   * @param {Float32Array} worldTransform World matrix.
   * @returns {boolean} Whether an observer was updated.
   * @carbon
   */
  Update(worldTransform)
  {
    if (!this._observer) return false;
    const position = vec3.alloc();
    let front = null;
    let up = null;
    try
    {
      front = vec3.alloc();
      up = vec3.alloc();
      vec3.transformMat4(position, this.position, worldTransform);
      TriObserverLocal._TransformNormal(front, this.front, worldTransform);
      if (vec3.squaredLength(front) < 1e-10)
      {
        vec3.set(front, 0, 0, 1);
        vec3.set(up, 0, 1, 0);
      }
      else
      {
        TriObserverLocal._TransformNormal(up, TriObserverLocal._up, worldTransform);
      }
      this._observer.UpdatePlacement(front, up, position);
      return true;
    }
    finally
    {
      if (up) vec3.unalloc(up);
      if (front) vec3.unalloc(front);
      vec3.unalloc(position);
    }
  }

  /**
   * Tells an audio emitter observer which ball it is mounted on; does nothing for other observers.
   * Carbon: TriObserverLocal::SetParentBall (cpp:46-52).
   *
   * @implemented
   * @param {object|null} ball The owner's translation curve, or null when it has none.
   * @returns {void}
   * @carbon
   */
  SetParentBall(ball)
  {
    if (this._parentBall)
    {
      this._parentBall.SetParentBall(ball);
    }
  }

  /**
   * Carbon TriObserverLocal::GetDebugOptions (cpp:108-114): forwards to the
   * observer when it is debug-renderable.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    const renderable = BeClasses.DynamicCast(this._observer, ITr2DebugRenderable);
    if (renderable)
    {
      renderable.GetDebugOptions(options);
    }
  }

  /**
   * Carbon TriObserverLocal::RenderDebugInfo (cpp:116-123): forwards to the
   * observer when it is debug-renderable.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    const renderable = BeClasses.DynamicCast(this._observer, ITr2DebugRenderable);
    if (renderable)
    {
      renderable.RenderDebugInfo(renderer);
    }
  }

  /**
   * Gets the bound placement observer. @returns {object|null} Observer.
   *
   * @implemented
   * @carbon
   */
  GetObserver()
  {
    return this._observer;
  }

  /**
   * Binds the placement observer that Update drives; the mute state is not
   * reapplied to the new observer. Carbon: TriObserverLocal::SetObserver (cpp:59-63).
   *
   * @notImplemented the ITr2AudParentBall cast (cpp:62): the interface is not ported.
   * @param {object|null} observer Placement observer.
   * @returns {void}
   * @carbon
   */
  SetObserver(observer)
  {
    this._observer = observer;

    // @notImplemented m_parentBall = dynamic_cast<ITr2AudParentBall*>( m_observer.p ) (cpp:62): ITr2AudParentBall is not ported.
  }

  /**
   * Copies the observer's object-local position; the caller's vector is not
   * retained.
   *
   * @implemented
   * @param {Float32Array|number[]} position Local position.
   * @returns {void}
   * @carbon
   */
  SetPosition(position)
  {
    vec3.copy(this.position, position);
  }

  /**
   * Copies the observer's object-local facing direction; the caller's vector is
   * not retained.
   *
   * @implemented
   * @param {Float32Array|number[]} front Local facing vector.
   * @returns {void}
   * @carbon
   */
  SetFront(front)
  {
    vec3.copy(this.front, front);
  }

  /**
   * Gets mute state. @returns {boolean} Whether the observer is muted.
   *
   * @implemented
   * @carbon
   */
  GetMute()
  {
    return this._mute;
  }

  /**
   * Mutes or unmutes the bound observer, doing nothing and returning false when
   * the state is already what was asked for. JavaScript coerces to bool and
   * returns a change flag; a registered nominal audio contract replaces native
   * dynamic_cast without loading the optional audio module.
   *
   * @adapted Ours: the emitter class is found by its registered name, so the optional audio layer is not imported, and
   *   no emitter is found when the name is not registered. The argument is coerced to a boolean, and the answer is
   *   whether the stored state changed where Carbon returns nothing
   * @param {boolean} mute Desired state.
   * @returns {boolean} Whether the stored state changed.
   * @carbon
   */
  SetMute(mute)
  {
    const next = !!mute;
    if (next === this._mute)
    {
      return false;
    }

    this._mute = next;
    const contract = getRegisteredConstructor("ITr2AudEmitter");
    const emitter = contract ? BeClasses.DynamicCast(this._observer, contract) : null;
    if (emitter)
    {
      if (next) emitter.Mute();
      else emitter.Unmute();
    }
    return true;
  }

  /**
   * IInitialize: called once after a reader has written every member. Carbon: TriObserverLocal::Initialize
   * (cpp:102-106), which caches the observer's ITr2AudParentBall cast and returns true.
   *
   * @notImplemented the ITr2AudParentBall cast (cpp:104): the interface is not ported.
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    // @notImplemented m_parentBall = dynamic_cast<ITr2AudParentBall*>( m_observer.p ) (cpp:104): ITr2AudParentBall is not ported.

    return true;
  }

  /**
   * Transforms a direction by the transform's upper 3x3, ignoring translation,
   * and writes it into out.
   * @param {Float32Array} out Destination.
   * @param {Float32Array|number[]} value Direction.
   * @param {Float32Array} transform Matrix.
   * @returns {Float32Array} The destination.
   */
  static _TransformNormal(out, value, transform)
  {
    const x = value[0];
    const y = value[1];
    const z = value[2];
    out[0] = transform[0] * x + transform[4] * y + transform[8] * z;
    out[1] = transform[1] * x + transform[5] * y + transform[9] * z;
    out[2] = transform[2] * x + transform[6] * y + transform[10] * z;
    return out;
  }

  /**
   * Shared local +Y axis transformed by Update; adapts Carbon's temporary up vector.
   * @type {number[]}
   */
  static _up = [0, 1, 0];
}

/**
 * Sends an audio event to an observer's emitter when the observed object
 * satisfies the registered nominal audio contract. This adapts native
 * dynamic_cast without importing the optional audio layer.
 * @param {ITriObserverLocal|null} observer Local observer.
 * @param {string} audioEvent Event name.
 * @returns {void}
 */
export function SendEventToAudEmitter(observer, audioEvent)
{
  if (!observer) return;
  const contract = getRegisteredConstructor("ITr2AudEmitter");
  const emitter = contract ? BeClasses.DynamicCast(observer.GetObserver(), contract) : null;
  if (emitter) emitter.SendEvent(audioEvent);
}

