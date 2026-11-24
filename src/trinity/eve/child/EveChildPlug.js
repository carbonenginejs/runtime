import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "#interfaces/ITr2DebugRenderable";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildPlug.h
import { IListNotify } from "../../../blue/exposure/IListNotify.js";
import { ITr2SoundEmitterOwner } from "../ITr2SoundEmitterOwner.js";
import { INotify } from "../../../blue/exposure/INotify.js";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { EveEntity } from "../EveEntity.js";
import { type } from "#schema";
import { IsMatch, BlueList } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { EveChildTransform } from "./EveChildTransform.js";
import { IEveEffectChildrenOwner } from "./IEveEffectChildrenOwner.js";
import { ITr2Controller } from "../../controllers/ITr2Controller/ITr2Controller.js";
import { UnlinkReason } from "../../controllers/enums.js";
import { Tr2ExternalParameter } from "../../core/binding/Tr2ExternalParameter.js";

/** A container of child objects plugged into a socket, forwarding controller events, controller variables and component registration to what it contains. */
@be.define({
  name: "EveChildPlug",
  // EveChildPlug.h:21-32: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2CurveSetOwner, IInitialize, INotify, IListNotify, IEveEffectChildrenOwner, ITr2DebugRenderable, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  members: [
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.ATTR, "objects", be.READ | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "externalParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "controllers", be.READ | be.PERSIST ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ]
  ]
})
export class EveChildPlug extends EveChildTransform
{

  /** @carbon */
  _controllerVariables = new Map();

  /** m_objects (PIEveSpaceObjectChildVector) [READ, PERSIST] */

  @type.list("IEveSpaceObjectChild")
  objects = new BlueList(IEveSpaceObjectChild);

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_externalParameters (PTr2ExternalParameterVector) [READ, PERSIST] */

  @type.list("Tr2ExternalParameter")
  externalParameters = new BlueList(Tr2ExternalParameter, { className: "Tr2ExternalParameter" });

  /** m_controllers (PITr2ControllerVector) [READ, PERSIST] */

  @type.list("ITr2Controller")
  controllers = new BlueList(ITr2Controller);

  /**
   * Unlinks controllers for deletion and detaches this owner's native back pointers.
   * Carbon: ~EveChildPlug (trinity/trinity/Eve/SpaceObject/Children/EveChildPlug.cpp:22-29).
   * @adapted Detaches the owned controller-list observer as BlueList member destruction does (blueexposure/include/BlueListUtil.h:198-204).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    for (const controller of this.controllers) controller.Unlink(UnlinkReason.DELETING);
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
   * @implemented
   * @carbon
   */

  Initialize()
  {
    this.RegisterChildren(this.objects);
    for (const controller of this.controllers)
    {
      if (!controller.IsLinked()) controller.Link(this);
    }
    return true;
  }

  /**
   * Carbon EveChildPlug::OnModified (EveChildPlug.cpp:111-118): a display change
   * re-registers with the scene component registry.
   *
   * @implemented
   * @param {*} [value=null] The modified member, by exposed name.
   * @returns {boolean} Always true.
   * @carbon
   */

