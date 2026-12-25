import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildPlug.h
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { ITr2SoundEmitterOwner } from "../ITr2SoundEmitterOwner.js";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { EveEntity } from "../EveEntity.js";
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { sph3 } from "#math/sph3";
import { IsMatch, BlueList, BlueClasses } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { EveChildTransform } from "./EveChildTransform.js";
import { IEveEffectChildrenOwner } from "./IEveEffectChildrenOwner.js";
import { ITr2Controller } from "../../controllers/ITr2Controller/ITr2Controller.js";
import { UnlinkReason } from "../../controllers/enums.js";
import { Tr2ExternalParameter } from "../../core/binding/Tr2ExternalParameter.js";
import { EveChildInheritProperties } from "./EveChildInheritProperties.js";
import { EveChildUpdateParams } from "../EveChildUpdateParams.js";
import { BoundingSphereQuery } from "../../generated/eve/enums.js";

/** A container of child objects plugged into a socket, forwarding controller events, controller variables and component registration to what it contains. */
@be.define({
  name: "EveChildPlug",
  boundaries: [
    "controllers"
  ],
  // EveChildPlug.h:21-32: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2CurveSetOwner, IInitialize, INotify, IListNotify, IEveEffectChildrenOwner, ITr2DebugRenderable, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "objects", be.READ | be.PERSIST ],
    [ be.ATTR, "externalParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "controllers", be.READ | be.PERSIST ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
@meta.ui({
  icon: "plug",
  iconColor: [ 123, 28, 212 ]
})
export class EveChildPlug extends EveSpaceObjectChild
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

  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** @carbon */
  _controllerVariables = new Map();

  /** m_objects (PEveSpaceObjectChildVector) [READ, PERSIST] */
  @type.list("EveSpaceObjectChild")
  objects = new BlueList();

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_externalParameters (PTr2ExternalParameterVector) [READ, PERSIST] */
  @type.list("Tr2ExternalParameter")
  externalParameters = new BlueList();

  /** m_controllers (PITr2ControllerVector) [READ, PERSIST] */
  @type.list("ITr2Controller")
  controllers = new BlueList();

  /** m_inheritProperties (EveChildInheritPropertiesPtr, EveChildPlug.h:110); not exposed, made by SetInheritProperties. @carbon */
  @type.object.ref("EveChildInheritProperties")
  _inheritProperties = null;

  /**
   * m_worldTransform (Matrix, EveChildPlug.h:111), identity at construction (cpp:16).
   * Carbon: EveChildPlug.h:111 declares its own m_worldTransform, which hides EveChildTransform's
   * (EveChildTransform.h:24); cpp:234 writes it and cpp:252 reads it.
   * @carbon
   */
  _worldTransform = mat4.create();

  /**
   * Scratch for Carbon's local `newParams` (cpp:222, 236), the by-value copy of the caller's params handed to the
   * objects. Per instance, not class scratch: a plug can hold a plug, so one class-level record would be overwritten
   * mid-update while this plug's loop still hands it out.
   */
  _newParams = new EveChildUpdateParams();

  /**
   * Unlinks controllers for deletion and detaches this owner's native back pointers.
   * Carbon: ~EveChildPlug (trinity/trinity/Eve/SpaceObject/Children/EveChildPlug.cpp:22-29).
   * @adapted Detaches the owned controller-list observer as BlueList member destruction does (blueexposure/include/BlueListUtil.h:198-204).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    const controllers = this.controllers;
    for (let i = 0; i < controllers.length; i++)
    {
      const controller = controllers[i];
      controller.Unlink(UnlinkReason.DELETING);
    }
    this.UnregisterChildren(this.objects);
    this.controllers.SetNotify(null);
  }

  /**
   * Carbon EveChildPlug constructor (cpp:19).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.controllers.SetNotify(this);
  }

  /**
   * Registers hydrated children and links hydrated controllers.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    this.RegisterChildren(this.objects);
    const controllers = this.controllers;
    for (let i = 0; i < controllers.length; i++)
    {
      const controller = controllers[i];
      if (!controller.IsLinked()) controller.Link(this);
    }
    return true;
  }

  /**
   * Carbon EveChildPlug::OnModified (EveChildPlug.cpp:111-118): a display change
   * re-registers with the scene component registry.
   *
   * @param {*} [value=null] The modified member, by exposed name.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "display"))
    {
      this.ReRegister();
    }
    return true;
  }

  /**
   * Carbon OnListModified (EveChildPlug.cpp:44-110), the owner reacting to its
   * own lists - Carbon installs the plug on its controller list at cpp:19.
   *
   * Controllers link and replay the recorded variables on insert, unlink on
   * remove, unlink every one on unload. Objects go through the shared
   * child-registration helper and, while this plug is in a registry, register
   * or unregister as entities.
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} [_key] List key of the change; unused.
   * @param {number} [_key2] Second list key of the change; unused.
   * @param {*} [value] The inserted or removed item.
   * @param {BlueList|null} [list] The list that changed: controllers or objects.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if ((event & BLUELISTEVENT.BELIST_LOADING) !== 0) return;

    if (list === this.controllers)
    {
      if (masked === BLUELISTEVENT.BELIST_INSERTED && value)
      {
        value.Link(this);
        for (const [ name, variable ] of this._controllerVariables) value.SetVariable(name, variable);
      }
      else if (masked === BLUELISTEVENT.BELIST_REMOVED && value) value.Unlink();
      else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        const controllers = this.controllers;
        for (let i = 0; i < controllers.length; i++)
        {
          const controller = controllers[i];
          controller.Unlink();
        }
      }
      return;
    }

    if (list !== this.objects) return;

    // Carbon's shared HandleChildrenListModified (EveSpaceObjectChild.h:340-367).
    if (masked === BLUELISTEVENT.BELIST_INSERTED && value) this.RegisterChild(value);
    else if (masked === BLUELISTEVENT.BELIST_REMOVED && value) this.UnregisterChild(value);
    else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
    {
      const objects = this.objects;
      for (let i = 0; i < objects.length; i++)
      {
        const child = objects[i];
        this.UnregisterChild(child);
      }
    }

    if (masked === BLUELISTEVENT.BELIST_INSERTED && value)
    {
      for (const [ name, variable ] of this._controllerVariables) value.SetControllerVariable(name, variable);
    }

    if (!this.IsInRegistry()) return;
    const registry = this.GetComponentRegistry();
    if (!registry) return;
    // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:84, 90, 98).
    if (masked === BLUELISTEVENT.BELIST_INSERTED)
    {
      const entity = BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.Register(registry);
    }
    else if (masked === BLUELISTEVENT.BELIST_REMOVED)
    {
      const entity = BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.UnRegister(registry);
    }
    else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
    {
      const objects = this.objects;
      for (let i = 0; i < objects.length; i++)
      {
        const child = objects[i];
        const entity = BeClasses.QueryThisInterface(child, EveEntity, child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon EveChildPlug::AddToEffectChildrenList (cpp:435-445): registers the entity before appending it, through
   * Carbon's BlueCastPtr<EveEntity> (cpp:439), a silent QueryThisInterface.
   *
   * @implemented
   * @param {EveSpaceObjectChild} child The child to append.
   * @returns {void}
   * @carbon
   */
  AddToEffectChildrenList(child)
  {
    if (this.IsInRegistry())
    {
      const entity = BeClasses.QueryThisInterface(child, EveEntity, child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.Register(this.GetComponentRegistry());
    }
    this.objects.Append(child);
  }

  /**
   * Carbon EveChildPlug::RemoveFromEffectChildrenList (cpp:447-461): unregisters the stored entity before removal,
   * through Carbon's BlueCastPtr<EveEntity> (cpp:454), a silent QueryThisInterface.
   *
   * @implemented
   * @param {EveSpaceObjectChild} child The child to remove, if present.
   * @returns {void}
   * @carbon
   */
  RemoveFromEffectChildrenList(child)
  {
    const index = this.objects.FindKey(child);
    if (index >= 0)
    {
      if (this.IsInRegistry())
      {
        const object = this.objects[index];
        const entity = BeClasses.QueryThisInterface(object, EveEntity, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(this.GetComponentRegistry());
      }
      this.objects.Remove(index);
    }
  }

  /**
   * Propagates the owning space object through the plugged subtree.
   *
   * @param {object|null} owner The owner space object.
   * @implemented
   * @carbon
   */
  SetOwner(owner)
  {
    if (this.GetOwner() === owner) return;
    EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      child.SetOwner(owner);
    }
  }

  /**
   * Propagates a modular part tag through the plugged subtree.
   *
   * @param {number} tag The part tag, stored as an unsigned 32-bit value.
   * @implemented
   * @carbon
   */
  SetPartTag(tag)
  {
    const next = Number(tag) >>> 0;
    if (this.GetPartTag() === next) return;
    EveSpaceObjectChild.prototype.SetPartTag.call(this, next);
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      child.SetPartTag(next);
    }
  }

  /**
   * Carbon method HandleControllerEvent (MAP_METHOD_AND_WRAP).
   *
   * @param {string} name Controller event name, sent to every controller.
   * @implemented
   */
  HandleControllerEvent(name)
  {
    const controllers = this.controllers;
    for (let i = 0; i < controllers.length; i++)
    {
      const controller = controllers[i];
      controller.HandleEvent(name);
    }
  }

  /**
   * Carbon method SetControllerVariable (MAP_METHOD_AND_WRAP).
   *
   * @param {string} name Controller variable name.
   * @param {number} value Controller variable value, recorded and set on the controllers and objects.
   * @implemented
   */
  SetControllerVariable(name, value)
  {
    const key = String(name);
    const next = Number(value);
    this._controllerVariables.set(key, next);
    const controllers = this.controllers;
    for (let i = 0; i < controllers.length; i++)
    {
      const controller = controllers[i];
      controller.SetVariable(key, next);
    }
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      object.SetControllerVariable(key, next);
    }
  }

  /**
   * Carbon method StartControllers (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  StartControllers()
  {
    const controllers = this.controllers;
    for (let i = 0; i < controllers.length; i++)
    {
      const controller = controllers[i];
      controller.Start();
    }
  }

  /**
   * Carbon EveChildPlug::PlayAllCurveSets (cpp:272-281): forwards to the curve-set-owning objects.
   *
   * @implemented
   * @carbon
   */
  PlayAllCurveSets()
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      const owner = BeClasses.DynamicCast(object, ITr2CurveSetOwner);
      if (owner) owner.PlayAllCurveSets();
    }
  }

  /**
   * Carbon EveChildPlug::StopAllCurveSets (cpp:283-292).
   *
   * @implemented
   * @carbon
   */
  StopAllCurveSets()
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      const owner = BeClasses.DynamicCast(object, ITr2CurveSetOwner);
      if (owner) owner.StopAllCurveSets();
    }
  }

  /**
   * Carbon EveChildPlug::PlayCurveSet (cpp:294-303).
   *
   * @param {string} name Name of the curve sets to play.
   * @param {string} [rangeName] Name of the range to play; empty plays the whole set.
   * @implemented
   * @carbon
   */
  PlayCurveSet(name, rangeName = "")
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      const owner = BeClasses.DynamicCast(object, ITr2CurveSetOwner);
      if (owner) owner.PlayCurveSet(name, rangeName);
    }
  }

  /**
   * Carbon EveChildPlug::StopCurveSet (cpp:305-314).
   *
   * @param {string} name Name of the curve sets to stop.
   * @implemented
   * @carbon
   */
  StopCurveSet(name)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      const owner = BeClasses.DynamicCast(object, ITr2CurveSetOwner);
      if (owner) owner.StopCurveSet(name);
    }
  }

  /**
   * Carbon EveChildPlug::UpdateCurveSet (cpp:316-325).
   *
   * @param {string} name Name of the curve sets to sample.
   * @param {number} time The time to sample at.
   * @implemented
   * @carbon
   */
  UpdateCurveSet(name, time)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      const owner = BeClasses.DynamicCast(object, ITr2CurveSetOwner);
      if (owner) owner.UpdateCurveSet(name, time);
    }
  }

  /**
   * Carbon EveChildPlug::GetCurveSetDuration (cpp:327-339): the longest over the curve-set-owning objects.
   *
   * @param {string} name Name of the curve sets to measure.
   * @returns {number} The longest duration over the objects, or 0.
   * @implemented
   * @carbon
   */
  GetCurveSetDuration(name)
  {
    let duration = 0;
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      const owner = BeClasses.DynamicCast(object, ITr2CurveSetOwner);
      if (owner) duration = Math.max(duration, owner.GetCurveSetDuration(name));
    }
    return duration;
  }

  /**
   * Carbon EveChildPlug::GetRangeDuration (cpp:341-353): the longest over the curve-set-owning objects.
   *
   * @param {string} name Name of the curve sets to measure.
   * @param {string} rangeName Name of the range to measure.
   * @returns {number} The longest range duration over the objects, or 0.
   * @implemented
   * @carbon
   */
  GetRangeDuration(name, rangeName)
  {
    let duration = 0;
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      const owner = BeClasses.DynamicCast(object, ITr2CurveSetOwner);
      if (owner) duration = Math.max(duration, owner.GetRangeDuration(name, rangeName));
    }
    return duration;
  }

  /**
   * Carbon EveChildPlug::Setup (EveChildPlug.cpp:355-357): empty. Carbon's plug takes its world transform from its
   * parent's update params in UpdateAsyncronous (cpp:234), so the SRT values passed here are not applied.
   *
   * @implemented
   * @param {Float32Array|null} _scale Unused.
   * @param {Float32Array|null} _rotation Unused.
   * @param {Float32Array|null} _translation Unused.
   * @param {number|null} _lowestLodVisible Unused.
   * @returns {void}
   * @carbon
   */
  Setup(_scale, _rotation, _translation, _lowestLodVisible)
  {
  }

  /**
   * Carbon EveChildPlug::UpdateVisibility (cpp:159-170): a displayed plug passes the parent's transform and LOD on to
   * its objects unchanged.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext The frame context.
   * @param {Float32Array} parentTransform The parent's world transform, read only.
   * @param {number} parentLod The parent's `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  UpdateVisibility(updateContext, parentTransform, parentLod)
  {
    if (!this.display)
    {
      return;
    }

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      objects[i].UpdateVisibility(updateContext, parentTransform, parentLod);
    }
  }

  /**
   * Carbon EveChildPlug::GetRenderables (cpp:172-183): a displayed plug collects its objects' renderables; it
   * renders nothing itself.
   *
   * @implemented
   * @param {Array<ITr2Renderable>} renderables Receives the renderables.
   * @returns {void}
   * @carbon
   */
  GetRenderables(renderables)
  {
    if (!this.display)
    {
      return;
    }

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      objects[i].GetRenderables(renderables);
    }
  }

  /**
   * Carbon EveChildPlug::GetBoundingSphere (cpp:185-198): the objects' spheres merged through
   * BoundingSphereSetOrUpdate (Utilities/BoundingSphere.h:30-40). Carbon ignores the query and asks each object for
   * EVE_BOUNDS_NORMAL, does not consult display, and reuses one sphere, initialised once to (0, 0, 0, -1), for every
   * object. sphere is written only when an object answers.
   *
   * @implemented
   * @param {vec4} sphere Receives the sphere (centre, radius).
   * @param {number} [_query] A `BoundingSphereQuery`; unused, as in Carbon.
   * @returns {boolean} Whether any object answered.
   * @carbon
   */
  GetBoundingSphere(sphere, _query = BoundingSphereQuery.EVE_BOUNDS_NORMAL)
  {
    let success = false;
    const bSphere = vec4.set(vec4.alloc(), 0, 0, 0, -1);
    try
    {
      const objects = this.objects;
      for (let i = 0; i < objects.length; i++)
      {
        if (objects[i].GetBoundingSphere(bSphere, BoundingSphereQuery.EVE_BOUNDS_NORMAL))
        {
          // BoundingSphereSetOrUpdate (Utilities/BoundingSphere.h:30-40): the first sphere is copied, later ones grow it.
          if (success) sph3.boundingSphereUpdateCarbon__AddSphere(sphere, bSphere);
          else vec4.copy(sphere, bSphere);
          success = true;
        }
      }
    }
    finally
    {
      vec4.unalloc(bSphere);
    }
    return success;
  }

  /**
   * Carbon EveChildPlug::RegisterWithQuadRenderer (cpp:200-206): each object registers; display is not consulted.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      objects[i].RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon EveChildPlug::AddQuadsToQuadRenderer (cpp:208-218): a displayed plug lets each object add its quads.
   *
   * @implemented
   * @param {TriFrustum} frustum The view frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display)
    {
      return;
    }

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      objects[i].AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Carbon EveChildPlug::UpdateSyncronous (cpp:220-230): the objects update with a copy of the params, hidden when
   * the plug is, and with this plug as their child parent. The transform is passed on unchanged.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext The frame context.
   * @param {EveChildUpdateParams} params The parent's params, read only.
   * @returns {void}
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display;
    newParams.childParent = this;

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      objects[i].UpdateSyncronous(updateContext, newParams);
    }
  }

  /**
   * Carbon EveChildPlug::UpdateAsyncronous (cpp:232-248): takes the params' transform as the plug's world transform
   * (its own SRT is not applied), updates the objects as UpdateSyncronous does, then updates the controllers at the
   * params' frequency.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext The frame context.
   * @param {EveChildUpdateParams} params The parent's params, read only.
   * @returns {void}
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    // Carbon: EveChildPlug.h:111 declares its own m_worldTransform, which hides EveChildTransform's; cpp:234 writes
    // it and cpp:252 reads it.
    mat4.copy(this._worldTransform, params.localToWorldTransform);

    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display;
    newParams.childParent = this;

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      objects[i].UpdateAsyncronous(updateContext, newParams);
    }

    const controllers = this.controllers;
    for (let i = 0; i < controllers.length; i++)
    {
      controllers[i].Update(params.controllerUpdateFrequency);
    }
  }

  /**
   * Carbon EveChildPlug::GetLocalToWorldTransform (cpp:250-253): the world transform the last UpdateAsyncronous took
   * from its params; identity before the first.
   *
   * @implemented
   * @param {Float32Array} transform Receives the transform.
   * @returns {Float32Array} transform.
   * @carbon
   */
  GetLocalToWorldTransform(transform)
  {
    return mat4.copy(transform, this._worldTransform);
  }

  /**
   * Carbon EveChildPlug::ChangeLOD (cpp:255-261): passes the LOD on to each object.
   *
   * @implemented
   * @param {number} lod A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  ChangeLOD(lod)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      objects[i].ChangeLOD(lod);
    }
  }

  /**
   * Carbon EveChildPlug::SetInheritProperties (cpp:477-484): stores the colour set, creating the holder on first use.
   * Not virtual in Carbon (h:93), and unlike EveChildContainer's it does not pass the set on to the objects.
   *
   * @implemented
   * @param {Array<vec4>|null} colorSet The colours, in SOF property order.
   * @returns {void}
   * @carbon
   */
  SetInheritProperties(colorSet)
  {
    if (!this._inheritProperties)
    {
      this._inheritProperties = new EveChildInheritProperties();
    }
    this._inheritProperties.SetProperties(colorSet);
  }

  /**
   * Carbon EveChildPlug::AddExternalParameter (cpp:467-470): appends to the external parameters list.
   *
   * @implemented
   * @param {Tr2ExternalParameter} externalParameter The parameter.
   * @returns {void}
   * @carbon
   */
  AddExternalParameter(externalParameter)
  {
    this.externalParameters.Append(externalParameter);
  }

  /**
   * Carbon EveChildPlug::GetExternalParameters (cpp:472-475): the external parameters list itself.
   *
   * @implemented
   * @returns {BlueList<Tr2ExternalParameter>} The live list.
   * @carbon
   */
  GetExternalParameters()
  {
    return this.externalParameters;
  }

  /**
   * Carbon EveChildPlug::RegisterComponents (cpp:125-138): forward-only to
   * the plugged objects, each through Carbon's BlueCastPtr<EveEntity>
   * (cpp:132), a silent QueryThisInterface. Gate m_display.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      const objects = this.objects;
      for (let i = 0; i < objects.length; i++)
      {
        const object = objects[i];
        const entity = BeClasses.QueryThisInterface(object, EveEntity, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.Register(registry);
      }
    }
  }

  /**
   * Carbon EveChildPlug::UnRegisterComponents (cpp:144-157): forwards to the
   * plugged objects, each through Carbon's BlueCastPtr<EveEntity> (cpp:151);
   * no display re-check.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      const objects = this.objects;
      for (let i = 0; i < objects.length; i++)
      {
        const object = objects[i];
        const entity = BeClasses.QueryThisInterface(object, EveEntity, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon GetEffectChildByName (EveChildPlug.cpp:422-433): the first object with that name.
   *
   * @param {string} name The child name to find.
   * @returns {EveSpaceObjectChild|null} The first object with that name, or null.
   * @implemented
   * @carbon
   */
  GetEffectChildByName(name)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      if (child.GetName() === name) return child;
    }
    return null;
  }
  /**
   * Carbon EveChildPlug::SetShaderOption (cpp:263-270): forwards to every
   * child object.
   *
   * @implemented
   * @param {string} name
   * @param {string} value
   * @carbon
   */
  SetShaderOption(name, value)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      child.SetShaderOption(name, value);
    }
  }

  /**
   * Carbon EveChildPlug::GetDebugOptions (cpp:359-368): each debug-renderable
   * child's options.
   *
   * @implemented
   * @param {Set<string>} options
   * @carbon
   */
  GetDebugOptions(options)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable)
      {
        renderable.GetDebugOptions(options);
      }
    }
  }

  /**
   * Carbon EveChildPlug::RenderDebugInfo (cpp:370-383): each debug-renderable
   * child draws, unless the plug is hidden.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.display)
    {
      return;
    }
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable)
      {
        renderable.RenderDebugInfo(renderer);
      }
    }
  }

  /**
   * Carbon EveChildPlug::FindSoundEmitter (cpp:486-500): the first child emitter of that name.
   *
   * @param {string} name The emitter name to find.
   * @returns {object|null} The first matching emitter of a child, or null.
   * @implemented
   * @carbon
   */
  FindSoundEmitter(name)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const owner = BeClasses.DynamicCast(child, ITr2SoundEmitterOwner);
      if (owner)
      {
        const emitter = owner.FindSoundEmitter(name);
        if (emitter !== null)
        {
          return emitter;
        }
      }
    }
    return null;
  }


  /**
   * Leaves observer attachment to owners that override this native default.
   *
   * @implemented
   * @param {object} _observer The TriObserverLocal supplied by the caller.
   * @returns {void}
   * @carbon
   * @delegates ITr2SoundEmitterOwner#AddObserver
   */
  AddObserver(_observer)
  {
    return ITr2SoundEmitterOwner.prototype.AddObserver.call(this, _observer);
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildPlug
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
   * the SRT values when useSRT is set. EveChildPlug inherits it unchanged.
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
   * sets up. EveChildPlug inherits it unchanged.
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
   * sets up. EveChildPlug inherits it unchanged.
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
   * parent's for this frame. EveChildPlug inherits it unchanged.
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

  /**
   * Whether this entity currently belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   * Carbon: EveEntity::Register (EveEntity.cpp:59-78), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   * Carbon: EveEntity::UnRegister (EveEntity.cpp:82-95), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   * Carbon: EveEntity::ReRegister (EveEntity.cpp:97-103), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   * Carbon: EveEntity::GetComponentIndex (EveEntity.cpp:110-117), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   * Carbon: EveEntity::SetComponentState (EveEntity.cpp:119-133), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   * Carbon: EveEntity::RemoveComponentState (EveEntity.cpp:135-142), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }
}

// EveChildPlug_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
