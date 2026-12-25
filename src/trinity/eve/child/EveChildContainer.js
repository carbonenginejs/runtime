import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { exposure as be } from "#be";
import { Tr2PerObjectDataStandard } from "../../core/rawData/perObjectData/Tr2PerObjectDataStandard.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildContainer.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildContainer.cpp
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildContainer_Blue.cpp
import { INotify } from "#exposure/interfaces/INotify";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { ITr2LightOwner } from "../lights/ITr2LightOwner.js";
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { EveEntity } from "../EveEntity.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { BLUELISTEVENT } from "#consts/blue";
import { mat4 } from "#math/mat4";
import { IEveInheritPropertiesOwner } from "../IEveInheritPropertiesOwner.js";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { getBoneList } from "../../core/animation/Tr2GrannyAnimation.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2RingBuffer, Tr2RingBufferOffsets } from "../../core/device/Tr2RingBuffer/index.js";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { EveChildTransform, applyTransformModifiers } from "./EveChildTransform.js";
import { EveChildInheritProperties } from "./EveChildInheritProperties.js";
import { EveChildUpdateParams } from "../EveChildUpdateParams.js";
import { EveComponentType } from "../EntityComponents.js";
import { BoundingSphereQuery } from "../../generated/eve/enums.js";
import { Origin } from "#consts/trinity";
import { Tr2RenderReason } from "../../generated/trinityCore/enums.js";
import { TR2SHADERMODEL } from "#consts/graphics";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { Tr2Lod } from "../EveLODHelper.js";
import { Tr2PerObjectData } from "../../core/rawData/perObjectData/Tr2PerObjectData.js";
import {
  createChildPerObjectRecords,
  inheritParentPerObjectData,
  stampChildTransforms
} from "../perObjectData/childPerObjectRecords.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { ITr2SoundEmitterOwner } from "../ITr2SoundEmitterOwner.js";
import { ITr2ControllerOwner } from "../../controllers/ITr2ControllerOwner.js";
import { ITr2ActionController } from "../../controllers/ITr2Controller/ITr2ActionController.js";
import { IsMatch, blue, EnumRegistrationType, BlueList, BlueClasses } from "#blue";
import { IEveEffectChildrenOwner } from "./IEveEffectChildrenOwner.js";
import { IEveSpaceObjectAttachmentOwner } from "../attachment/IEveSpaceObjectAttachmentOwner.js";
import { ITr2Controller } from "../../controllers/ITr2Controller/ITr2Controller.js";
import { UnlinkReason } from "../../controllers/enums.js";
import { IEveSpaceObjectAttachment } from "../attachment/IEveSpaceObjectAttachment.js";
import { Tr2Light } from "../lights/Tr2Light.js";
import { IEveChildTransformModifier } from "./modifiers/IEveChildTransformModifier.js";
import { IEveFxAttribute } from "../spaceObject/fxAttributes/IEveFxAttribute.js";
import { TriCurveSet } from "../../curves/TriCurveSet.js";
import { TriObserverLocal } from "../../core/variable/TriObserverLocal.js";
import { RawData } from "../../core/rawData/RawData.js";

const VS_BONE_OFFSETS = RawData.FieldOffset("EveSpaceObjectVSData", "boneOffsets");


/**
 * Space-object child that groups other children under one transform, owning
 * their curve sets, controllers, observers, lights, attachments and transform
 * modifiers, and gating them on a display-quality filter.
 */
