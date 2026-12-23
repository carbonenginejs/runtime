
import { exposure as be } from "#be";
import { INotify } from "#exposure/interfaces/INotify";
import { ITr2DebugRenderable } from "../../blue/interfaces/ITr2DebugRenderable.js";
import { IWorldPosition } from "../core/IWorldPosition.js";
// Source: trinity/trinity/Eve/AudioGameObject.h
// Source: trinity/trinity/Eve/AudioGameObject.cpp
import { IsMatch, BlueList, blue } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { mat4 } from "#math/mat4";
import { IEveSpaceObject2 } from "./IEveSpaceObject2.js";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { ITr2DebugRenderer2 } from "../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../blue/interfaces/Tr2DebugObjectReference.js";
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
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mute", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "translationCurve", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "rotationCurve", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "externalParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "audioEmitter", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "GetAudioEmitter", be.WRAP ],
    [ be.METHOD, "SetEmitterName", be.WRAP ],
    [ be.METHOD, "PlayAudioEvent", be.WRAP ]
  ]
})
export class AudioGameObject extends IWorldPosition
{
  /** @carbon */
  _worldTransform = mat4.create();


  /** m_audioEmitter (ITr2AudEmitterPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2AudEmitter")
  audioEmitter = null;

  /** m_ballPosition (ITriVectorFunctionPtr) [READWRITE, PERSIST]: the function for animated position updates. */
  @type.object.ref("ITriVectorFunction")
  translationCurve = null;

  /** m_ballRotation (ITriQuaternionFunctionPtr) [READWRITE, PERSIST]: the function for animated rotation updates. */
  @type.object.ref("ITriQuaternionFunction")
  rotationCurve = null;


  /** m_externalParameters (PTr2ExternalParameterVector) [READ, PERSIST] */
  @type.list("Tr2ExternalParameter")
  externalParameters = new BlueList();


  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();


  /** m_translation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  translation = vec3.create();


  /** m_mute (bool) [READWRITE, NOTIFY] */
  @type.boolean
  mute = false;


  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /**
   * Creates the emitter from the registered AudEmitter class if there is not one
   * already, initializes it at the object's world position for the current frame,
   * and sends it the placement when the object has a translation or a translation
   * curve, as upstream trinity 43bcc9caf does (AudioGameObject.cpp:24-45 there).
   *
   * @carbon
   * @returns {boolean} True once the object has an emitter; false when no AudEmitter class is registered.
   */
  Initialize()
  {
    if (this.audioEmitter) return true;
    const Emitter = getRegisteredConstructor("AudEmitter");
    if (!Emitter) return false;
    this.audioEmitter = new Emitter();
    this.UpdateWorldTransform(blue.os.GetCurrentFrameTime());
    const position = this.GetWorldPosition(vec3.create());
    this.audioEmitter.Initialize__WithParameters(this.name || "audio_object", "", position);

    const translation = this.translation;
    if (this.translationCurve || translation[0] !== 0 || translation[1] !== 0 || translation[2] !== 0)
    {
      this.SendPlacementToEmitter();
    }
    return true;
  }

  /**
   * The emitter this object drives, or null before Initialize has run.
   *
   * @implemented
   * @returns {ITr2AudEmitter|null} The emitter, or null before Initialize has run.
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
   * @param {string} name The new emitter name.
   */
  SetEmitterName(name)
  {
    if (this.audioEmitter !== null) this.audioEmitter.SetName(String(name));
  }

  /**
   * Sends a named event to the emitter and returns the identifier it hands back,
   * or 0 when there is no emitter or no event name.
   *
   * @implemented
   * @param {string} eventName The audio event to trigger.
   * @returns {number} The playing id the emitter returns, or 0 when there is no emitter or no event name.
   */
  PlayAudioEvent(eventName)
  {
    if (!this.audioEmitter || !eventName) return 0;
    return this.audioEmitter.SendEvent(String(eventName));
  }

  /**
   * Applies a changed mute flag or name to the emitter after a model update, and
   * sends a changed translation, rotation or curve to it at once, as upstream
   * trinity 43bcc9caf does (AudioGameObject.cpp:229-233 there).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} value The changed member, matched by name with IsMatch.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "mute"))
    {
      if (this.audioEmitter !== null)
      {
        if (this.mute) this.audioEmitter.Mute();
        else this.audioEmitter.Unmute();
      }
    }
    if (IsMatch(value, "name"))
    {
      this.SetEmitterName(this.name || "audio_object");
    }
    if (IsMatch(value, "translation") || IsMatch(value, "rotation") || IsMatch(value, "translationCurve") || IsMatch(value, "rotationCurve"))
    {
      this.UpdateWorldTransform(blue.os.GetCurrentFrameTime());
      this.SendPlacementToEmitter();
    }
    return true;
  }

  /**
   * Re-evaluates the transform curves for the frame and pushes the resulting
   * position and orientation to the emitter, unless the object is muted.
   *
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the time.
   */
  UpdateSyncronous(updateContext = null)
  {
    this.UpdateWorldTransform(updateContext.GetTime());
    this.SendPlacementToEmitter();
  }

  /**
   * IEveSpaceObject2 asynchronous phase; the object does all of its work
   * synchronously.
   *
   * @carbon
   * @param {EveUpdateContext} _updateContext Unused.
   */
  UpdateAsyncronous(_updateContext = null)
  {
  }

