// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildAudio.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildAudio.cpp
import { exposure as be } from "#be";
import { IsMatch } from "#blue";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { EveChildTransform } from "./EveChildTransform.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";


/**
 * Space-object child whose positional audio emitter follows the inherited child world transform.
 * Carbon: EveChildAudio (trinity/trinity/Eve/SpaceObject/Children/EveChildAudio.h:30-88)
 * Synced to Carbon 1bcd480b.
 */
@be.define({
  name: "EveChildAudio",
  // EveChildAudio.h:30-35: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, IInitialize, INotify, ITr2DebugRenderable ],
  interfaces: [ IEveSpaceObjectChild, EveSpaceObjectChild, IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "mute", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "audioEmitter", be.READ | be.PERSIST ],
    [ be.METHOD, "SetEmitterName", be.WRAP ],
    [ be.METHOD, "__init__", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildAudio extends EveSpaceObjectChild
{
  // Inherited from EveChildTransform (trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h:20-33)
  /** @carbon */
  translation = vec3.create();

  /** @carbon */
  scaling = vec3.fromValues(1, 1, 1);

  /** @carbon */
  rotation = quat.create();

  /** @carbon */
  localTransform = mat4.create();

  /** @carbon */
  worldTransform = mat4.create();

  /** @carbon */
  staticTransform = false;

  /** @carbon */
  useSRT = true;

  /** @carbon */
  useStaticRotation = false;

  /** @carbon */
  useStaticScale = false;

  /** m_name (BlueSharedString) [READWRITE, PERSIST, NOTIFY] */
  @type.string
  name = "EveChildAudio";

  /** m_mute (bool) [READWRITE, NOTIFY] */
  @type.boolean
  mute = false;


  /** m_audioEmitter (ITr2AudEmitterPtr) [READ, PERSIST] */
  @type.object.ref("ITr2AudEmitter")
  audioEmitter = null;

  /**
   * m_parentBall (EveChildAudio.h:88): the emitter cast to ITr2AudParentBall, null when it is not one. Nothing
   * assigns it yet: the cast in Initialize (cpp:23, 41) is not ported.
   * @type {object|null}
   * @carbon
   */
  _parentBall = null;

  /**
   * Carbon: Initialize (Eve/SpaceObject/Children/EveChildAudio.cpp:17-45 at 1bcd480b).
   * Creates an emitter from the schema registry when none was authored, using the inherited world position.
   * Returns false when no AudEmitter class is registered, and true when an emitter already exists.
   *
   * @returns {boolean} False when no AudEmitter class is registered, otherwise true.
   * @notImplemented ITr2AudParentBall is not ported (cpp:23, 41)
   * @carbon
   */
  Initialize()
  {
    if (this.audioEmitter)
    {
      // The ITr2AudParentBall cast to m_parentBall (cpp:23) is not ported.
      return true;
    }
    const Emitter = getRegisteredConstructor("AudEmitter");
    if (!Emitter) return false;
    this.audioEmitter = new Emitter();
    const position = mat4.getTranslation(vec3.create(), this.worldTransform);
    this.audioEmitter.Initialize__WithParameters(this.name || "audio_object", "", position);
    // The ITr2AudParentBall cast to m_parentBall (cpp:41) is not ported.
    return true;
  }

  /**
   * Construction hook; forwards to Initialize.
   *
   * @returns {boolean} The result of Initialize.
   * @adapted
   */
  __init__()
  {
    return this.Initialize();
  }

  /**
   * Renames the underlying emitter without touching this child's own name field.
   *
   * @param {string} name The new emitter name; nothing happens without an emitter.
   * @implemented
   */
  SetEmitterName(name)
  {
    if (this.audioEmitter !== null) this.audioEmitter.SetName(String(name));
  }

  /**
   * Returns the authored child name, which is also the emitter's default name.
   *
   * @returns {string} The child name.
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored child name; the emitter only picks it up through
   * OnModified or an explicit SetEmitterName.
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Applies a mute change by muting or unmuting the emitter and a name change by
   * renaming it (falling back to "audio_object" when the name is empty); the
   * value argument follows the repo's OnModified duck of field name or field
   * value.
   *
   * @param {*} [value] The changed member, matched against "mute" and "name" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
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
    return true;
  }

  /**
   * Carbon: UpdateSyncronous (Eve/SpaceObject/Children/EveChildAudio.cpp:87-118 at 1bcd480b).
   * Rebuilds the inherited world transform from the child parent's output buffer, else the space-object parent's,
   * else identity; the parent's return value is unused. While unmuted, sets the emitter's position and orientation
   * from that transform after handing the params' ball position to its ITr2AudParentBall cast.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused.
   * @param {object} params EveChildUpdateParams; supplies the child or space-object parent and the ball position.
   * @notImplemented ITr2AudParentBall is not ported, so _parentBall stays null and SetParentBall never runs
   * @carbon
   */
  UpdateSyncronous(_updateContext, params)
  {
    const scratch = EveChildAudio.scratch, mat4_0 = scratch.mat4_0;
    if (params.childParent)
    {
      params.childParent.GetLocalToWorldTransform(mat4_0);
    }
    else if (params.spaceObjectParent)
    {
      params.spaceObjectParent.GetLocalToWorldTransform(mat4_0);
    }
    else
    {
      mat4.identity(mat4_0);
    }
    this.UpdateTransform(mat4_0);

    if (this.audioEmitter && !this.mute)
    {
      if (this._parentBall)
      {
        this._parentBall.SetParentBall(params.ballPosition);
      }

      const vec3_0 = scratch.vec3_0, vec3_1 = scratch.vec3_1, vec3_2 = scratch.vec3_2, quat_0 = scratch.quat_0;
      mat4.getTranslation(vec3_0, this.worldTransform);
      mat4.getRotation(quat_0, this.worldTransform);
      vec3.transformQuat(vec3_1, EveChildAudio.FRONT, quat_0);
      vec3.transformQuat(vec3_2, EveChildAudio.TOP, quat_0);
      this.audioEmitter.SetPosition(vec3_1, vec3_2, vec3_0);
    }
  }

  /**
   * Carbon: GetLocalToWorldTransform (Eve/SpaceObject/Children/EveChildAudio.cpp:82-85 at 1bcd480b).
   * Copies the inherited world transform rebuilt by UpdateSyncronous.
   *
   * @implemented
   * @param {Float32Array} out - caller-owned
   * @returns {Float32Array} out
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Carbon EveChildAudio::GetDebugOptions (cpp:129-135): forwards to the
   * audio emitter when it is debug-renderable.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    const tmp = BeClasses.DynamicCast(this.audioEmitter, ITr2DebugRenderable);
    if (tmp)
    {
      tmp.GetDebugOptions(options);
    }
  }

  /**
   * Carbon EveChildAudio::RenderDebugInfo (cpp:137-143): forwards to the
   * audio emitter when it is debug-renderable.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    const tmp = BeClasses.DynamicCast(this.audioEmitter, ITr2DebugRenderable);
    if (tmp)
    {
      tmp.RenderDebugInfo(renderer);
    }
  }

  static FRONT = Object.freeze([0, 1, 0]);
  static TOP = Object.freeze([0, 0, 1]);
  static scratch = {
    mat4_0: mat4.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create(),
    vec3_2: vec3.create(),
    quat_0: quat.create()
  };

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildAudio
   * inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} out Receives the local transform, which Carbon returns by value.
   * @returns {Float32Array} out.
   * @delegates EveChildTransform#ComputeLocalTransform
   * @carbon
   */
  ComputeLocalTransform(out)
  {
    return EveChildTransform.prototype.ComputeLocalTransform.call(this, out);
  }

  /**
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): recomposes the local transform from
   * the SRT values when useSRT is set. EveChildAudio inherits it unchanged.
   *
   * @implemented
   * @returns {void}
   * @delegates EveChildTransform#RebuildLocalTransform
   * @carbon
   */
  RebuildLocalTransform()
  {
    return EveChildTransform.prototype.RebuildLocalTransform.call(this);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, then
   * sets up. EveChildAudio inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticRotation
   * @carbon
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticRotation.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): latches staticTransform, then
   * sets up. EveChildAudio inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticTransform
   * @carbon
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticTransform.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): derives the world transform from the
   * parent's for this frame. EveChildAudio inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform, read only.
   * @returns {void}
   * @delegates EveChildTransform#UpdateTransform
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    return EveChildTransform.prototype.UpdateTransform.call(this, parentTransform);
  }
}

// EveChildAudio_Blue.cpp: native exposure.
