import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { IRoot } from "../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
import { INotify } from "../../blue/exposure/INotify.js";
import { ITr2DebugRenderable } from "../../global/interfaces/ITr2DebugRenderable.js";
import { IWorldPosition } from "../core/IWorldPosition.js";
// Source: trinity/trinity/Eve/AudioGameObject.h
// Source: trinity/trinity/Eve/AudioGameObject.cpp
import { IsMatch, BlueList } from "#blue";
import { IInitialize } from "../../blue/exposure/IInitialize.js";
import { mat4 } from "#math/mat4";
import { IEveSpaceObject2 } from "./IEveSpaceObject2.js";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { getRegisteredConstructor } from "../../global/blueexposure/registry.js";
import { ITr2DebugRenderer2, Tr2DebugColor, Tr2DebugObjectReference } from "#interfaces";
import { Tr2ExternalParameter } from "../core/binding/Tr2ExternalParameter.js";


/**
 * A freely placed audio emitter driven by its own translation and rotation
 * curves, so a sound can sit anywhere in a scene without being attached to an
 * asset.
 */
@be.define({
  name: "AudioGameObject",
  // AudioGameObject.h:37-42: the C++ base list, in Carbon's order.
  inherit: [ IWorldPosition, IEveSpaceObject2, IInitialize, ITr2DebugRenderable, INotify ],
  interfaces: [ IEveSpaceObject2, IInitialize, IWorldPosition, ITr2DebugRenderable, INotify ],
  members: [
    [ be.ATTR, "audioEmitter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "externalParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mute", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP ],
    [ be.METHOD, "GetAudioEmitter", be.WRAP ],
    [ be.METHOD, "SetEmitterName", be.WRAP ],
    [ be.METHOD, "PlayAudioEvent", be.WRAP ]
  ]
})
export class AudioGameObject extends IRoot
{
  /** @carbon */
  _worldTransform = mat4.create();


  @type.object.ref("ITr2AudEmitter")
  audioEmitter = null;


  @type.object.ref("ITriVectorFunction")
  translationCurve = null;


  @type.object.ref("ITriQuaternionFunction")
  rotationCurve = null;


  @type.list("Tr2ExternalParameter")
  externalParameters = new BlueList(Tr2ExternalParameter, { className: "Tr2ExternalParameter" });


  @type.quat
  rotation = quat.create();


  @type.vec3
  translation = vec3.create();


  @type.boolean
  mute = false;


  @type.string
  name = "";

  @type.boolean
  display = true;

  /**
   * Creates the emitter from the registered AudEmitter class if there is not one
   * already, places it at the object's current world position, and reports
   * whether the emitter accepted initialization.
   *
   * @carbon
   */

  Initialize()
  {
    if (this.audioEmitter) return true;
    const Emitter = getRegisteredConstructor("AudEmitter");
    if (!Emitter) return false;
    this.audioEmitter = new Emitter();
    this.UpdateWorldTransform(0);
    const position = this.GetWorldPosition(vec3.create());
    this.audioEmitter.Initialize__WithParameters(this.name || "audio_object", "", position);
    this._SetEmitterPosition(position);
    return true;
  }

  /**
   * Post-hydration hook; runs Initialize.
   *
   * @adapted
   */
  __init__()
  {
    return this.Initialize();
  }

  /**
   * The emitter this object drives, or null before Initialize has run.
   *
   * @implemented
   */
  GetAudioEmitter()
  {
    return this.audioEmitter;
  }

  /**
   * Renames the underlying emitter without touching this object's own name
   * field.
   *
   * @implemented
   */
  SetEmitterName(name)
  {
    this.audioEmitter?.SetName(String(name));
  }

  /**
   * Sends a named event to the emitter and returns the identifier it hands back,
   * or 0 when there is no emitter or no event name.
   *
   * @implemented
   */
  PlayAudioEvent(eventName)
  {
    if (!this.audioEmitter || !eventName) return 0;
    return this.audioEmitter.SendEvent(String(eventName)) ?? 0;
  }

  /**
   * Applies a changed mute flag or name to the emitter after a model update.
   *
   * @carbon
   */

  OnModified(value = null)
  {
    if (IsMatch(value, "mute"))
    {
      this.audioEmitter?.[this.mute ? "Mute" : "Unmute"]();
    }
    if (IsMatch(value, "name"))
    {
      this.SetEmitterName(this.name || "audio_object");
    }
    return true;
  }

  /**
   * Re-evaluates the transform curves for the frame and pushes the resulting
   * position and orientation to the emitter, unless the object is muted.
   *
   * @carbon
   */

  UpdateSyncronous(updateContext = null)
  {
    this.UpdateWorldTransform(updateContext.GetTime());
    if (this.audioEmitter && !this.mute)
    {
      this._SetEmitterPosition(this.GetWorldPosition(AudioGameObject.scratch.vec3_0));
    }
  }

  /**
   * IEveSpaceObject2 asynchronous phase; the object does all of its work
   * synchronously.
   *
   * @carbon
   */

  UpdateAsyncronous(_updateContext = null)
  {
  }

  /**
   * IEveSpaceObject2 hook; an audio object has nothing to cull.
   *
   * @carbon
   */

  UpdateVisibility(_updateContext, _parentTransform)
  {
  }

  /**
   * IEveSpaceObject2 hook; an audio object contributes no renderables.
   *
   * @adapted
   * @carbon
   */

  GetRenderables__Impostors(_renderables, _impostors)
  {
  }

  /**
   * Reports a unit sphere at the object's world position, so scene traversal has something to place it by.
   * @param {Array} out - caller-owned packed (x, y, z, radius), overwritten
   * @carbon
   */

  GetBoundingSphere(out)
  {
    const position = this.GetWorldPosition(vec3.create());
    vec4.set(out, position[0], position[1], position[2], 1);
    return true;
  }

  /**
   * Copies the transform stamped by the last UpdateWorldTransform.
   * @param {Array} out - caller-owned mat4
   * @returns {Array} out
   * @carbon
   */

  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this._worldTransform);
  }

  /**
   * Copies the translation of the transform stamped by the last UpdateWorldTransform.
   * @param {Array} out - caller-owned vec3
   * @returns {Array} out
   * @carbon
   */

  GetWorldPosition(out)
  {
    return mat4.getTranslation(out, this._worldTransform);
  }

  /**
   * Copies the normalized rotation of the transform stamped by the last UpdateWorldTransform.
   * @param {Array} out - caller-owned quat
   * @returns {Array} out
   * @carbon
   */

  GetWorldRotation(out)
  {
    return quat.normalize(out, mat4.getRotation(out, this._worldTransform));
  }

  /**
   * Reports a fixed unit cube; the object has no geometry, but scene code
   * expects a box.
   *
   * @carbon
   */

  GetLocalBoundingBox(outMin, outMax)
  {
    vec3.set(outMin, -1, -1, -1);
    vec3.set(outMax, 1, 1, 1);
    return true;
  }

  /**
   * Rebuilds the world transform from the authored translation and rotation after letting the transform curves overwrite them at the given time.
   * @returns {Array} the object's own matrix, valid only until the next call
   * @carbon
   */

  UpdateWorldTransform(time)
  {
    const { vec3_0, quat_0 } = AudioGameObject.scratch;
    // Carbon samples each ball curve through its Be::Time overload, or keeps the authored value (cpp:150-170).
    if (this.translationCurve) this.translationCurve.Update__Ticks(time, vec3_0);
    else vec3.copy(vec3_0, this.translation);
    if (this.rotationCurve) this.rotationCurve.Update__Ticks(time, quat_0);
    else quat.copy(quat_0, this.rotation);
    mat4.fromRotationTranslation(this._worldTransform, quat_0, vec3_0);
    return this._worldTransform;
  }

  /**
   * Carbon AudioGameObject::UpdateModelCenterWorldPosition (AudioGameObject.cpp:95-100;
   * AudioGameObject.h:63): brings the world transform up to t, then takes the
   * translation of the authored rotation and translation composed with that
   * world transform.
   *
   * @implemented
   * @param {vec3} position - receives the world-space model centre
   * @param {number} t - the time to update to, in Blue ticks
   * @returns {vec3} position
   * @carbon
   */

  UpdateModelCenterWorldPosition(position, t)
  {
    this.UpdateWorldTransform(t);

    const { mat4_0, mat4_1 } = AudioGameObject.scratch;
    mat4.fromRotationTranslation(mat4_0, this.rotation, this.translation);
    // Carbon (row-vector): TransformationMatrix( Vector3( 1, 1, 1 ), m_rotation, m_translation ) * m_worldTransform.
    mat4.multiply(mat4_1, this._worldTransform, mat4_0);
    return mat4.getTranslation(position, mat4_1);
  }

  /**
   * Carbon AudioGameObject::GetModelCenterWorldPosition (AudioGameObject.cpp:102-106;
   * AudioGameObject.h:64): the translation of the authored rotation and
   * translation composed with the last world transform, without advancing the
   * curves.
   *
   * @implemented
   * @param {vec3} position - receives the world-space model centre
   * @returns {vec3} position
   * @carbon
   */

  GetModelCenterWorldPosition(position)
  {
    const { mat4_0, mat4_1 } = AudioGameObject.scratch;
    mat4.fromRotationTranslation(mat4_0, this.rotation, this.translation);
    // Carbon (row-vector): TransformationMatrix( Vector3( 1, 1, 1 ), m_rotation, m_translation ) * m_worldTransform.
    mat4.multiply(mat4_1, this._worldTransform, mat4_0);
    return mat4.getTranslation(position, mat4_1);
  }

  /**
   * Carbon AudioGameObject::GetDebugOptions (AudioGameObject.cpp:173-181):
   * "Audio Speaker", then whatever the emitter offers when it is
   * debug-renderable.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */

  GetDebugOptions(options)
  {
    options.add("Audio Speaker");

    const tmp = CjsGraph.cast(this.audioEmitter, ITr2DebugRenderable);
    if (tmp)
    {
      tmp.GetDebugOptions(options);
    }
  }

  /**
   * Carbon AudioGameObject::RenderDebugInfo (AudioGameObject.cpp:183-196):
   * under "Audio Speaker", a wireframe speaker of size 30 and 5 segments at the
   * world transform; then the emitter draws its own debug info when it is
   * debug-renderable.
   *
   * Carbon also builds RotationMatrix( m_rotation ) and takes its Z axis
   * (cpp:187-188) but never reads either; those dead locals are not ported.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */

  RenderDebugInfo(renderer)
  {
    if (renderer.HasOption(this, "Audio Speaker"))
    {
      renderer.DrawAudioSpeaker(
        Tr2DebugObjectReference.create__Object(this),
        this._worldTransform,
        30,
        5,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xffff00ff));
    }

    const tmp = CjsGraph.cast(this.audioEmitter, ITr2DebugRenderable);
    if (tmp)
    {
      tmp.RenderDebugInfo(renderer);
    }
  }

  /**
   * IEveSpaceObject2 hook (AudioGameObject.cpp:91-93): an audio game object is
   * not rendered, so it contributes nothing to a child's per-object records and
   * Carbon's body is empty. Present so a child parented to one can call it.
   *
   * @adapted
   * @carbon
   */

  GetPerObjectStructs(_vsData, _psData)
  {
  }

  /**
   * Pushes a position to the emitter together with the object's front and top
   * axes rotated into world space, which is what gives the sound its
   * orientation.
   */
  _SetEmitterPosition(position)
  {
    const { quat_0, vec3_1, vec3_2 } = AudioGameObject.scratch;
    this.GetWorldRotation(quat_0);
    vec3.transformQuat(vec3_1, AudioGameObject.FRONT, quat_0);
    vec3.transformQuat(vec3_2, AudioGameObject.TOP, quat_0);
    this.audioEmitter.SetPosition(vec3_1, vec3_2, position);
  }

  static FRONT = Object.freeze([0, 1, 0]);
  static TOP = Object.freeze([0, 0, 1]);

  static scratch = {
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    quat_0: quat.create(),
    mat4_0: mat4.create(),
    mat4_1: mat4.create()
  };
}