  OnModified(value = null)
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
        for (const controller of this.controllers) controller.Unlink();
      }
      return;
    }

    if (list !== this.objects) return;

    // Carbon's shared HandleChildrenListModified (EveSpaceObjectChild.h:340-367).
    if (masked === BLUELISTEVENT.BELIST_INSERTED && value) this.RegisterChild(value);
    else if (masked === BLUELISTEVENT.BELIST_REMOVED && value) this.UnregisterChild(value);
    else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
    {
      for (const child of this.objects) this.UnregisterChild(child);
    }

    if (masked === BLUELISTEVENT.BELIST_INSERTED && value)
    {
      for (const [ name, variable ] of this._controllerVariables) value.SetControllerVariable(name, variable);
    }

    if (!this.IsInRegistry()) return;
    const registry = this.GetComponentRegistry();
    if (!registry) return;
    // Carbon casts to EveEntityPtr before registering (cpp:82-96).
    if (masked === BLUELISTEVENT.BELIST_INSERTED)
    {
      const entity = CjsGraph.cast(value, EveEntity);
      if (entity) entity.Register(registry);
    }
    else if (masked === BLUELISTEVENT.BELIST_REMOVED)
    {
      const entity = CjsGraph.cast(value, EveEntity);
      if (entity) entity.UnRegister(registry);
    }
    else if (masked === BLUELISTEVENT.BELIST_UNLOADSTART)
    {
      for (const child of this.objects)
      {
        const entity = CjsGraph.cast(child, EveEntity);
        if (entity) entity.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon EveChildPlug::AddToEffectChildrenList (cpp:435-445): registers the entity before appending it.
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
      const entity = CjsGraph.cast(child, EveEntity);
      if (entity) entity.Register(this.GetComponentRegistry());
    }
    this.objects.Append(child);
  }

  /**
   * Carbon EveChildPlug::RemoveFromEffectChildrenList (cpp:447-461): unregisters the stored entity before removal.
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
        const entity = CjsGraph.cast(this.objects[index], EveEntity);
        if (entity) entity.UnRegister(this.GetComponentRegistry());
      }
      this.objects.Remove(index);
    }
  }

  /**
   * Propagates the owning space object through the plugged subtree.
   *
   * @implemented
   * @carbon
   */

  SetOwner(owner)
  {
    if (this.GetOwner() === owner) return;
    super.SetOwner(owner);
    for (const child of this.objects) child.SetOwner(owner);
  }

  /**
   * Propagates a modular part tag through the plugged subtree.
   *
   * @implemented
   * @carbon
   */

  SetPartTag(tag)
  {
    const next = Number(tag) >>> 0;
    if (this.GetPartTag() === next) return;
    super.SetPartTag(next);
    for (const child of this.objects) child.SetPartTag(next);
  }

  /**
   * Carbon method HandleControllerEvent (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  HandleControllerEvent(name)
  {
    for (const controller of this.controllers) controller?.HandleEvent(name);
  }

  /**
   * Carbon method SetControllerVariable (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  SetControllerVariable(name, value)
  {
    const key = String(name);
    const next = Number(value);
    this._controllerVariables.set(key, next);
    for (const controller of this.controllers) controller?.SetVariable(key, next);
    for (const object of this.objects) object?.SetControllerVariable(key, next);
  }

  /**
   * Carbon method StartControllers (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  StartControllers()
  {
    for (const controller of this.controllers) controller?.Start();
  }

  /**
   * Carbon EveChildPlug::PlayAllCurveSets (cpp:272-281): forwards to the curve-set-owning objects.
   *
   * @implemented
   * @carbon
   */

  PlayAllCurveSets()
  {
    for (const object of this.objects)
    {
      const owner = CjsGraph.cast(object, ITr2CurveSetOwner);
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
    for (const object of this.objects)
    {
      const owner = CjsGraph.cast(object, ITr2CurveSetOwner);
      if (owner) owner.StopAllCurveSets();
    }
  }

  /**
   * Carbon EveChildPlug::PlayCurveSet (cpp:294-303).
   *
   * @implemented
   * @carbon
   */

  PlayCurveSet(name, rangeName = "")
  {
    for (const object of this.objects)
    {
      const owner = CjsGraph.cast(object, ITr2CurveSetOwner);
      if (owner) owner.PlayCurveSet(name, rangeName);
    }
  }

  /**
   * Carbon EveChildPlug::StopCurveSet (cpp:305-314).
   *
   * @implemented
   * @carbon
   */

  StopCurveSet(name)
  {
    for (const object of this.objects)
    {
      const owner = CjsGraph.cast(object, ITr2CurveSetOwner);
      if (owner) owner.StopCurveSet(name);
    }
  }

  /**
   * Carbon EveChildPlug::UpdateCurveSet (cpp:316-325).
   *
   * @implemented
   * @carbon
   */

  UpdateCurveSet(name, time)
  {
    for (const object of this.objects)
    {
      const owner = CjsGraph.cast(object, ITr2CurveSetOwner);
      if (owner) owner.UpdateCurveSet(name, time);
    }
  }

  /**
   * Carbon EveChildPlug::GetCurveSetDuration (cpp:327-339): the longest over the curve-set-owning objects.
   *
   * @implemented
   * @carbon
   */

  GetCurveSetDuration(name)
  {
    let duration = 0;
    for (const object of this.objects)
    {
      const owner = CjsGraph.cast(object, ITr2CurveSetOwner);
      if (owner) duration = Math.max(duration, owner.GetCurveSetDuration(name));
    }
    return duration;
  }

  /**
   * Carbon EveChildPlug::GetRangeDuration (cpp:341-353): the longest over the curve-set-owning objects.
   *
   * @implemented
   * @carbon
   */

  GetRangeDuration(name, rangeName)
  {
    let duration = 0;
    for (const object of this.objects)
    {
      const owner = CjsGraph.cast(object, ITr2CurveSetOwner);
      if (owner) duration = Math.max(duration, owner.GetRangeDuration(name, rangeName));
    }
    return duration;
  }

  /**
   * Carbon EveChildPlug::RegisterComponents (cpp:122-135): forward-only to
   * the plugged objects. Gate m_display.
   *
   * @implemented
   * @carbon
   */

  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      for (const object of this.objects)
      {
        object?.Register(registry);
      }
    }
  }

  /**
   * Carbon EveChildPlug::UnRegisterComponents (cpp:141-154): forwards to the
   * plugged objects; no display re-check.
   *
   * @implemented
   * @carbon
   */

  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      for (const object of this.objects)
      {
        object?.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon GetEffectChildByName (EveChildPlug.cpp:422-433): the first object with that name.
   *
   * @implemented
   * @carbon
   */

  GetEffectChildByName(name)
  {
    for (const child of this.objects)
    {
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
    for (const child of this.objects)
    {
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
    for (const child of this.objects)
    {
      const renderable = CjsGraph.cast(child, ITr2DebugRenderable);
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
    for (const child of this.objects)
    {
      const renderable = CjsGraph.cast(child, ITr2DebugRenderable);
      if (renderable)
      {
        renderable.RenderDebugInfo(renderer);
      }
    }
  }

  /**
   * Carbon EveChildPlug::FindSoundEmitter (cpp:486-500): the first child emitter of that name.
   *
   * @implemented
   * @carbon
   */

  FindSoundEmitter(name)
  {
    for (const child of this.objects)
    {
      const owner = CjsGraph.cast(child, ITr2SoundEmitterOwner);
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

}

// EveChildPlug_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