@be.define({
  notOwned: [
    "animationOwner"
  ],
  name: "EveChildContainer",
  boundaries: [
    "controllers"
  ],
  // EveChildContainer.h:33-49: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2Renderable, ITr2CurveSetOwner, IInitialize, INotify, IListNotify, IEveEffectChildrenOwner, ITr2DebugRenderable, IShaderConfigurer, ITr2SoundEmitterOwner, ITr2ControllerOwner, IEveInheritPropertiesOwner, IEveSpaceObjectAttachmentOwner, ITr2LightOwner, EveEntity ],
  // EveChildContainer_Blue.cpp:32-112, in Carbon's order.
  interfaces: [ EveEntity, ITr2LightOwner, EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, IInitialize, IListNotify, INotify, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, ITr2ControllerOwner, IEveInheritPropertiesOwner, IEveSpaceObjectAttachmentOwner, ITr2Renderable ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "updateOnDisplay", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mute", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "objects", be.READ | be.PERSIST ],
    [ be.ATTR, "transformModifiers", be.READ | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "alwaysOn", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "displayFilter", be.READWRITE | be.PERSIST | be.ENUM | be.NOTIFY, "trinity.EveChildContainer.DisplayQualityModifier" ],
    [ be.PROP_RO, "isRendering" ],
    [ be.PROP_RO, "isUpdating" ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useStaticRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useStaticScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "observers", be.READ | be.PERSIST ],
    [ be.ATTR, "lights", be.READ | be.PERSIST ],
    [ be.ATTR, "fxAttributes", be.READ | be.PERSIST ],
    [ be.ATTR, "controllers", be.READ | be.PERSIST ],
    [ be.ATTR, "inheritProperties", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "origin", be.READ ],
    [ be.ATTR, "attachments", be.READ | be.PERSIST ],
    [ be.ATTR, "animationOwner", be.READ ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.METHOD, "SetProceduralContainerVariable", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ],
    [ meta.ATTR, "animationOwner", meta.PERSIST ],
    [ meta.ATTR, "origin", meta.PERSIST ],
    [ meta.ATTR, "isPlacementRoot", meta.PERSIST ]
  ]
})
export class EveChildContainer extends EveSpaceObjectChild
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

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/EveChildContainer_Blue.cpp:59); chooser EveChildContainerDataSetShaderChooser (trinity/trinity/Eve/SpaceObject/Children/EveChildContainer_Blue.cpp:14). */
  @type.int32
  @type.enum("trinity.EveChildContainer.DisplayQualityModifier")
  displayFilter = 5;

  /** m_objects (PEveSpaceObjectChildVector) [READ, PERSIST] */
  @type.list("EveSpaceObjectChild")
  objects = new BlueList();

  /** m_transformModifiers (PIEveChildTransformModifierVector) [READ, PERSIST] */
  @type.list("IEveChildTransformModifier")
  transformModifiers = new BlueList();

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_mute (bool) [READWRITE, NOTIFY] */
  @type.boolean
  mute = false;


  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */
  @type.boolean
  display = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_isAlwaysOn (bool) [READWRITE, PERSIST] */
  @type.boolean
  alwaysOn = false;

  /** m_updateOnDisplay (bool) [READWRITE, PERSIST] */
  @type.boolean
  updateOnDisplay = true;

  /** m_attachments (PIEveSpaceObjectAttachmentVector) [READ, PERSIST] */
  @type.list("IEveSpaceObjectAttachment")
  attachments = new BlueList();

  /** m_observers (PTriObserverLocalVector) [READ, PERSIST] */
  @type.list("TriObserverLocal")
  observers = new BlueList();

  /** m_fxAttributes (PIEveFxAttributeVector) [READ, PERSIST] */
  @type.list("IEveFxAttribute")
  fxAttributes = new BlueList();

  /** m_lights (PTr2LightVector) [READ, PERSIST] */
  @type.list("Tr2Light")
  lights = new BlueList();

  /** m_controllers (PITr2ControllerVector) [READ, PERSIST] */
  @type.list("ITr2Controller")
  controllers = new BlueList();

  /**
   * Unlinks controllers for deletion and detaches this owner's native back pointers.
   * Carbon: ~EveChildContainer (trinity/trinity/Eve/SpaceObject/Children/EveChildContainer.cpp:56-63).
   * @adapted Detaches owned list observers as BlueList member destruction does (blueexposure/include/BlueListUtil.h:198-204), retaining content.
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
    this.objects.SetNotify(null);
    this.attachments.SetNotify(null);
    this.lights.SetNotify(null);
  }

  /** m_inheritProperties (EveChildInheritPropertiesPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveChildInheritProperties")
  inheritProperties = null;

  // SOF-authored placement values; persisted so the values interchange
  // reproduces Carbon's hidden container placement state.
  /**
   * Animation owner supplying this container's parent bone transforms.
   * Carbon animationOwner (EveChildContainer.h:209).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {ITr2GrannyAnimationOwner|null}
   */
  @type.object.ref("ITr2GrannyAnimationOwner")
  animationOwner = null;

  /**
   * Origin mode used to place this child container.
   * Carbon origin (EveChildContainer.h:206).
   *
   * @adapted Carbon's row is READ; ours persists it only so SOF can populate it through values until the SOF build path returns.
   * @type {number}
   */
  @type.int32
  @type.enum("trinity.EveSpaceObjectChild.Origin")
  origin = 0;

  /** @carbon */
  @type.boolean
  isPlacementRoot = false;

  /** @carbon */
  _controllerVariables = new Map();

  // Carbon m_worldVelocity/m_ownerMaxSpeed/m_activationStrength/m_hasUpdated:
  // runtime-only frame state (never persisted; Carbon keeps them out of the
  // Blue surface too).
  /** @carbon */
  _worldVelocity = vec3.create();

  /** @carbon */
  _ownerMaxSpeed = 0;

  /** @carbon */
  _activationStrength = 1;

  /** m_vsData / m_psData - this container's PERSISTENT per-object pair. */
  _perObjectData = createChildPerObjectRecords();

  /**
   * Carbon m_boneOffsets: where the animation owner's palette landed in the bone ring, this frame and last.
   *
   * @carbon
   */
  _boneOffsets = new Tr2RingBufferOffsets();

  /** Carbon's local `lastWorldTransform`, kept across frames here. */
  _lastWorldTransform = mat4.create();

  /**
   * Scratch for Carbon's local `newParams` (cpp:499, 582), the by-value copy of the caller's params handed to the
   * children. Per instance, not class scratch: a container can hold a container, so one class-level record would be
   * overwritten mid-update while this container's loop still hands it out.
   */
  _newParams = new EveChildUpdateParams();

  /** @carbon */
  _hasUpdated = false;

  /**
   * Carbon EveChildContainer constructor (cpp:42-45).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.controllers.SetNotify(this);
    this.objects.SetNotify(this);
    this.attachments.SetNotify(this);
    this.lights.SetNotify(this);
  }

  /**
   * Carbon MAP_PROPERTY_READONLY "isRendering" over IsRendering
   * (EveChildContainer_Blue.cpp:60): whether the children render under the
   * current display filter and shader settings.
   *
   * @returns {boolean} The result of IsRendering.
   * @implemented
   */
  @type.boolean
  get isRendering()
  {
    return this.IsRendering();
  }

  /**
   * Carbon MAP_PROPERTY_READONLY "isUpdating" over IsUpdating
   * (EveChildContainer_Blue.cpp:61): whether the children update under the
   * current display filter and shader settings.
   *
   * @returns {boolean} The result of IsUpdating.
   * @implemented
   */
  @type.boolean
  get isUpdating()
  {
    return this.IsUpdating();
  }

  /**
   * Links every authored controller that is not already linked to this
   * container, so controller variables and events reach them.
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
      if (!controller.IsLinked())
      {
        controller.Link(this);
      }
    }
    return true;
  }

  /**
   * Carbon EveChildContainer::OnModified (cpp:76-88): display/displayFilter
   * changes re-register with the scene component registry; a mute notification
   * fans out to children and observers.
   *
   * @param {*} [value] The changed member, matched against "display", "displayFilter" and "mute" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "display") || IsMatch(value, "displayFilter"))
    {
      this.ReRegister();
    }
    if (IsMatch(value, "mute"))
    {
      this.MuteChildren();
    }
    return true;
  }

  /**
   * Carbon EveChildContainer::Setup (EveChildContainer.cpp:839-842): applies the SRT values through
   * EveChildTransform's Setup, qualified.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Returns the authored container name, which GetEffectChildByName matches
   * against on the parent side.
   *
   * @returns {string} The container name.
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored container name, coercing nullish to the empty string.
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Records whether this container's placement was authored in space or by SOF
   * (the Origin enum).
   *
   * @param {number} origin An EveSpaceObjectChild.Origin value, stored as an integer.
   * @implemented
   * @carbon
   */
  SetOrigin(origin)
  {
    this.origin = Number(origin) | 0;
  }

  /**
   * Stores the always-on flag that IsAlwaysOn reports to the owner.
   *
   * @param {boolean} alwaysOn Whether the container is always on.
   * @implemented
   * @carbon
   */
  SetAlwaysOn(alwaysOn)
  {
    this.alwaysOn = !!alwaysOn;
  }

  /**
   * Reports the authored always-on flag.
   *
   * @returns {boolean} The always-on flag.
   * @implemented
   * @carbon
   */
  IsAlwaysOn()
  {
    return this.alwaysOn;
  }

  /**
   * Sets the display-quality filter that IsRendering tests the current shader
   * model against, which in turn gates every update and render path on this
   * container.
   *
   * @param {number} filter A DisplayQualityModifier value, stored as an integer.
   * @implemented
   * @carbon
   */
  SetDisplayQualityModifier(filter)
  {
    this.displayFilter = Number(filter) | 0;
  }

  /**
   * Sets the mute flag and, only when it changes, pushes it down to the
   * contained children and local observers.
   *
   * @param {boolean} mute Whether the container is muted.
   * @implemented
   * @carbon
   */
  SetMute(mute)
  {
    const next = !!mute;
    if (next !== this.mute)
    {
      this.mute = next;
      this.MuteChildren();
    }
  }

  /**
   * Pushes this container's current mute flag onto every contained child and
   * local observer - it mutates their state, not the container's.
   *
   * @implemented
   * @carbon
   */
  MuteChildren()
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      child.SetMute(this.mute);
    }
    const observers = this.observers;
    for (let i = 0; i < observers.length; i++)
    {
      const observer = observers[i];
      observer.SetMute(this.mute);
    }
  }

  /**
   * Appends a transform modifier; modifiers fold over the container's world
   * transform in insertion order on each async update.
   *
   * @param {object} modifier The transform modifier to append.
   * @implemented
   * @carbon
   */
  AddTransformModifier(modifier)
  {
    this.transformModifiers.push(modifier);
  }

  /**
   * Appends a local audio observer, which is re-placed from the container's
   * world transform on every sync update.
   *
   * @param {object} observer The audio observer to append.
   * @implemented
   * @carbon
   */
  AddObserver(observer)
  {
    this.observers.push(observer);
  }

  /**
   * Appends a controller, links it to this container, and replays every
   * controller variable set so far onto it so it starts in sync.
   *
   * @param {object} controller The controller to append.
   * @implemented
   * @carbon
   */
  AddController(controller)
  {
    // The link and the variable replay are the INSERTED arm (cpp:119-128).
    this.controllers.Append(controller);
  }

  /**
   * Records a named float variable, pushes it to every controller on this
   * container, and recurses into the contained children; the recorded value is
   * also replayed onto controllers and children added later.
   *
   * @param {string} name Controller variable name; null or undefined is the empty string.
   * @param {number} value Controller variable value.
   * @implemented
   */
  SetControllerVariable(name, value)
  {
    const key = String(name ?? "");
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
      const child = objects[i];
      child.SetControllerVariable(key, next);
    }
  }

  /**
   * Fires a named controller event on every controller here and recurses into
   * the contained children.
   *
   * @param {string} name Controller event name; null or undefined is the empty string.
   * @implemented
   */
  HandleControllerEvent(name)
  {
    const eventName = String(name ?? "");
    const controllers = this.controllers;
    for (let i = 0; i < controllers.length; i++)
    {
      const controller = controllers[i];
      controller.HandleEvent(eventName);
    }
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      child.HandleControllerEvent(eventName);
    }
  }

  /**
   * Starts every controller here and recurses into the contained children.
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
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      child.StartControllers();
    }
  }

  /**
   * Forwards a procedural container variable to the contained children; a plain
   * container holds none of its own.
   *
   * @param {string} name Procedural container variable name.
   * @param {number} value Procedural container variable value.
   * @implemented
   */
  SetProceduralContainerVariable(name, value)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      child.SetProceduralContainerVariable(name, value);
    }
  }

  /**
   * Returns the first direct child whose GetName()/name matches, or null; the
   * search does not recurse into nested containers.
   *
   * @param {string} name The child name to find; null or undefined is the empty string.
   * @returns {EveSpaceObjectChild|null} The first direct child with that name, or null.
   * @implemented
   * @carbon
   */
  GetEffectChildByName(name)
  {
    const target = String(name ?? "");
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      if (child.GetName() === target)
      {
        return child;
      }
    }
    return null;
  }

  /**
   * Carbon OnListModified (EveChildContainer.cpp:113-215), the owner reacting
   * to its own lists. Carbon installs itself on four of them at cpp:42-45.
   *
   * Controllers link and replay the recorded variables on insert, unlink on
   * remove, unlink every one on unload. Objects go through the shared
   * child-registration helper AND, when this container is in a registry,
   * register or unregister as entities; attachments do the entity half only.
   * A newly inserted object also receives the inherited properties.
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} [_key] List key of the change; unused.
   * @param {number} [_key2] Second list key of the change; unused.
   * @param {*} [value] The inserted or removed item.
   * @param {BlueList|null} [list] The list that changed: controllers, objects, attachments or lights.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK;
    const loading = (event & BLUELISTEVENT.BELIST_LOADING) !== 0;

    if (list === this.controllers && !loading)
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
    }
    else if (list === this.objects && !loading)
    {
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

      this._NotifyEntityRegistration(masked, value, this.objects);
    }

    if (list === this.attachments && !loading)
    {
      this._NotifyEntityRegistration(masked, value, this.attachments);
    }

    // Carbon's BlueCastPtr<IEveInheritPropertiesOwner>, a silent QueryThisInterface (cpp:217, 228).
    if (list === this.objects && masked === BLUELISTEVENT.BELIST_INSERTED && this.inheritProperties
      && BeClasses.QueryThisInterface(value, IEveInheritPropertiesOwner, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT))
    {
      value.SetInheritProperties(this.inheritProperties.GetProperties());
    }
    if (list === this.lights && masked === BLUELISTEVENT.BELIST_INSERTED && this.inheritProperties
      && BeClasses.QueryThisInterface(value, IEveInheritPropertiesOwner, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT))
    {
      value.SetInheritProperties(this.inheritProperties.GetProperties());
    }
    if (list === this.lights)
    {
      const registry = this.GetComponentRegistry();
      if (registry)
      {
        if (masked === BLUELISTEVENT.BELIST_UNLOADSTART || (masked === BLUELISTEVENT.BELIST_REMOVED && !this.lights.length))
        {
          registry.UnRegisterComponent(EveComponentType.LightOwner, this);
        }
        else if (masked === BLUELISTEVENT.BELIST_INSERTED && this.lights.length === 1)
        {
          registry.RegisterComponent(EveComponentType.LightOwner, this);
        }
      }
    }
  }

  /**
   * Carbon cpp:148-177 and cpp:180-210, identical for objects and attachments:
   * entity registration only matters while this container is itself registered.
   *
   * @param {number} masked The masked BLUELISTEVENT value.
   * @param {*} value The inserted or removed item.
   * @param {BlueList} members Every item of the list, unregistered on unload.
   */
  _NotifyEntityRegistration(masked, value, members)
  {
    if (!this.IsInRegistry()) return;
    const registry = this.GetComponentRegistry();
    if (!registry) return;

    // Carbon's BlueCastPtr<EveEntity>, a silent QueryThisInterface (cpp:154, 160, 168, 187, 193, 201).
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
      for (let i = 0; i < members.length; i++)
      {
        const member = members[i];
        const entity = BeClasses.QueryThisInterface(member, EveEntity, member.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(registry);
      }
    }
  }

  /**
   * Appends a child. The registration, the variable replay and the inherited
   * properties are the INSERTED arm's, reached through the list's notify.
   *
   * @param {EveSpaceObjectChild} child The child to append.
   * @returns {EveSpaceObjectChild} The child.
   * @adapted the controller variables are replayed by OnListModified's `objects` arm, on every append, where Carbon
   *   replays them only here (EveChildContainer.cpp:984-990) and its arm does not (cpp:144-177)
   * @carbon
   */
  AddToEffectChildrenList(child)
  {
    this.objects.Append(child);
    return child;
  }

  /**
   * Removes a child by identity; the unregistration is the REMOVED arm's.
   *
   * @param {EveSpaceObjectChild} child The child to remove; nothing happens when it is not in the list.
   * @adapted the unregistration is left to OnListModified's REMOVED arm, where Carbon also unregisters the child here
   *   before the Remove (EveChildContainer.cpp:993-1007)
   * @carbon
   */
  RemoveFromEffectChildrenList(child)
  {
    const index = this.objects.FindKey(child);
    if (index >= 0) this.objects.Remove(index);
  }

  /**
   * Forwards a shader option to every contained child and attachment; the
   * container compiles nothing itself.
   *
   * @param {string} name Shader option name.
   * @param {string} value Shader option value.
   * @implemented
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
    const attachments = this.attachments;
    for (let i = 0; i < attachments.length; i++)
    {
      const attachment = attachments[i];
      if (!attachment) continue;
      attachment.SetShaderOption(name, value);
    }
  }

  /**
   * Stores the Granny animation owner supplied by SOF placement; its controller's bone list replaces the
   * params' in the async pass and feeds the attachments' lights.
   *
   * @param {object|null} animationOwner The animation owner; undefined stores null.
   * @implemented
   * @carbon
   */
  SetAnimationOwner(animationOwner)
  {
    this.animationOwner = animationOwner ?? null;
  }

  /**
   * Flags this container as a SOF placement root - authored placement state,
   * persisted for interchange parity, with no consumer inside the container
   * itself.
   *
   * @param {boolean} isPlacementRoot Whether the container is a placement root.
   * @implemented
   * @carbon
   */
  SetIsPlacementRoot(isPlacementRoot)
  {
    this.isPlacementRoot = !!isPlacementRoot;
  }

  /**
   * Appends an attachment; attachments are the only thing a container renders
   * itself (HasRenderables) and the only thing GetBatches submits.
   *
   * @param {object} attachment The attachment to append.
   * @implemented
   * @carbon
   */
  AddAttachment(attachment)
  {
    // Registering the attachment as an entity is the hook (cpp:180-210).
    this.attachments.Append(attachment);
  }

  /**
   * Drops every attachment, which also stops the container from contributing any
   * renderable of its own.
   *
   * @implemented
   * @carbon
   */
  ClearAttachments()
  {
    this.attachments.Clear();
  }

  /**
   * Reports whether the container owns nothing at all - no children, lights,
   * attachments, controllers, curve sets, transform modifiers or observers.
   *
   * @returns {boolean} True when every owned list is empty.
   * @implemented
   * @carbon
   */
  Empty()
  {
    return this.objects.length === 0 &&
      this.lights.length === 0 &&
      this.attachments.length === 0 &&
      this.controllers.length === 0 &&
      this.curveSets.length === 0 &&
      this.transformModifiers.length === 0 &&
      this.observers.length === 0;
  }

  /**
   * Sync-side frame update (Carbon EveChildContainer::UpdateSyncronous,
   * cpp:490-508): gate on IsUpdating, remember the owner max speed, then
   * recurse into the children with childParent params rebased onto this
   * container's world transform.
   *
   * @implemented
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {EveChildUpdateParams} params
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    if (!this.IsUpdating())
    {
      return;
    }

    this._ownerMaxSpeed = params.ownerMaxSpeed;

    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display; // Carbon: newParams.isVisible &= m_display (EveChildContainer.cpp:500, 583)
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    for (let i = 0; i < this.objects.length; i++)
    {
      const child = this.objects[i];
      child.UpdateSyncronous(updateContext, newParams);
    }
  }

  /**
   * Per-frame async update (Carbon EveChildContainer::UpdateAsyncronous +
   * DoUpdateAsyncronous, cpp:510-638): rebuild the world transform from the
   * parent, tick the controllers, fold the transform modifiers, then recurse
   * into the children with childParent params, update the curve sets and fx
   * attributes, refresh light/attachment bone state, and place the local
   * observers with the params' ball position (cpp:631-635). Carbon's wrapper
   * advances the GPU bone ring buffer and may dispatch the body onto the
   * placement task group (cpp:517-528) - both engine-owned, so the JS port
   * runs the DoUpdateAsyncronous body inline behind the same IsUpdating gate.
   *
   * @adapted The GPU bone ring buffer and task-group dispatch are engine seams; the CPU update fan-out, the
   *   animation owner's bone list and the per-object refresh are ported.
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {EveChildUpdateParams} params - localToWorldTransform + boneCount/bones
   * @returns {Float32Array} worldTransform
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    // Carbon cpp:512: re-arm the once-per-frame palette upload, before the gate.
    this._boneOffsets.AdvanceFrame();

    if (!this.IsUpdating())
    {
      return this.worldTransform;
    }

    // Carbon captures the OUTGOING transform before rebuilding.
    mat4.copy(this._lastWorldTransform, this.worldTransform);

    this.UpdateTransform(params.localToWorldTransform);

    let boneCount = params.boneCount, bones = params.bones;
    const frequency = params.controllerUpdateFrequency;
    for (let j = 0; j < this.controllers.length; j++)
    {
      const controller = this.controllers[j];
      controller.Update(frequency);
    }

    // Carbon cpp:546-549: the animation owner's palette, when it has a controller, replaces the params' before the
    // modifiers fold, and is what the children receive.
    if (this.animationOwner && this.animationOwner.GetAnimationController())
    {
      const boneList = getBoneList(this.animationOwner.GetAnimationController());
      boneCount = boneList.boneCount;
      bones = boneList.bones;
    }

    applyTransformModifiers(this, boneCount, bones);

    this._activationStrength = params.activationStrength;

    // Carbon cpp:558-579: with renderables (its attachments), after the modifiers, inherit the hull's per-object
    // values, rebase the clip data by this child's translation, then stamp our own transforms. A write marks the
    // RawData dirty, standing in for Carbon's InvalidateBufferData.
    if (this.HasRenderables())
    {
      inheritParentPerObjectData(this._perObjectData, params.spaceObjectParent, this.translation);
      stampChildTransforms(this._perObjectData, this.worldTransform, this._lastWorldTransform);
    }

    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display; // Carbon: newParams.isVisible &= m_display (EveChildContainer.cpp:500, 583)
    newParams.childParent = this;
    newParams.boneCount = boneCount;
    newParams.bones = bones;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    // Carbon (cpp:589-600): a space-object-rooted container samples the
    // owner's world velocity; nested containers inherit it via params.
    if (params.spaceObjectParent)
    {
      if (!params.childParent)
      {
        params.spaceObjectParent.GetWorldVelocity(this._worldVelocity);
        vec3.copy(newParams.worldVelocity, this._worldVelocity);
      }
      else
      {
        vec3.copy(this._worldVelocity, params.worldVelocity);
      }
    }

    for (let j = 0; j < this.objects.length; j++)
    {
      const child = this.objects[j];
      child.UpdateAsyncronous(updateContext, newParams);
    }

    // Carbon (cpp:607-614): container-owned curve sets tick with the frame
    // time as BOTH realTime and simTime.
    if (this.curveSets.length)
    {
      const time = updateContext.GetTime();
      for (let j = 0; j < this.curveSets.length; j++)
      {
        const curveSet = this.curveSets[j];
        curveSet.Update__RealTimeSimTime(time, time);
      }
    }

    for (let j = 0; j < this.fxAttributes.length; j++)
    {
      const fxAttribute = this.fxAttributes[j];
      fxAttribute.UpdateAsyncronous(updateContext, newParams);
    }

    for (let j = 0; j < this.lights.length; j++)
    {
      const light = this.lights[j];
      light.SetBoneMatrix(bones, boneCount);
    }

    for (let j = 0; j < this.attachments.length; j++)
    {
      const attachment = this.attachments[j];
      if (!attachment) continue;
      attachment.UpdateLights(this.worldTransform, bones, boneCount, this._activationStrength, 0);
    }

    const observers = this.observers;
    for (let i = 0; i < observers.length; i++)
    {
      observers[i].SetParentBall(params.ballPosition);
      observers[i].Update(this.worldTransform);
    }

    this._hasUpdated = true;
    return this.worldTransform;
  }

  /**
   * Frame visibility fan-out (Carbon EveChildContainer::UpdateVisibility,
   * cpp:379-410): gate on display/IsUpdating, recurse into the children with
   * the unchanged parent transform/LOD, then refresh attachment visibility
   * against this container's world transform.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext - frame context
   * @param {Float32Array} parentTransform
   * @param {number} parentLod - parent Tr2Lod level
   * @returns {boolean} whether the fan-out ran
   * @carbon
   */
  UpdateVisibility(updateContext, parentTransform = null, parentLod = Tr2Lod.TR2_LOD_HIGH)
  {
    if (!this.display)
    {
      return false;
    }
    if (!this.IsUpdating())
    {
      return false;
    }

    for (let i = 0; i < this.objects.length; i++)
    {
      const child = this.objects[i];
      child.UpdateVisibility(updateContext, parentTransform, parentLod);
    }

    if (this.HasRenderables())
    {
      // cpp:398-409 - the container has no updater of its own; the palette
      // comes from whichever object owns the animation.
      const boneList = getBoneList(this.animationOwner ? this.animationOwner.GetAnimationController() : null);
      const bones = boneList.bones, boneCount = boneList.boneCount;

      for (let i = 0; i < this.attachments.length; i++)
      {
        const attachment = this.attachments[i];
        if (!attachment) continue;
        attachment.UpdateVisibility(updateContext, this.worldTransform, bones, boneCount);
      }
    }
    return true;
  }

  /**
   * Carbon EveChildContainer::GetRenderables (cpp:412-432): the container
   * itself renders only when it owns attachments; children always recurse.
   *
   * @param {Array} out Receives this container when it has attachments, then the children's renderables.
   * @returns {Array} The same out array.
   * @implemented
   * @carbon
   */
  GetRenderables(out)
  {
    if (!this.display || !this._hasUpdated)
    {
      return out;
    }
    if (!this.IsRendering())
    {
      return out;
    }

    if (this.HasRenderables())
    {
      out.push(this);
    }

    for (let i = 0; i < this.objects.length; i++)
    {
      const child = this.objects[i];
      child.GetRenderables(out);
    }
    return out;
  }

  /**
   * Combines the children's spheres using Carbon's BoundingSphereSetOrUpdate.
   * The temporary sphere is seeded once per call and reused across children, including those that leave it unchanged.
   *
   * @implemented
   * @param {vec4} out Receives the combined sphere when a child reports one.
   * @param {number} [_query] A BoundingSphereQuery; unused, as in Carbon.
   * @returns {boolean} Whether any child reports a sphere.
   * @carbon EveChildContainer.cpp:428-446; Utilities/BoundingSphere.h:30-40
   */
  GetBoundingSphere(out, _query = BoundingSphereQuery.EVE_BOUNDS_NORMAL)
  {
    if (!this.IsUpdating())
    {
      return false;
    }

    const childSphere = vec4.set(vec4.alloc(), 0, 0, 0, -1);
    try
    {
      let success = false;
      for (let i = 0; i < this.objects.length; i++)
      {
        const child = this.objects[i];
        if (child.GetBoundingSphere(childSphere, BoundingSphereQuery.EVE_BOUNDS_NORMAL))
        {
          if (success)
          {
            sph3.boundingSphereUpdateCarbon__AddSphere(out, childSphere);
          }
          else
          {
            vec4.copy(out, childSphere);
          }
          success = true;
        }
      }
      return success;
    }
    finally
    {
      vec4.unalloc(childSphere);
    }
  }

  /**
   * Carbon EveChildContainer::RegisterWithQuadRenderer (cpp:448-458): the
   * children's quad effects, then the attachments'.
   *
   * @param {object} quadRenderer The Tr2QuadRenderer, passed to the children and attachments.
   * @implemented
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      child.RegisterWithQuadRenderer(quadRenderer);
    }
    const attachments = this.attachments;
    for (let i = 0; i < attachments.length; i++)
    {
      const attachment = attachments[i];
      attachment.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon EveChildContainer::AddQuadsToQuadRenderer (cpp:460-488): the
   * children add theirs, then the attachments in world space at full
   * activation, posed by the animation owner's bones.
   *
   * @param {object} frustum The TriFrustum, passed to the children.
   * @param {object} quadRenderer The Tr2QuadRenderer that receives the quads.
   * @implemented
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display || !this._hasUpdated)
    {
      return;
    }
    if (!this.IsRendering())
    {
      return;
    }
    for (let i = 0; i < this.objects.length; i++)
    {
      const child = this.objects[i];
      child.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
    if (this.attachments.length)
    {
      const boneList = getBoneList(this.animationOwner ? this.animationOwner.GetAnimationController() : null);
      const bones = boneList.bones, boneCount = boneList.boneCount;
      for (let i = 0; i < this.attachments.length; i++)
      {
        const attachment = this.attachments[i];
        attachment.AddToQuadRenderer(quadRenderer, this.worldTransform, 1.0, 0.0, bones, boneCount);
      }
    }
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildContainer.cpp:644-647): copies the world transform into out, and returns out.
   *
   * @implemented
   * @param {mat4} out - receives the transform
   * @returns {mat4} out
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Carbon EveChildContainer::ChangeLOD (cpp:649-655): fan-out only.
   *
   * @param {number} lod The owner's new LOD, passed to the children.
   * @implemented
   * @carbon
   */
  ChangeLOD(lod)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      child.ChangeLOD(lod);
    }
  }

  /**
   * Carbon EveChildContainer::GetLights (cpp:657-675): each light is added
   * with the container world transform and the average basis-length scaling
   * ((|X| + |Y| + |Z|) / 3 of the world basis rows - single-matrix reads, no
   * composition). Lights are submitted through the supplied manager.
   *
   * @param {object} lightManager The light manager each light is added to.
   * @implemented
   * @carbon
   */
  GetLights(lightManager)
  {
    if (!this.display || !this._hasUpdated)
    {
      return;
    }
    if (!this.IsRendering())
    {
      return;
    }

    const m = this.worldTransform;
    const scaling = (
      Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) +
      Math.sqrt(m[4] * m[4] + m[5] * m[5] + m[6] * m[6]) +
      Math.sqrt(m[8] * m[8] + m[9] * m[9] + m[10] * m[10])
    ) / 3;

    const lights = this.lights;
    for (let i = 0; i < lights.length; i++)
    {
      const light = lights[i];
      light.AddLight(lightManager, m, scaling);
    }
  }

  /**
   * Carbon EveChildContainer::GetBatches (cpp:1134-1143): attachments only,
   * gated on display, the NORMAL render reason, and a non-zero activation
   * strength. Returns whether any batch was committed (JS addition; Carbon
   * returns void).
   *
   * @param {object} batches The batch accumulator, passed to the attachments.
   * @param {number} batchType The TriBatchType being collected.
   * @param {object} perObjectData Per-object data, passed to the attachments.
   * @param {number} [reason] The Tr2RenderReason; only the normal reason draws.
   * @returns {boolean} Whether any attachment committed a batch.
   * @implemented
   * @carbon
   */
  GetBatches(batches, batchType, perObjectData, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    if (!this.display || reason !== Tr2RenderReason.TR2RENDERREASON_NORMAL || this._activationStrength === 0)
    {
      return false;
    }

    let committed = false;
    for (let i = 0; i < this.attachments.length; i++)
    {
      const attachment = this.attachments[i];
      if (!attachment) continue;
      committed = attachment.GetBatches(batches, batchType, perObjectData, reason) === true || committed;
    }
    return committed;
  }

  /**
   * Carbon EveChildContainer::HasTransparentBatches (cpp:1145-1148).
   *
   * @returns {boolean} Always false.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Carbon EveChildContainer::GetSortValue (cpp:1150-1153).
   *
   * @returns {number} Always 0.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    return 0;
  }

  /**
   * Carbon EveChildContainer::GetPerObjectData (cpp:1201-1221): uploads the
   * animation owner's bone palette to the BoneTransforms ring and stamps
   * [current offset, previous offset, bone count], then hands back this
   * container's two PERSISTENT buffers. Before any upload the offsets are
   * INVALID_OFFSET, Carbon's no-draw state.
   *
   * @param {ITriRenderBatchAccumulator} accumulator The batch accumulator the record is allocated from.
   * @returns {Tr2PerObjectDataStandard} A record over this container's vertex and pixel data.
   * @adapted Tr2PerObjectDataWithPersistentBuffers is not ported, so a Tr2PerObjectDataStandard allocated from the
   *   accumulator holds the persistent data; a JavaScript allocation throws rather than answering null, so there is no
   *   null return. Where the backend has bone blocks the palette is set as one and boneOffsets 0 and 1 are written 0.
   *   Tr2RingBuffer.GetInstance takes its element name, stride and render context as arguments where Carbon's is a
   *   template.
   * @carbon
   */
  GetPerObjectData(accumulator)
  {
    let palette = null, paletteCount = 0;
    if (this.animationOwner)
    {
      const animation = this.animationOwner.GetAnimationController();
      if (animation && animation.IsInitialized())
      {
        const boneCount = animation.GetMeshBoneCount();
        palette = animation.GetMeshBoneMatrixList();
        paletteCount = boneCount;
        this._perObjectData.vs.GetUints()[VS_BONE_OFFSETS + 2] = boneCount;
        const ring = Tr2RingBuffer.GetInstance("Float4x3", 48, Tr2RenderContext_GetMainThreadRenderContext());
        this._boneOffsets.UploadTransforms(ring, animation.GetMeshBoneMatrixList(), boneCount);
      }
    }
    // A bone block is per object, so both palettes read from its start.
    const blockCapacity = Tr2RenderContext_GetMainThreadRenderContext().GetCaps().BONE_BLOCK_CAPACITY;
    const boneOffsets = this._perObjectData.vs.GetUints();
    boneOffsets[VS_BONE_OFFSETS] = blockCapacity ? 0 : this._boneOffsets.GetCurrentFrameOffset();
    boneOffsets[VS_BONE_OFFSETS + 1] = blockCapacity ? 0 : this._boneOffsets.GetPreviousFrameOffset();
    this._perObjectData.vs.Invalidate();

    const data = accumulator.Allocate(Tr2PerObjectDataStandard);
    data.vs = this._perObjectData.vs;
    data.ps = this._perObjectData.ps;
    if (blockCapacity && palette) data.SetBoneBlock(palette, paletteCount, blockCapacity, "EveChildContainer");
    return data;
  }

  /**
   * Carbon EveChildContainer::HasRenderables (cpp:1150-1153): the container
   * renders only for its attachments.
   *
   * @returns {boolean} True when the container has attachments.
   * @implemented
   * @carbon
   */
  HasRenderables()
  {
    return this.attachments.length > 0;
  }

  /**
   * Carbon EveChildContainer::IsRendering (cpp:337-362): whether the renderer's
   * current shader model passes this container's display filter.
   *
   * @implemented
   * @returns {boolean} Whether the container renders at the current shader model.
   * @carbon
   */
  IsRendering()
  {
    const settings = Tr2Renderer.GetShaderModel();
    const filter = EveChildContainer.DisplayQualityModifier;

    if (settings === TR2SHADERMODEL.TR2SM_AUTHORING && this.displayFilter !== filter.ONLY_REFLECTIONS)
    {
      return true;
    }

    switch (this.displayFilter)
    {
      case filter.SHADER_LOW:
        return settings === TR2SHADERMODEL.TR2SM_3_0_LO;
      case filter.SHADER_LOWMID:
        return settings <= TR2SHADERMODEL.TR2SM_3_0_HI;
      case filter.SHADER_MED:
        return settings === TR2SHADERMODEL.TR2SM_3_0_HI;
      case filter.SHADER_HIGHMID:
        return settings >= TR2SHADERMODEL.TR2SM_3_0_HI;
      case filter.SHADER_HIGH:
        return settings === TR2SHADERMODEL.TR2SM_3_0_DEPTH;
      case filter.SHADER_ALL:
        return true;
      case filter.ONLY_REFLECTIONS:
        return false;
    }
    return false;
  }

  /**
   * Carbon EveChildContainer::IsUpdating (cpp:364-367).
   *
   * @returns {boolean} Whether the children update under the display flags and display filter.
   * @implemented
   * @carbon
   */
  IsUpdating()
  {
    return (this.display || !this.updateOnDisplay) &&
      (this.IsRendering() || this.displayFilter === EveChildContainer.DisplayQualityModifier.ONLY_REFLECTIONS);
  }

  /**
   * Carbon EveChildContainer::RegisterComponents (cpp:258-284): LightOwner
   * when lights are authored, then forwards the contained objects and the
   * attachments. Gate m_display && IsUpdating().
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display && this.IsUpdating())
    {
      if (this.lights.length)
      {
        registry.RegisterComponent(EveComponentType.LightOwner, this);
      }

      const objects = this.objects;
      for (let i = 0; i < objects.length; i++)
      {
        const object = objects[i];
        const entity = BeClasses.QueryThisInterface(object, EveEntity, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.Register(registry);
      }

      const attachments = this.attachments;
      for (let i = 0; i < attachments.length; i++)
      {
        const attachment = attachments[i];
        const entity = BeClasses.QueryThisInterface(attachment, EveEntity, attachment.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.Register(registry);
      }
    }
  }

  /**
   * Carbon EveChildContainer::UnRegisterComponents (cpp:290-311): forwards
   * the contained objects and attachments only (own components were already
   * removed by EveEntity::UnRegister, EveEntity.cpp:90); no display/IsUpdating
   * re-check.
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

      const attachments = this.attachments;
      for (let i = 0; i < attachments.length; i++)
      {
        const attachment = attachments[i];
        const entity = BeClasses.QueryThisInterface(attachment, EveEntity, attachment.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon EveChildContainer::PlayCurveSet (cpp:682-712): named own sets play
   * (or play a named range); curve-set-owning children are asked too.
   *
   * @param {string} name Name of the curve sets to play.
   * @param {string} [rangeName] Name of the range to play; empty plays the whole set.
   * @implemented
   * @carbon
   */
  PlayCurveSet(name, rangeName = "")
  {
    if (!this.IsUpdating())
    {
      return;
    }

    const target = String(name ?? "");
    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curveSet = curveSets[i];
      if (curveSet.GetName() !== target)
      {
        continue;
      }
      if (rangeName)
      {
        curveSet.PlayTimeRange(rangeName);
      }
      else
      {
        curveSet.ResetTimeRange();
        curveSet.Play();
      }
    }

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.PlayCurveSet(target, rangeName);
    }
  }

  /**
   * Carbon EveChildContainer::StopCurveSet (cpp:746-768).
   *
   * @param {string} name Name of the curve sets to stop.
   * @implemented
   * @carbon
   */
  StopCurveSet(name)
  {
    if (!this.IsUpdating())
    {
      return;
    }

    const target = String(name ?? "");
    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curveSet = curveSets[i];
      if (curveSet.GetName() === target)
      {
        curveSet.Stop();
      }
    }

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.StopCurveSet(target);
    }
  }

  /**
   * Carbon EveChildContainer::UpdateCurveSet (cpp:770-786): samples matching
   * own and child sets at an explicit time (both clocks, as Carbon does).
   *
   * @param {string} name Name of the curve sets to sample.
   * @param {number} time The time to sample at, used for both clocks.
   * @implemented
   * @carbon
   */
  UpdateCurveSet(name, time)
  {
    const target = String(name ?? "");
    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curveSet = curveSets[i];
      if (curveSet.GetName() === target)
      {
        curveSet.Update__RealTimeSimTime(time, time);
      }
    }

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.UpdateCurveSet(target, time);
    }
  }

  /**
   * Carbon EveChildContainer::PlayAllCurveSets (cpp:714-728): children
   * first, then every own set.
   *
   * @implemented
   * @carbon
   */
  PlayAllCurveSets()
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.PlayAllCurveSets();
    }
    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curveSet = curveSets[i];
      curveSet.Play();
    }
  }

  /**
   * Carbon EveChildContainer::StopAllCurveSets (cpp:730-744).
   *
   * @implemented
   * @carbon
   */
  StopAllCurveSets()
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.StopAllCurveSets();
    }
    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curveSet = curveSets[i];
      curveSet.Stop();
    }
  }

  /**
   * Carbon EveChildContainer::GetCurveSetDuration (cpp:788-813): maximum
   * GetMaxCurveDuration over matching own and child sets.
   *
   * @param {string} name Name of the curve sets to measure.
   * @returns {number} The longest duration, or 0 while the container is not updating.
   * @implemented
   * @carbon
   */
  GetCurveSetDuration(name)
  {
    if (!this.IsUpdating())
    {
      return 0;
    }

    const target = String(name ?? "");
    let duration = 0;
    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curveSet = curveSets[i];
      if (curveSet.GetName() === target)
      {
        duration = Math.max(duration, curveSet.GetMaxCurveDuration());
      }
    }

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) duration = Math.max(duration, owner.GetCurveSetDuration(target));
    }
    return duration;
  }

  /**
   * Carbon EveChildContainer::GetRangeDuration (cpp:809-834): maximum named
   * range duration over matching own and child sets.
   *
   * @param {string} name Name of the curve sets to measure.
   * @param {string} rangeName Name of the range to measure.
   * @returns {number} The longest range duration, or 0 while the container is not updating.
   * @implemented
   * @carbon
   */
  GetRangeDuration(name, rangeName)
  {
    if (!this.IsUpdating())
    {
      return 0;
    }

    const target = String(name ?? "");
    let duration = 0;
    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curveSet = curveSets[i];
      if (curveSet.GetName() === target)
      {
        duration = Math.max(duration, curveSet.GetRangeDuration(rangeName));
      }
    }

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) duration = Math.max(duration, owner.GetRangeDuration(target, rangeName));
    }
    return duration;
  }

  /**
   * Carbon EveChildContainer::GetControllerValueByName (cpp:1077-1092):
   * Carbon returns bool with a float& out; the JS port returns the value or
   * null when no action controller exposes the named float variable. The native
   * ITr2ActionController cast filters controllers before the required getter call.
   *
   * @param {string} name The float variable name; null or undefined is the empty string.
   * @returns {number|null} The first action controller's value for the variable, or null.
   * @adapted The bool + float& out-param pair collapses to value-or-null in JS.
   * @carbon
   */
  GetControllerValueByName(name)
  {
    const key = String(name ?? "");
    const controllers = this.controllers;
    for (let i = 0; i < controllers.length; i++)
    {
      const candidate = controllers[i];
      const controller = BeClasses.QueryThisInterface(candidate, ITr2ActionController, candidate.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (!controller) continue;
      const value = controller.GetFloatVariableByName(key);
      if (value !== undefined && value !== null)
      {
        return value;
      }
    }
    return null;
  }

  /**
   * Carbon EveChildContainer::GetWorldVelocity (cpp:1012-1015).
   *
   * @param {vec3} out Receives the world velocity.
   * @returns {vec3} The out vector.
   * @implemented
   * @carbon
   */
  GetWorldVelocity(out)
  {
    return vec3.copy(out, this._worldVelocity);
  }

  /**
   * Carbon EveChildContainer::GetOwnerMaxSpeed (cpp:1073-1076).
   *
   * @returns {number} The owner's maximum speed.
   * @implemented
   * @carbon
   */
  GetOwnerMaxSpeed()
  {
    return this._ownerMaxSpeed;
  }

  /**
   * Propagates the owning space object through the complete child subtree.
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
   * Propagates a modular part tag through the complete child subtree.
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
   * Carbon EveChildContainer::CollectOwnedLocatorSets (EveChildContainer.cpp:1237-1245): collects locator sets owned by
   * nested children in object-local space; the local transform is computed, not written.
   *
   * @param {mat4} parentTransform The parent's transform, composed with this container's local transform.
   * @param {Array} out Receives the children's locator-set records.
   * @implemented
   * @carbon
   */
  CollectOwnedLocatorSets(parentTransform, out)
  {
    const transform = this.ComputeLocalTransform(mat4.create());
    mat4.multiply(transform, parentTransform, transform);
    for (let i = 0; i < this.objects.length; i++)
    {
      const object = this.objects[i];
      object.CollectOwnedLocatorSets(transform, out);
    }
  }

  /**
   * Carbon EveChildContainer::CollectOwnedGeometry (EveChildContainer.cpp:1247-1255): collects geometry owned by nested
   * children in object-local space; the local transform is computed, not written.
   *
   * @param {number} type The TriBatchType of geometry to collect.
   * @param {mat4} parentTransform The parent's transform, composed with this container's local transform.
   * @param {Array} out Receives the children's geometry records.
   * @param {Array} areaPool Receives the areas of the collected geometry.
   * @implemented
   * @carbon
   */
  CollectOwnedGeometry(type, parentTransform, out, areaPool)
  {
    const transform = this.ComputeLocalTransform(mat4.create());
    mat4.multiply(transform, parentTransform, transform);
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      object.CollectOwnedGeometry(type, transform, out, areaPool);
    }
  }

  /**
   * Carbon EveChildContainer::SetInheritProperties (cpp:1017-1040): lazily
   * creates the property holder, then fans the color set out to children and
   * lights.
   *
   * @param {object} colorSet The color set passed to the property holder, the children and the lights.
   * @implemented
   * @carbon
   */
  SetInheritProperties(colorSet)
  {
    if (!this.inheritProperties)
    {
      this.inheritProperties = new EveChildInheritProperties();
    }
    this.inheritProperties.SetProperties(colorSet);

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      if (BeClasses.QueryThisInterface(child, IEveInheritPropertiesOwner, child.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT)) child.SetInheritProperties(colorSet);
    }
    const lights = this.lights;
    for (let i = 0; i < lights.length; i++)
    {
      const light = lights[i];
      if (BeClasses.QueryThisInterface(light, IEveInheritPropertiesOwner, light.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT)) light.SetInheritProperties(colorSet);
    }
  }

  /**
   * Searches named local observers, then children implementing ITr2SoundEmitterOwner.
   * Carbon FindSoundEmitter (EveChildContainer.cpp:1039-1063).
   *
   * @implemented
   * @param {string} name Observer name.
   * @returns {ITr2AudEmitter|null} The first matching emitter, or null.
   * @carbon
   */
  FindSoundEmitter(name)
  {
    const target = String(name ?? "");
    const observers = this.observers;
    for (let i = 0; i < observers.length; i++)
    {
      const observer = observers[i];
      if (observer.name === target)
      {
        // Carbon's BlueCastPtr<ITr2AudEmitter>, a silent QueryThisInterface (cpp:1046); the audio layer registers
        // the interface, so it is resolved by name.
        const listener = observer.GetObserver();
        const contract = getRegisteredConstructor("ITr2AudEmitter");
        return listener && contract ? BeClasses.QueryThisInterface(listener, contract, listener.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
      }
    }

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const owner = BeClasses.DynamicCast(child, ITr2SoundEmitterOwner);
      if (owner)
      {
        const emitter = owner.FindSoundEmitter(target);
        if (emitter) return emitter;
      }
    }
    return null;
  }

  /** @carbon */
  static DisplayQualityModifier = {
    ONLY_REFLECTIONS: 6,
    SHADER_ALL: 5,
    SHADER_HIGHMID: 3,
    SHADER_LOWMID: 1,
    SHADER_HIGH: 4,
    SHADER_MED: 2,
    SHADER_LOW: 0
  };

  /** EveSpaceObjectChild::Origin (EveSpaceObjectChild.h:66-70). */
  static Origin = Origin;


  /**
   * Carbon's default visibility answer for a renderable.
   *
   * @carbon
   * @implemented
   * @param {EveUpdateContext} _updateContext Frame update context.
   * @returns {boolean} True for the base implementation.
   * @delegates ITr2Renderable#IsVisible
   */
  IsVisible(_updateContext)
  {
    return ITr2Renderable.prototype.IsVisible.call(this, _updateContext);
  }

  /**
   * Names the roots a dynamic binding path may start from.
   *
   * Carbon's default contributes the owner itself, and so does this one: an
   * object with no other roots to offer is still a binding root.
   *
   * @adapted Writes the receiver into a JavaScript object map and returns that map.
   * @param {object} out Caller-owned map, mutated in place.
   * @returns {object} The same map.
   * @carbon
   * @delegates ITr2ControllerOwner#GetBindingRoots
   */
  GetBindingRoots(out)
  {
    return ITr2ControllerOwner.prototype.GetBindingRoots.call(this, out);
  }

  /**
   * Leaves adding a light to owners that override this native default.
   *
   * @implemented
   * @param {object} _light The Tr2Light.
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#AddLight
   */
  AddLight(_light)
  {
    return ITr2LightOwner.prototype.AddLight.call(this, _light);
  }

  /**
   * Leaves clearing lights to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#ClearLights
   */
  ClearLights()
  {
    return ITr2LightOwner.prototype.ClearLights.call(this);
  }

  /**
   * Collects child, light, observer and attachment debug options in native order.
   *
   * Carbon: EveChildContainer::GetDebugOptions (trinity/trinity/Eve/SpaceObject/Children/EveChildContainer.cpp:849-869).
   *
   * @adapted BeClasses.DynamicCast supplies dynamic_cast and options use a JavaScript Set.
   * @param {Set<string>} options Caller-owned options.
   * @returns {void}
   * @carbon
   */
  GetDebugOptions(options)
  {
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable) renderable.GetDebugOptions(options);
    }
    options.add("Lights");
    const observers = this.observers;
    for (let i = 0; i < observers.length; i++)
    {
      const observer = observers[i];
      observer.GetDebugOptions(options);
    }
    const attachments = this.attachments;
    for (let i = 0; i < attachments.length; i++)
    {
      const attachment = attachments[i];
      attachment.GetDebugOptions(options);
    }
  }

  /**
   * Draws enabled container diagnostics and forwards observer, child and attachment drawing.
   *
   * Carbon: EveChildContainer::RenderDebugInfo (trinity/trinity/Eve/SpaceObject/Children/EveChildContainer.cpp:871-913).
   *
   * @adapted BeClasses.DynamicCast supplies dynamic_cast; getBoneList returns the native output pointer/count as a pair.
   * @param {ITr2DebugRenderer2} renderer Debug renderer.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.display) return;
    const observers = this.observers;
    for (let i = 0; i < observers.length; i++)
    {
      const observer = observers[i];
      observer.RenderDebugInfo(renderer);
    }
    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const child = objects[i];
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable) renderable.RenderDebugInfo(renderer);
    }
    if (renderer.HasOption(this, "Lights"))
    {
      const lights = this.lights;
      for (let i = 0; i < lights.length; i++)
      {
        const light = lights[i];
        light.RenderDebugInfo(renderer, this.worldTransform);
      }
    }
    if (this.attachments.length)
    {
      const boneList = getBoneList(this.animationOwner ? this.animationOwner.GetAnimationController() : null);
      const bones = boneList.bones, boneCount = boneList.boneCount;
      const attachments = this.attachments;
      for (let i = 0; i < attachments.length; i++)
      {
        const attachment = attachments[i];
        attachment.RenderDebugInfo(renderer, this.worldTransform, bones, boneCount);
      }
    }
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildContainer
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
   * the SRT values when useSRT is set. EveChildContainer inherits it unchanged.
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
   * sets up. EveChildContainer inherits it unchanged.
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
   * sets up. EveChildContainer inherits it unchanged.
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
   * parent's for this frame. EveChildContainer inherits it unchanged.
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

// Registered as Carbon registers it (trinity/trinity/Eve/SpaceObject/Children/EveChildContainer_Blue.cpp:24).
blue.enums.Create("trinity.EveChildContainer.DisplayQualityModifier", EveChildContainer.DisplayQualityModifier, {
  exposedName: "SetShader", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "None_", value: EveChildContainer.DisplayQualityModifier.SHADER_ALL, description: "Visible to users with all shader settings" },
    { name: "Medium_and_High", value: EveChildContainer.DisplayQualityModifier.SHADER_HIGHMID, description: "Visible for users with shader settings on Medium or High" },
    { name: "Low_and_Medium", value: EveChildContainer.DisplayQualityModifier.SHADER_LOWMID, description: "Visible for users with shader settings on Low or Medium" },
    { name: "High", value: EveChildContainer.DisplayQualityModifier.SHADER_HIGH, description: "Only visible for users with shader settings on High" },
    { name: "Medium", value: EveChildContainer.DisplayQualityModifier.SHADER_MED, description: "Only visible for users with shader settings on Medium" },
    { name: "Low", value: EveChildContainer.DisplayQualityModifier.SHADER_LOW, description: "Only visible for users with shader settings on Low" },
    { name: "Only Reflections", value: EveChildContainer.DisplayQualityModifier.ONLY_REFLECTIONS, description: "Only visible in the reflections" }
  ]
});


// EveChildContainer_Blue.cpp: native exposure; unported contracts: ITr2LightOwner, IShaderConfigurer, IEveSpaceObjectAttachmentOwner.