  /**
   * IEveSpaceObject2 hook; an audio object has nothing to cull.
   *
   * @carbon
   * @param {EveUpdateContext} _updateContext Unused.
   * @param {mat4} _parentTransform Unused.
   */
  UpdateVisibility(_updateContext, _parentTransform)
  {
  }

  /**
   * IEveSpaceObject2 hook; an audio object contributes no renderables.
   *
   * @implemented
   * @carbon
   * @param {Array} _renderables Unused; nothing is added.
   * @param {object|null} _impostors The impostor manager; unused.
   */
  GetRenderables__Impostors(_renderables, _impostors)
  {
  }

  /**
   * Reports a unit sphere at the object's world position, so scene traversal has something to place it by.
   * @param {Array} out - caller-owned packed (x, y, z, radius), overwritten
   * @returns {boolean} Always true.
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
   * @param {vec3} outMin Receives (-1, -1, -1).
   * @param {vec3} outMax Receives (1, 1, 1).
   * @returns {boolean} Always true.
   */
  GetLocalBoundingBox(outMin, outMax)
  {
    vec3.set(outMin, -1, -1, -1);
    vec3.set(outMax, 1, 1, 1);
    return true;
  }

  /**
   * Rebuilds the world transform from the authored translation and rotation after letting the transform curves overwrite them at the given time.
   *
   * @param {number} time The time to sample the curves at, in Blue ticks.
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

    const tmp = BeClasses.DynamicCast(this.audioEmitter, ITr2DebugRenderable);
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

    const tmp = BeClasses.DynamicCast(this.audioEmitter, ITr2DebugRenderable);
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
   * @implemented
   * @carbon
   * @param {object} _vsData The vertex shader per-object data; left untouched.
   * @param {object} _psData The pixel shader per-object data; left untouched.
   */
  GetPerObjectStructs(_vsData, _psData)
  {
  }

  /**
   * Sends the world position to the emitter, with the object's front and top axes
   * rotated into world space, unless there is no emitter or the object is muted
   * (AudioGameObject.cpp:63-74 at upstream trinity 43bcc9caf).
   *
   * @implemented
   * @carbon
   * @returns {void}
   */
  SendPlacementToEmitter()
  {
    if (!this.audioEmitter || this.mute) return;

    const { vec3_0, quat_0, vec3_1, vec3_2 } = AudioGameObject.scratch;
    this.GetWorldPosition(vec3_0);
    this.GetWorldRotation(quat_0);
    vec3.transformQuat(vec3_1, AudioGameObject.FRONT, quat_0);
    vec3.transformQuat(vec3_2, AudioGameObject.TOP, quat_0);
    this.audioEmitter.SetPosition(vec3_1, vec3_2, vec3_0);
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

  /**
   * Writes the object's world velocity; a static object writes zero.
   *
   * @implemented
   * @param {Float32Array} velocity Receives the velocity.
   * @carbon
   * @returns {void}
   * @delegates IEveSpaceObject2#GetWorldVelocity
   */
  GetWorldVelocity(velocity)
  {
    return IEveSpaceObject2.prototype.GetWorldVelocity.call(this, velocity);
  }

  /**
   * Registers this object and its attachments with the quad renderer.
   *
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#RegisterWithQuadRenderer
   */
  RegisterWithQuadRenderer(_quadRenderer)
  {
    return IEveSpaceObject2.prototype.RegisterWithQuadRenderer.call(this, _quadRenderer);
  }

  /**
   * Adds this object's quads for the frame; Carbon calls this in parallel.
   *
   * @param {object} _frustum The frame's frustum.
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#AddQuadsToQuadRenderer
   */
  AddQuadsToQuadRenderer(_frustum, _quadRenderer)
  {
    return IEveSpaceObject2.prototype.AddQuadsToQuadRenderer.call(this, _frustum, _quadRenderer);
  }

  /**
   * Whether picking may hit this object.
   *
   * @implemented
   * @returns {boolean} True unless the object opts out.
   * @carbon
   * @delegates IEveSpaceObject2#IsPickable
   */
  IsPickable()
  {
    return IEveSpaceObject2.prototype.IsPickable.call(this);
  }

  /**
   * Whether this object occludes audio.
   *
   * @implemented
   * @returns {boolean} False unless the object opts in.
   * @carbon
   * @delegates IEveSpaceObject2#IsAudioOccluder
   */
  IsAudioOccluder()
  {
    return IEveSpaceObject2.prototype.IsAudioOccluder.call(this);
  }

  /**
   * Sets one named variable on the object's procedural containers.
   *
   * @param {string} _name The variable's name.
   * @param {number} _value Its new value.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#SetProceduralContainerVariable
   */
  SetProceduralContainerVariable(_name, _value)
  {
    return IEveSpaceObject2.prototype.SetProceduralContainerVariable.call(this, _name, _value);
  }

  /**
   * Fills the ParentData record passed down to children.
   *
   * @param {object} _parentData Receives the record.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetParentData
   */
  GetParentData(_parentData)
  {
    return IEveSpaceObject2.prototype.GetParentData.call(this, _parentData);
  }

  /**
   * Invalidates merged locator state after a structural change.
   *
   * @param {number} _reason A LocatorInvalidationReason.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#InvalidateMergedLocators
   */
  InvalidateMergedLocators(_reason)
  {
    return IEveSpaceObject2.prototype.InvalidateMergedLocators.call(this, _reason);
  }
}
