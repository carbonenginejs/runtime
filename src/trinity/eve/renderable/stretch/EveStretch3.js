import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/Renderable/Stretch/EveStretch3.h
// Source: trinity/trinity/Eve/Renderable/Stretch/EveStretch3.cpp
// Source: trinity/trinity/Eve/Renderable/Stretch/EveStretch3_Blue.cpp
import { IsMatch, blue, BlueClasses, BlueList, BlueWeakRef } from "#blue";

import { mat4 } from "#math/mat4";
import { IEveSpaceObject2 } from "../../IEveSpaceObject2.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { sph3 } from "#math/sph3";
import { quat } from "#math/quat";
import { Tr2Lod } from "../../EveLODHelper.js";
import { meta, type } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { BLUELISTEVENT } from "#consts/blue";
import { IEveFiringEffectElement } from "../../IEveFiringEffectElement.js";
import { TriFloat } from "../../../core/variable/TriFloat.js";
import { EveChildUpdateParams } from "../../EveChildUpdateParams.js";
import { StretchState } from "../../../generated/eve/renderable/stretch/enums.js";
import { ITr2ControllerOwner } from "../../../controllers/ITr2ControllerOwner.js";
import { ITr2Controller } from "../../../controllers/ITr2Controller/ITr2Controller.js";
import { UnlinkReason } from "../../../controllers/enums.js";
import { Tr2DynamicBinding } from "../../../core/binding/Tr2DynamicBinding.js";
import { ITr2CurveSetOwner } from "../../../curves/ITr2CurveSetOwner.js";
import { ITr2DynamicBindingOwner } from "../../ITr2DynamicBindingOwner.js";
import { ITr2SoundEmitterOwner } from "../../ITr2SoundEmitterOwner.js";
import { EveEntity } from "../../EveEntity.js";
import { EveChildModifierStretch } from "../../child/modifiers/EveChildModifierStretch.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { CjsStretchRuntime } from "./CjsStretchRuntime.js";
import { TriCurveSet } from "../../../curves/TriCurveSet.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";


/**
 * The current stretch effect: places space-object children at the source, across
 * the span, at the destination and at a travelling point between them, driven by
 * its own controllers, dynamic bindings and curve sets.
 */
@be.define({
  notOwned: [
    "sourceSpaceObject",
    "destSpaceObject"
  ],
  name: "EveStretch3",
  boundaries: [
    "controllers"
  ],
  // EveStretch3.h:33-44: the C++ base list, in Carbon's order.
  inherit: [ IEveFiringEffectElement, ITr2DebugRenderable, ITr2DynamicBindingOwner, IEveSpaceObject2, ITr2ControllerOwner, INotify, IListNotify, IInitialize, ITr2CurveSetOwner, ITr2SoundEmitterOwner, EveEntity ],
  // EveStretch3_Blue.cpp:11-189, in Carbon's order.
  interfaces: [ INotify, IListNotify, IInitialize, IEveSpaceObject2, IEveFiringEffectElement, ITr2ControllerOwner, ITr2CurveSetOwner, ITr2DynamicBindingOwner, ITr2SoundEmitterOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "update", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "source", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "dest", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "sourcePosition", be.READ ],
    [ be.ATTR, "destinationPosition", be.READ ],
    [ be.ATTR, "length", be.READ | be.PERSIST ],
    [ be.PROP, "sourceSpaceObject" ],
    [ be.PROP, "destSpaceObject" ],
    [ be.ATTR, "sourceObject", be.PERSISTONLY, "_sourceObject" ],
    [ be.PROP, "sourceObject" ],
    [ be.ATTR, "destObject", be.PERSISTONLY, "_destObject" ],
    [ be.PROP, "destObject" ],
    [ be.ATTR, "stretchObject", be.PERSISTONLY, "_stretchObject" ],
    [ be.PROP, "stretchObject" ],
    [ be.ATTR, "moveObject", be.PERSISTONLY, "_moveObject" ],
    [ be.PROP, "moveObject" ],
    [ be.ATTR, "moveProgression", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "startTime", be.READ ],
    [ be.ATTR, "controllers", be.READ | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "dynamicBindings", be.READ | be.PERSIST ],
    [ be.ATTR, "audio", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stretchAudio", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "StartFiring", be.WRAP ],
    [ be.METHOD, "StopFiring", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ]
  ]
})
export class EveStretch3 extends IEveFiringEffectElement
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /**
   * m_registry (EveComponentRegistry*) - runtime-only.
   *
   * @carbon
   */
  registry = null;

  /**
   * m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only.
   *
   * @carbon
   */
  _componentIndexLookup = new Map();

  /**
   * m_indexInRegistry (size_t) - runtime-only.
   *
   * @carbon
   */
  indexInRegistry = -1;

  /** m_sourcePosition (Vector3) [READ] */
  @type.vec3
  sourcePosition = vec3.create();
  /** m_destinationPosition (Vector3) [READ] */
  @type.vec3
  destinationPosition = vec3.create();


  /** m_source (ITriVectorFunctionPtr) [READWRITE, PERSIST, NOTIFY] */
  @type.object.ref("ITriVectorFunction")
  source = null;


  /** m_dest (ITriVectorFunctionPtr) [READWRITE, PERSIST, NOTIFY] */
  @type.object.ref("ITriVectorFunction")
  dest = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_moveProgression (TriFloatPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriFloat")
  moveProgression = new TriFloat();

  /** m_stretchAudio (IStretchAudioPtr) [READWRITE, PERSIST] */
  @type.object.ref("IStretchAudio")
  stretchAudio = null;

  /** m_controllers (PITr2ControllerVector) [READ, PERSIST] */
  @type.list("ITr2Controller")
  controllers = new BlueList();

  /**
   * Unlinks controllers for deletion. The lists, and the weak references to the space objects, end afterwards in
   * member release.
   * Carbon: ~EveStretch3 (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.cpp:42-48).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.Unlink(UnlinkReason.DELETING);
    }
  }

  /**
   * Lets go of this stretch as its dynamic bindings' owner: the binding's owner pointer is ours.
   *
   * @param {object} [options] What Destruct was given.
   */
  OnDestruct(options)
  {
    for (let i = 0; i < this.dynamicBindings.length; i++)
    {
      const binding = this.dynamicBindings[i];
      binding.SetOwner(null);
    }
  }

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_length (TriFloatPtr) [READ, PERSIST] */
  @type.object.ref("TriFloat")
  length = new TriFloat();

  /** m_dynamicBindings (PTr2DynamicBindingVector) [READ, PERSIST] */
  @type.list("Tr2DynamicBinding")
  dynamicBindings = new BlueList();


  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */
  @type.boolean
  display = true;

  /** m_update (bool) [READWRITE, PERSIST] */
  @type.boolean
  update = true;
  /** Hidden persisted destObject storage, distinct from the live setter.
   * Carbon: EveStretch3::m_destObject (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.h:173); MAP_ATTRIBUTE (trinity/trinity/Eve/Renderable/Stretch/EveStretch3_Blue.cpp:98).
   */

  /** Carbon: m_destObject (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.h:173).
   */
  @type.object.ref("EveSpaceObjectChild")
  _destObject = null;

  /**
   * Carbon EveStretch3 constructor (cpp:38-39).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.controllers.SetNotify(this);
    this.dynamicBindings.SetNotify(this);
  }

  /**
   * Live destObject property.
   *
   * @implemented
   * @returns {EveSpaceObjectChild|null} The destination child.
   */
  @type.rootRef("EveSpaceObjectChild")
  get destObject()
  {
    return this.GetDestObject();
  }

  /**
   * Replaces destObject through native component registration.
   *
   * @implemented
   * @param {EveSpaceObjectChild|null} value The replacement destination child.
   */
  set destObject(value)
  {
    this.SetDestObject(value);
  }
  /** Hidden persisted sourceObject storage, distinct from the live setter.
   * Carbon: EveStretch3::m_sourceObject (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.h:172); MAP_ATTRIBUTE (trinity/trinity/Eve/Renderable/Stretch/EveStretch3_Blue.cpp:86).
   */

  /** Carbon: m_sourceObject (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.h:172).
   */
  @type.object.ref("EveSpaceObjectChild")
  _sourceObject = null;

  /**
   * Live sourceObject property.
   *
   * @implemented
   * @returns {EveSpaceObjectChild|null} The source child.
   */
  @type.rootRef("EveSpaceObjectChild")
  get sourceObject()
  {
    return this.GetSourceObject();
  }

  /**
   * Replaces sourceObject through native component registration.
   *
   * @implemented
   * @param {EveSpaceObjectChild|null} value The replacement source child.
   */
  set sourceObject(value)
  {
    this.SetSourceObject(value);
  }
  /** Hidden persisted stretchObject storage, distinct from the live setter.
   * Carbon: EveStretch3::m_stretchObject (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.h:174); MAP_ATTRIBUTE (trinity/trinity/Eve/Renderable/Stretch/EveStretch3_Blue.cpp:110).
   */

  /** Carbon: m_stretchObject (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.h:174).
   */
  @type.object.ref("EveSpaceObjectChild")
  _stretchObject = null;

  /**
   * Live stretchObject property.
   *
   * @implemented
   * @returns {EveSpaceObjectChild|null} The stretch child.
   */
  @type.rootRef("EveSpaceObjectChild")
  get stretchObject()
  {
    return this.GetStretchObject();
  }

  /**
   * Replaces stretchObject through native component registration.
   *
   * @implemented
   * @param {EveSpaceObjectChild|null} value The replacement stretch child.
   */
  set stretchObject(value)
  {
    this.SetStretchObject(value);
  }
  /** m_startTime (Be::Time, Blue 100ns ticks): the update time latched on the first asynchronous update (cpp:469-472). */
  @type.int64
  startTime = 0;

  /** m_audio (ITr2AudioPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2Audio")
  @meta.ui({
    hidden: true,
    deprecated: true
  })
  audio = null;
  /** Hidden persisted moveObject storage, distinct from the live setter.
   * Carbon: EveStretch3::m_moveObject (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.h:175); MAP_ATTRIBUTE (trinity/trinity/Eve/Renderable/Stretch/EveStretch3_Blue.cpp:122).
   */

  /** Carbon: m_moveObject (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.h:175).
   */
  @type.object.ref("EveSpaceObjectChild")
  _moveObject = null;

  /**
   * Live moveObject property.
   *
   * @implemented
   * @returns {EveSpaceObjectChild|null} The travelling child.
   */
  @type.rootRef("EveSpaceObjectChild")
  get moveObject()
  {
    return this.GetMoveObject();
  }

  /**
   * Replaces moveObject through native component registration.
   *
   * @implemented
   * @param {EveSpaceObjectChild|null} value The replacement travelling child.
   */
  set moveObject(value)
  {
    this.SetMoveObject(value);
  }

  /**
   * Live sourceSpaceObject pointer property over the weak m_sourceSpaceObject.
   *
   * @implemented
   * @returns {IEveSpaceObject2|null} The source space object, or null.
   */
  @type.object.ref("IEveSpaceObject2")
  get sourceSpaceObject()
  {
    return this.GetSourceSpaceObject();
  }

  /**
   * Changes the binding-root parent and relinks dynamic bindings.
   *
   * @implemented
   * @param {IEveSpaceObject2|null} value The source space object.
   */
  set sourceSpaceObject(value)
  {
    this.SetSourceSpaceObject(value);
  }

  /**
   * Live destSpaceObject pointer property over the weak m_destSpaceObject.
   *
   * @implemented
   * @returns {IEveSpaceObject2|null} The destination space object, or null.
   */
  @type.object.ref("IEveSpaceObject2")
  get destSpaceObject()
  {
    return this.GetDestSpaceObject();
  }

  /**
   * Changes the binding-root parent and relinks dynamic bindings.
   *
   * @implemented
   * @param {IEveSpaceObject2|null} value The destination space object.
   */
  set destSpaceObject(value)
  {
    this.SetDestSpaceObject(value);
  }

  /**
   * m_sourceSpaceObject (BlueWeakRef<IEveSpaceObject2>, EveStretch3.h:169): the parent for the source-side children,
   * held weakly; null once that object goes.
   *
   * @carbon
   */
  @type.object.embed("BlueWeakRef")
  _sourceSpaceObject = new BlueWeakRef();

  /**
   * m_destSpaceObject (BlueWeakRef<IEveSpaceObject2>, EveStretch3.h:170): the parent for the destination child, held
   * weakly; null once that object goes.
   *
   * @carbon
   */
  @type.object.embed("BlueWeakRef")
  _destSpaceObject = new BlueWeakRef();

  /** @carbon */
  _sourceMatrix = mat4.create();
  /** @carbon */
  _stretchModifier = null;
  /** m_destObjectScale (float) @carbon */
  _destinationScale = 1;
  /** @carbon */
  _delay = 0;
  /** @carbon */
  _isMuzzleEffect = false;
  /** @carbon */
  _stretchState = EveStretch3.StretchState.STRETCH_STATE_UNDEFINED;

  /**
   * Scratch for Carbon's local `params` in UpdateSyncronous (cpp:426), reset each pass by _resetParams. Per instance,
   * not class scratch: a child's PlayFX behaviour runs its firing effects' passes inline (PlayFX.cpp:150-156), and
   * one of those can be another stretch, so one class-level record would be overwritten mid-update while this pass
   * still hands it out.
   */
  _syncParams = new EveChildUpdateParams();

  /**
   * Scratch for Carbon's local `params` in UpdateAsyncronous (cpp:478), reset each pass by _resetParams. Per instance
   * for the same reason, through PlayFX::UpdateAsyncronous (PlayFX.cpp:141-148).
   */
  _asyncParams = new EveChildUpdateParams();

  /**
   * Post-hydration hook; links any controller that is not already linked and
   * takes ownership of the dynamic bindings. JS stores lists without native parent locks.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    if (this.stretchObject) this._stretchModifier = new EveChildModifierStretch();
    if (this.dest && this._stretchModifier) this._stretchModifier.SetDest(this.dest);
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      if (!controller.IsLinked()) controller.Link(this);
    }
    this._InitializeBindings();
    return true;
  }

  /**
   * The space object standing in as parent for the source-side children, or
   * null.
   *
   * @implemented
   * @carbon
   * @returns {IEveSpaceObject2|null} The source space object.
   */
  GetSourceSpaceObject()
  {
    return this._sourceSpaceObject.Get();
  }

  /**
   * Sets the space object used as parent for the source-side children and
   * relinks the dynamic bindings, since it is one of their roots.
   *
   * @implemented
   * @carbon
   * @param {IEveSpaceObject2|null} value The source space object.
   */
  SetSourceSpaceObject(value)
  {
    this._sourceSpaceObject.Assign(value);
    this._InitializeBindings();
  }

  /**
   * The space object standing in as parent for the destination child, or null.
   *
   * @implemented
   * @carbon
   * @returns {IEveSpaceObject2|null} The destination space object.
   */
  GetDestSpaceObject()
  {
    return this._destSpaceObject.Get();
  }

  /**
   * Sets the space object used as parent for the destination child and relinks
   * the dynamic bindings, since it is one of their roots.
   *
   * @implemented
   * @carbon
   * @param {IEveSpaceObject2|null} value The destination space object.
   */
  SetDestSpaceObject(value)
  {
    this._destSpaceObject.Assign(value);
    this._InitializeBindings();
  }

  /**
   * Relinks bindings at time zero and, unless only bindings were requested, controllers.
   * JS uses the object directly where Carbon supplies its raw root.
   *
   * @implemented
   * @param {boolean} [onlyUpdateBindings] - leave the controllers linked as they are
   * @carbon
   */
  Rebind(onlyUpdateBindings = false)
  {
    for (let i = 0; i < this.dynamicBindings.length; i++)
    {
      const binding = this.dynamicBindings[i];
      binding.Link();
      binding.Update(0);
    }
    if (!onlyUpdateBindings)
    {
      for (let j = 0; j < this.controllers.length; j++)
      {
        const controller = this.controllers[j];
        controller.Link(this);
      }
    }
  }

  /**
   * Builds the prototype-free name map that bindings and controllers resolve
   * against: every curve set under its own name, plus Owner, the source and
   * destination space objects, and the root object of each child.
   * JS objects serve as raw roots; the native unordered map becomes a plain name map.
   *
   * @adapted no IRoot pointers: each object stands for its own root, and a prototype-free object replaces the
   *   unordered_map.
   * @carbon
   * @returns {Object<string, *>} The name map, without a prototype.
   */
  GetParameterMap()
  {
    const out = Object.create(null);
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      out[curveSet.GetName()] = curveSet;
    }
    out.Owner = this;
    if (!this._sourceSpaceObject.IsNull()) out.SourceSpaceObject = this._sourceSpaceObject.Get();
    if (!this._destSpaceObject.IsNull()) out.DestSpaceObject = this._destSpaceObject.Get();
    if (this.sourceObject) out.SourceObject = this.sourceObject;
    if (this.destObject) out.DestObject = this.destObject;
    if (this.moveObject) out.MoveObject = this.moveObject;
    if (this.stretchObject) out.StretchObject = this.stretchObject;
    return out;
  }

  /**
   * Fills out with the fixed binding roots - Owner, Source, Dest, Stretch, Move and the two space objects - under their binding-path names.
   *
   * @implemented
   * @param {Object} out - caller-owned map, mutated in place
   * @returns {Object} out
   * @carbon
   */
  GetBindingRoots(out)
  {
    out.Owner = this;
    out.Source = this.sourceObject;
    out.Dest = this.destObject;
    out.Stretch = this.stretchObject;
    out.Move = this.moveObject;
    out.SourceSpaceObject = this._sourceSpaceObject.Get();
    out.DestSpaceObject = this._destSpaceObject.Get();
    return out;
  }

  /**
   * Applies Carbon's IList ownership callbacks for the controllers and
   * dynamic-binding lists - linking on insert, unlinking on remove, unlinking
   * every controller on unload - and ignores events flagged as loading.
   *
   * @implemented
   * @carbon
   * @param {number} event The list event, a BLUELISTEVENT value with its flags.
   * @param {number} _key The index of the changed entry; unused.
   * @param {number} _key2 The second index of a swap or move; unused.
   * @param {*} value The inserted or removed entry.
   * @param {BlueList} list The list that changed: the controllers or the dynamic bindings.
   */
  OnListModified(event, _key, _key2, value, list)
  {
    if ((event & BLUELISTEVENT.BELIST_LOADING) !== 0) return;
    const maskedEvent = event & BLUELISTEVENT.BELIST_EVENTMASK;
    if (list === this.controllers)
    {
      const controller = value ? blue.classes.QueryThisInterface(value, ITr2Controller, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
      if (maskedEvent === BLUELISTEVENT.BELIST_INSERTED && controller) controller.Link(this);
      else if (maskedEvent === BLUELISTEVENT.BELIST_REMOVED && controller) controller.Unlink();
      else if (maskedEvent === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        for (let i = 0; i < this.controllers.length; i++)
        {
          const controller = this.controllers[i];
          controller.Unlink();
        }
      }
    }
    else if (list === this.dynamicBindings)
    {
      const binding = value ? blue.classes.QueryThisInterface(value, Tr2DynamicBinding, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
      if (!binding) return;
      if (maskedEvent === BLUELISTEVENT.BELIST_INSERTED)
      {
        binding.SetOwner(this);
        binding.Link();
      }
      else if (maskedEvent === BLUELISTEVENT.BELIST_REMOVED)
      {
        binding.SetOwner(null);
      }
    }
  }

  /**
   * Refreshes modifier or registration; JS notifications name the exposed native member.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; "dest" and "display" are handled.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "dest"))
    {
      if (!this.dest) this._stretchModifier = null;
      else
      {
        if (!this._stretchModifier) this._stretchModifier = new EveChildModifierStretch();
        this._stretchModifier.SetDest(this.dest);
      }
    }
    if (IsMatch(propertyName, "display")) this.ReRegister();
    return true;
  }

  /**
   * Returns the source child.
   *
   * @implemented
   * @carbon
   * @returns {EveSpaceObjectChild|null} The source child.
   */
  GetSourceObject()
  {
    return this._sourceObject;
  }

  /**
   * Replaces the source child and transfers its mapped entity registration.
   *
   * @implemented
   * @carbon
   * @param {EveSpaceObjectChild|null} value The replacement source child.
   */
  SetSourceObject(value)
  {
    const registry = this.GetComponentRegistry();
    const previous = this._sourceObject;
    const previousEntity = previous ? blue.classes.QueryThisInterface(previous, EveEntity, previous.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (previousEntity) previousEntity.UnRegister(registry);
    this._sourceObject = value;
    const entity = value ? blue.classes.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (entity) entity.Register(registry);
  }

  /**
   * Returns the dest child.
   *
   * @implemented
   * @carbon
   * @returns {EveSpaceObjectChild|null} The destination child.
   */
  GetDestObject()
  {
    return this._destObject;
  }

  /**
   * Replaces the dest child and transfers its mapped entity registration.
   *
   * @implemented
   * @carbon
   * @param {EveSpaceObjectChild|null} value The replacement destination child.
   */
  SetDestObject(value)
  {
    const registry = this.GetComponentRegistry();
    const previous = this._destObject;
    const previousEntity = previous ? blue.classes.QueryThisInterface(previous, EveEntity, previous.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (previousEntity) previousEntity.UnRegister(registry);
    this._destObject = value;
    const entity = value ? blue.classes.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (entity) entity.Register(registry);
  }

  /**
   * Returns the stretch child.
   *
   * @implemented
   * @carbon
   * @returns {EveSpaceObjectChild|null} The stretch child.
   */
  GetStretchObject()
  {
    return this._stretchObject;
  }

  /**
   * Replaces the stretch child and transfers its mapped entity registration.
   *
   * @implemented
   * @carbon
   * @param {EveSpaceObjectChild|null} value The replacement stretch child; a new one also gets a new stretch modifier.
   */
  SetStretchObject(value)
  {
    const registry = this.GetComponentRegistry();
    const previous = this._stretchObject;
    const previousEntity = previous ? blue.classes.QueryThisInterface(previous, EveEntity, previous.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (previousEntity) previousEntity.UnRegister(registry);
    this._stretchObject = value;
    if (value)
    {
      this._stretchModifier = new EveChildModifierStretch();
      if (this.dest) this._stretchModifier.SetDest(this.dest);
    }
    else this._stretchModifier = null;
    const entity = value ? blue.classes.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (entity) entity.Register(registry);
  }

  /**
   * Returns the move child.
   *
   * @implemented
   * @carbon
   * @returns {EveSpaceObjectChild|null} The travelling child.
   */
  GetMoveObject()
  {
    return this._moveObject;
  }

  /**
   * Replaces the move child and transfers its mapped entity registration.
   *
   * @implemented
   * @carbon
   * @param {EveSpaceObjectChild|null} value The replacement travelling child.
   */
  SetMoveObject(value)
  {
    const registry = this.GetComponentRegistry();
    const previous = this._moveObject;
    const previousEntity = previous ? blue.classes.QueryThisInterface(previous, EveEntity, previous.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (previousEntity) previousEntity.UnRegister(registry);
    this._moveObject = value;
    const entity = value ? blue.classes.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (entity) entity.Register(registry);
  }

  /**
   * Applies a pending firing transition (starting sets the FiringDelay and
   * IsFiring controller variables, stopping clears IsFiring), advances the
   * bindings and controllers, samples the endpoint curves, records the span in
   * length, and drives each child's synchronous phase with a fresh parameter
   * block: the source and stretch children under the source space object, the
   * move child at the interpolated offset, and the destination child under the
   * destination space object at its translation. Skipped while update is false.
   * Carbon: EveStretch3::UpdateSyncronous (EveStretch3.cpp:379-459), under the
   * JS spelling.
   *
   * @implemented
   * @param {EveUpdateContext} context The frame context.
   * @returns {boolean} true
   */
  UpdateSynchronous(context)
  {
    if (!this.update) return true;
    if (this._stretchState === EveStretch3.StretchState.STRETCH_STATE_STARTING)
    {
      this.StartControllers();
      this.SetControllerVariable("FiringDelay", this._delay);
      this.SetControllerVariable("IsFiring", 1);
      this._stretchState = EveStretch3.StretchState.STRETCH_STATE_STARTED;
    }
    else if (this._stretchState === EveStretch3.StretchState.STRETCH_STATE_STOPPING)
    {
      this.SetControllerVariable("IsFiring", 0);
      this._stretchState = EveStretch3.StretchState.STRETCH_STATE_UNDEFINED;
    }

    const time = context.GetTime();
    for (let i = 0; i < this.dynamicBindings.length; i++)
    {
      const binding = this.dynamicBindings[i];
      binding.Update(time);
    }
    for (let j = 0; j < this.controllers.length; j++)
    {
      const controller = this.controllers[j];
      controller.Update(0.5);
    }
    if (this.source) this.source.Update__Ticks(time, this.sourcePosition);
    if (this.dest) this.dest.Update__Ticks(time, this.destinationPosition);
    this.length.value = vec3.distance(this.sourcePosition, this.destinationPosition);

    const params = this._resetParams(this._syncParams);
    params.spaceObjectParent = this._sourceSpaceObject.Get() ?? this;
    if (this.sourceObject) this.sourceObject.UpdateSyncronous(context, params);
    if (this.stretchObject) this.stretchObject.UpdateSyncronous(context, params);
    if (this.moveObject)
    {
      vec3.subtract(EveStretch3._movePosition, this.sourcePosition, this.destinationPosition);
      vec3.scale(EveStretch3._movePosition, EveStretch3._movePosition, this.moveProgression.value);
      CjsStretchRuntime.translationMatrix(EveStretch3._movePosition, params.localToWorldTransform);
      this.moveObject.UpdateSyncronous(context, params);
    }
    if (this.destObject)
    {
      params.spaceObjectParent = this._destSpaceObject.Get() ?? this;
      CjsStretchRuntime.translationMatrix(this.destinationPosition, params.localToWorldTransform);
      this.destObject.UpdateSyncronous(context, params);
    }
    return true;
  }

  /**
   * Carbon's IEveSpaceObject2 spelling of UpdateSynchronous; forwards unchanged.
   *
   * @adapted Carbon's body lives in UpdateSynchronous, the JS spelling; this keeps Carbon's name and forwards.
   * @carbon
   * @param {EveUpdateContext} context Passed on to UpdateSynchronous.
   * @returns {boolean} UpdateSynchronous's result.
   */
  UpdateSyncronous(context)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveStretch3::UpdateSyncronous");
    try
    {
      return this.UpdateSynchronous(context);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Advances the curve sets on time measured from the first asynchronous update,
   * then places each child: the source at the span basis, or verbatim at the
   * muzzle transform when SetFiringTransform supplied one; the stretch child
   * spanning the endpoints and re-centred on their midpoint; the move child at
   * the interpolated position carrying the span orientation; and the destination
   * at its scaled basis. Finally feeds both audio objects the current endpoints.
   * Skipped entirely while update is false.
   * Carbon: EveStretch3::UpdateAsyncronous (EveStretch3.cpp:461-538), under the
   * JS spelling.
   *
   * @implemented
   * @param {EveUpdateContext} context The frame context.
   * @returns {boolean} true
   */
  UpdateAsynchronous(context)
  {
    if (!this.update) return true;
    const time = context.GetTime();
    if (this.startTime === 0) this.startTime = time;
    const relative = time - this.startTime;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      curveSet.Update__RealTimeSimTime(relative, relative);
    }

    const params = this._resetParams(this._asyncParams);
    vec3.subtract(EveStretch3._moveDirection, this.sourcePosition, this.destinationPosition);
    quat.arcFromForwardCarbon(EveStretch3._moveRotation, EveStretch3._moveDirection);
    if (this.sourceObject)
    {
      if (this._isMuzzleEffect) mat4.copy(params.localToWorldTransform, this._sourceMatrix);
      else mat4.fromRotationTranslation(params.localToWorldTransform, EveStretch3._moveRotation, this.sourcePosition);
      this.sourceObject.UpdateAsyncronous(context, params);
    }
    if (this.stretchObject)
    {
      CjsStretchRuntime.translationMatrix(this.sourcePosition, EveStretch3._sourceTransform);
      if (this._stretchModifier)
      {
        this._stretchModifier.SetDestPosition(this.destinationPosition);
        this._stretchModifier.ApplyTransform(EveStretch3._sourceTransform, 0, null, params.localToWorldTransform);
      }
      else mat4.copy(params.localToWorldTransform, EveStretch3._sourceTransform);
      this.stretchObject.UpdateAsyncronous(context, params);
    }
    if (this.moveObject)
    {
      vec3.lerp(EveStretch3._movePosition, this.sourcePosition, this.destinationPosition, this.moveProgression.value);
      mat4.fromRotationTranslation(params.localToWorldTransform, EveStretch3._moveRotation, EveStretch3._movePosition);
      this.moveObject.UpdateAsyncronous(context, params);
    }
    if (this.destObject)
    {
      mat4.fromRotationTranslation(params.localToWorldTransform, EveStretch3._moveRotation, this.destinationPosition);
      // Carbon row order scale * Y180 * rotation * translation reverses here.
      vec3.set(EveStretch3._destinationScale, -this._destinationScale, this._destinationScale, -this._destinationScale);
      mat4.scale(params.localToWorldTransform, params.localToWorldTransform, EveStretch3._destinationScale);
      this.destObject.UpdateAsyncronous(context, params);
    }
    const audioType = getRegisteredConstructor("Tr2AudioStretchBase");
    const audio = audioType ? BeClasses.DynamicCast(this.audio, audioType) : null;
    if (audio) audio.Update(this.sourcePosition, this.destinationPosition);
    if (this.stretchAudio)
    {
      this.stretchAudio.Update(this.sourcePosition, this.destinationPosition);
    }
    return true;
  }

  /**
   * Carbon's IEveSpaceObject2 spelling of UpdateAsynchronous; forwards
   * unchanged.
   *
   * @adapted Carbon's body lives in UpdateAsynchronous, the JS spelling; this keeps Carbon's name and forwards.
   * @carbon
   * @param {EveUpdateContext} context Passed on to UpdateAsynchronous.
   * @returns {boolean} UpdateAsynchronous's result.
   */
  UpdateAsyncronous(context)
  {
    return this.UpdateAsynchronous(context);
  }

  /**
   * IEveFiringEffectElement synchronous hook; runs the normal synchronous
   * update.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context Passed on to UpdateSynchronous.
   * @returns {boolean} UpdateSynchronous's result.
   */
  UpdateEffectSync(context)
  {
    return this.UpdateSynchronous(context);
  }

  /**
   * IEveFiringEffectElement asynchronous hook; runs the normal asynchronous
   * update.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context Passed on to UpdateAsynchronous.
   * @returns {boolean} UpdateAsynchronous's result.
   */
  UpdateEffectAsync(context)
  {
    return this.UpdateAsynchronous(context);
  }

  /**
   * IEveFiringEffectElement move hook; EveStretch3 drives its travelling child
   * from the moveProgression value instead of a start event.
   *
   * @implemented
   * @carbon
   */
  StartMoving()
  {
  }

  /**
   * Carbon UpdateVisibility (EveStretch3.cpp:554-594), every child at
   * TR2_LOD_HIGH: the endpoint children at plain translations, the stretch
   * child at the parent transform, the move child turned from -Z onto
   * normalize(source - destination) (TriQuaternionArcFromForward) at scale 1,
   * placed at the interpolated position.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} context Passed on to the children.
   * @param {mat4} [parentTransform] The transform the stretch child is placed at.
   */
  UpdateVisibility(context, parentTransform = EveStretch3._identity)
  {
    if (!this.display) return;
    const high = Tr2Lod.TR2_LOD_HIGH;
    if (this.sourceObject) this.sourceObject.UpdateVisibility(context, CjsStretchRuntime.translationMatrix(this.sourcePosition, EveStretch3._sourceVisibility), high);
    if (this.destObject) this.destObject.UpdateVisibility(context, CjsStretchRuntime.translationMatrix(this.destinationPosition, EveStretch3._destinationVisibility), high);
    if (this.stretchObject) this.stretchObject.UpdateVisibility(context, parentTransform, high);
    vec3.lerp(EveStretch3._movePosition, this.sourcePosition, this.destinationPosition, this.moveProgression.value);
    vec3.subtract(EveStretch3._moveDirection, this.sourcePosition, this.destinationPosition);
    quat.arcFromForwardCarbon(EveStretch3._moveRotation, EveStretch3._moveDirection);
    mat4.fromRotationTranslation(EveStretch3._moveVisibility, EveStretch3._moveRotation, EveStretch3._movePosition);
    if (this.moveObject) this.moveObject.UpdateVisibility(context, EveStretch3._moveVisibility, high);
  }

  static _moveDirection = vec3.create();
  static _moveRotation = quat.create();

  /**
   * Registers every displayed stretch component with Carbon's quad renderer.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer handed to every component.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (!this.display) return;
    this._RunOnComponents((component) => component.RegisterWithQuadRenderer(quadRenderer));
  }

  /**
   * Submits displayed components in source, destination, stretch, then move order.
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} frustum The frustum handed to every component.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer handed to every component.
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display) return;
    this._RunOnComponents((component) => component.AddQuadsToQuadRenderer(frustum, quadRenderer));
  }

  /**
   * Carbon's GetRenderables( renderables ): forwards with no impostor manager.
   *
   * @implemented
   * @carbon
   * @param {Array} out Receives the children's renderables.
   * @returns {Array} `out`.
   */
  GetRenderables(out)
  {
    return this.GetRenderables__Impostors(out, null);
  }

  /**
   * Carbon GetRenderables (cpp:601-609): every child's renderables while
   * displayed. EveStretch3 has no batches of its own; its children draw.
   *
   * @implemented
   * @param {Array} out Receives the children's renderables.
   * @param {*} _impostors The impostor manager; unused.
   * @returns {Array} out
   * @carbon
   */
  GetRenderables__Impostors(out, _impostors)
  {
    if (this.display) this._RunOnComponents((component) => component.GetRenderables(out));
    return out;
  }

  /**
   * Shows or hides the stretch, gating visibility, renderable collection,
   * curve-set control and component registration.
   *
   * @implemented
   * @carbon
   * @param {boolean} display True to show the stretch.
   */
  SetDisplay(display)
  {
    this.display = !!display;
    this.ReRegister();
  }

  /**
   * Merges the bounding spheres of every child, including the travelling one.
   *
   * @implemented
   * @param {Array} out - caller-owned packed (x, y, z, radius), overwritten
   * @param {number} [query=0] The BoundingSphereQuery handed to the children.
   * @returns {boolean} whether any child contributed a sphere
   * @carbon
   */
  GetBoundingSphere(out, query = 0)
  {
    let valid = false;
    const items = [this._destObject, this._sourceObject, this._stretchObject, this._moveObject];
    for (let i = 0; i < items.length; i++)
    {
      const component = items[i];
      if (component && component.GetBoundingSphere(EveStretch3._sphere, query))
      {
        // BoundingSphereSetOrUpdate: the first sphere is copied, later ones grow it.
        if (valid) sph3.union(out, out, EveStretch3._sphere);
        else vec4.copy(out, EveStretch3._sphere);
        valid = true;
      }
    }
    return valid;
  }

  /**
   * Longest curve-set duration in seconds, each divided by that set's own time
   * scale.
   *
   * @implemented
   * @carbon
   * @returns {number} The longest scaled duration in seconds, or 0.
   */
  GetCurveDuration()
  {
    let duration = 0;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      duration = Math.max(duration, curveSet.GetMaxCurveDuration() / curveSet.GetTimeScale());
    }
    return duration;
  }

  /**
   * Requests a firing start; the controller variables are only applied on the next synchronous update, while the stretch audio starts immediately.
   *
   * @implemented
   * @param {number} [delay] - seconds handed to the controllers as the FiringDelay variable
   */
  StartFiring(delay = 0)
  {
    this._delay = Number(delay);
    this._stretchState = EveStretch3.StretchState.STRETCH_STATE_STARTING;
    if (this.stretchAudio)
    {
      this.stretchAudio.Start();
    }
  }

  /**
   * Requests a firing stop; IsFiring is cleared on the next synchronous update,
   * while the stretch audio stops immediately.
   *
   * @implemented
   */
  StopFiring()
  {
    this._stretchState = EveStretch3.StretchState.STRETCH_STATE_STOPPING;
    if (this.stretchAudio)
    {
      this.stretchAudio.Stop();
    }
  }

  /**
   * Pins both endpoints explicitly and drops the source and dest position curves
   * so they cannot overwrite them. A 16-element source marks this a muzzle
   * effect, whose transform is used verbatim for the source child instead of the
   * derived span basis.
   *
   * @implemented
   * @carbon
   * @param {mat4|vec3} source A 16-element source transform, or a source position.
   * @param {vec3} destination The destination position.
   */
  SetFiringTransform(source, destination)
  {
    this.source = null;
    this.dest = null;
    if (source.length === 16)
    {
      this._isMuzzleEffect = true;
      mat4.copy(this._sourceMatrix, source);
      mat4.getTranslation(this.sourcePosition, source);
    }
    else
    {
      this._isMuzzleEffect = false;
      vec3.copy(this.sourcePosition, source);
      CjsStretchRuntime.translationMatrix(source, this._sourceMatrix);
    }
    vec3.copy(this.destinationPosition, destination);
  }

  /**
   * Native stretch effects leave the requested model centre untouched.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position The position; left untouched.
   * @param {number} _time The time; unused.
   */
  UpdateModelCenterWorldPosition(_position, _time)
  {
  }

  /**
   * Native stretch effects leave the requested model centre untouched.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position The output position; left untouched.
   */
  GetModelCenterWorldPosition(_position)
  {
  }

  /**
   * Native stretch effects do not supply a local bounding box.
   *
   * @implemented
   * @carbon
   * @param {vec3} _min The output minimum corner; left untouched.
   * @param {vec3} _max The output maximum corner; left untouched.
   * @returns {boolean} Always false.
   */
  GetLocalBoundingBox(_min, _max)
  {
    return false;
  }

  /**
   * Native stretch effects leave the requested transform untouched.
   *
   * @implemented
   * @carbon
   * @param {mat4} _transform The output matrix; left untouched.
   */
  GetLocalToWorldTransform(_transform)
  {
  }

  /**
   * IEveFiringEffectElement hook; EveStretch3 cannot hide individual endpoints.
   *
   * @implemented
   * @carbon
   * @param {boolean} _displaySource The source flag; ignored.
   * @param {boolean} _displayDestination The destination flag; ignored.
   */
  DisplayEndPoints(_displaySource, _displayDestination)
  {
  }

  /**
   * Uniform scale applied to the destination child's asynchronous placement.
   *
   * @implemented
   * @carbon
   * @param {number} scale The destination scale.
   */
  SetDestObjectScale(scale)
  {
    this._destinationScale = Number(scale);
  }

  /**
   * IEveFiringEffectElement intensity hook; EveStretch3 has no intensity term of
   * its own.
   *
   * @implemented
   * @param {number} _intensity The intensity; unused.
   */
  SetIntensity(_intensity)
  {
  }

  /**
   * Sets a controller variable on every child and on this stretch's own
   * controllers.
   *
   * @implemented
   * @param {string} name The controller variable name.
   * @param {number} value The value handed to the children and the controllers.
   */
  SetControllerVariable(name, value)
  {
    this._RunOnComponents((component) => component.SetControllerVariable(name, value));
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.SetVariable(name, value);
    }
  }

  /**
   * Delivers a controller event to every child and to this stretch's own
   * controllers.
   *
   * @implemented
   * @carbon
   * @param {string} name The event name handed to the children and the controllers.
   */
  HandleControllerEvent(name)
  {
    this._RunOnComponents((component) => component.HandleControllerEvent(name));
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.HandleEvent(name);
    }
  }

  /**
   * Starts every child's controllers and this stretch's own.
   *
   * @implemented
   * @carbon
   */
  StartControllers()
  {
    this._RunOnComponents((component) => component.StartControllers());
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.Start();
    }
  }

  /**
   * Plays every local curve set with the given name - over a named time range
   * when one is given, otherwise from the start with the range reset - and
   * forwards the call to the children. Ignored while hidden.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @param {string} [rangeName=""] The named time range to play; empty plays from the start.
   */
  PlayCurveSet(name, rangeName = "")
  {
    if (!this.display) return;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() !== name) continue;
      if (rangeName) curveSet.PlayTimeRange(rangeName);
      else { curveSet.ResetTimeRange(); curveSet.Play(); }
    }
    this._RunOnComponents((component) =>
    {
      const owner = BeClasses.DynamicCast(component, ITr2CurveSetOwner);
      if (owner) owner.PlayCurveSet(name, rangeName);
    });
  }

  /**
   * Stops every local curve set with the given name and forwards the call to the
   * children. Ignored while hidden.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   */
  StopCurveSet(name)
  {
    if (!this.display) return;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) curveSet.Stop();
    }
    this._RunOnComponents((component) =>
    {
      const owner = BeClasses.DynamicCast(component, ITr2CurveSetOwner);
      if (owner) owner.StopCurveSet(name);
    });
  }

  /**
   * Carbon EveStretch3::UpdateCurveSet (EveStretch3.cpp:940-956): advances every
   * local curve set with the given name to an explicit time and forwards the
   * call to the children; unlike play and stop this is not gated on display.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @param {number} time The time given as both the real time and the simulation time.
   */
  UpdateCurveSet(name, time)
  {
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name)
      {
        curveSet.Update__RealTimeSimTime(time, time);
      }
    }
    this._RunOnComponents((component) =>
    {
      const owner = BeClasses.DynamicCast(component, ITr2CurveSetOwner);
      if (owner) owner.UpdateCurveSet(name, time);
    });
  }

  /**
   * Longest duration of the named curve set across this stretch and its
   * children; 0 while hidden.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @returns {number} The longest duration, or 0.
   */
  GetCurveSetDuration(name)
  {
    if (!this.display) return 0;
    let duration = 0;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) duration = Math.max(duration, curveSet.GetMaxCurveDuration());
    }
    const componentMax = this._RunOnComponentsGetMax((component) =>
    {
      const owner = BeClasses.DynamicCast(component, ITr2CurveSetOwner);
      return owner ? owner.GetCurveSetDuration(name) : 0;
    });
    return Math.max(duration, componentMax);
  }

  /**
   * Longest duration of a named time range within the named curve set, across
   * this stretch and its children; 0 while hidden.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @param {string} rangeName The named time range to measure.
   * @returns {number} The longest range duration, or 0.
   */
  GetRangeDuration(name, rangeName)
  {
    if (!this.display) return 0;
    let duration = 0;
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      if (curveSet.GetName() === name) duration = Math.max(duration, curveSet.GetRangeDuration(rangeName));
    }
    const componentMax = this._RunOnComponentsGetMax((component) =>
    {
      const owner = BeClasses.DynamicCast(component, ITr2CurveSetOwner);
      return owner ? owner.GetRangeDuration(name, rangeName) : 0;
    });
    return Math.max(duration, componentMax);
  }

  /**
   * Looks up the name in nominal stretch audio. The secondary audio is used only
   * when the primary object fails the native cast, even if a primary lookup returns null.
   * Audio constructors are resolved by registration to preserve the optional service boundary.
   *
   * @adapted Ours: Tr2AudioStretchBase is resolved by registered name for the cast, not imported; when it is not
   *   registered the cast is skipped and only stretchAudio is asked.
   * @carbon
   * @param {string} name The emitter name.
   * @returns {*} The emitter the audio object finds, or null.
   */
  FindSoundEmitter(name)
  {
    const audioType = getRegisteredConstructor("Tr2AudioStretchBase");
    const audio = audioType ? BeClasses.DynamicCast(this.audio, audioType) : null;
    if (audio) return audio.FindEmitterByName(name);
    if (this.stretchAudio)
    {
      return this.stretchAudio.FindEmitterByName(name);
    }
    return null;
  }

  /**
   * Registers all four mapped child entities while displayed.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      this._RunOnComponents((component) =>
      {
        const entity = component ? blue.classes.QueryThisInterface(component, EveEntity, component.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
        if (entity) entity.Register(registry);
      });
    }
  }

  /**
   * Unregisters all four mapped child entities without a display recheck.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      this._RunOnComponents((component) =>
      {
        const entity = component ? blue.classes.QueryThisInterface(component, EveEntity, component.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
        if (entity) entity.UnRegister(registry);
      });
    }
  }

  /**
   * Carbon RunOnComponents (EveStretch3.cpp:126-147): calls `func` on each
   * non-null child in source, destination, stretch, then move order.
   *
   * @implemented
   * @param {function(*): void} func
   * @returns {void}
   * @carbon
   */
  _RunOnComponents(func)
  {
    if (this._sourceObject) func(this._sourceObject);
    if (this._destObject) func(this._destObject);
    if (this._stretchObject) func(this._stretchObject);
    if (this._moveObject) func(this._moveObject);
  }

  /**
   * Carbon RunOnComponentsGetMax (EveStretch3.cpp:149-172): the largest value
   * `func` returns over the non-null children, in RunOnComponents order; -1
   * when there are none.
   *
   * @implemented
   * @param {function(*): number} func
   * @returns {number}
   * @carbon
   */
  _RunOnComponentsGetMax(func)
  {
    let result = -1;
    if (this._sourceObject) result = Math.max(result, func(this._sourceObject));
    if (this._destObject) result = Math.max(result, func(this._destObject));
    if (this._stretchObject) result = Math.max(result, func(this._stretchObject));
    if (this._moveObject) result = Math.max(result, func(this._moveObject));
    return result;
  }

  /**
   * Takes ownership of every dynamic binding and links it, so the bindings
   * resolve against this stretch's roots.
   *
   * @carbon
   */
  _InitializeBindings()
  {
    for (let i = 0; i < this.dynamicBindings.length; i++)
    {
      const binding = this.dynamicBindings[i];
      binding.SetOwner(this);
      binding.Link();
    }
  }

  /**
   * Resets a pass's scratch child-update params to a fresh construction carrying this stretch's visibility, standing
   * in for Carbon's stack `EveChildUpdateParams params;` in each pass (EveStretch3.cpp:426-431, :478-483); each call
   * site then fills in the parent object and the world placement.
   *
   * @param {EveChildUpdateParams} params This instance's scratch for the pass, overwritten.
   * @returns {EveChildUpdateParams} The same params, reset.
   */
  _resetParams(params)
  {
    params.Copy(EveStretch3._freshParams);
    params.isVisible = this.display;
    return params;
  }

  /** @carbon */
  static StretchState = StretchState;
  static _identity = mat4.create();
  /** A never-written EveChildUpdateParams: the fresh construction each pass's scratch is reset to. */
  static _freshParams = new EveChildUpdateParams();
  static _sourceTransform = mat4.create();
  static _sourceVisibility = mat4.create();
  static _destinationVisibility = mat4.create();
  static _moveVisibility = mat4.create();
  static _movePosition = vec3.create();
  static _sphere = vec4.create();
  static _destinationScale = vec3.create();

  /**
   * Carbon: EveStretch3::GetDebugOptions (trinity/trinity/Eve/Renderable/Stretch/EveStretch3.cpp:837-857).
   *
   * @implemented
   * @param {Tr2DebugRendererOptions} options Debug options to fill.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Lights");
    this._RunOnComponents((component) =>
    {
      const debugRenderable = BeClasses.DynamicCast(component, ITr2DebugRenderable);
      if (debugRenderable) debugRenderable.GetDebugOptions(options);
    });

    const audio = BeClasses.DynamicCast(this.audio, ITr2DebugRenderable);
    if (audio) audio.GetDebugOptions(options);

    const stretchAudio = BeClasses.DynamicCast(this.stretchAudio, ITr2DebugRenderable);
    if (stretchAudio) stretchAudio.GetDebugOptions(options);
  }

  /**
   * Carbon RenderDebugInfo (EveStretch3.cpp:859-882): nothing while hidden; otherwise hands the renderer to each
   * component that is a debug renderable, then to the audio and the stretch audio when they are.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer Debug renderer to draw into.
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.display)
    {
      return;
    }
    this._RunOnComponents((component) =>
    {
      const debugRenderable = BeClasses.DynamicCast(component, ITr2DebugRenderable);
      if (debugRenderable) debugRenderable.RenderDebugInfo(renderer);
    });

    const audio = BeClasses.DynamicCast(this.audio, ITr2DebugRenderable);
    if (audio) audio.RenderDebugInfo(renderer);

    const stretchAudio = BeClasses.DynamicCast(this.stretchAudio, ITr2DebugRenderable);
    if (stretchAudio) stretchAudio.RenderDebugInfo(renderer);
  }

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
   * Fills the per-object VS and PS constant structs.
   *
   * @param {object} _vsData Receives EveSpaceObjectVSData.
   * @param {object} _psData Receives EveSpaceObjectPSData.
   * @carbon
   * @implemented
   * @returns {void}
   * @delegates IEveSpaceObject2#GetPerObjectStructs
   */
  GetPerObjectStructs(_vsData, _psData)
  {
    return IEveSpaceObject2.prototype.GetPerObjectStructs.call(this, _vsData, _psData);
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

  /**
   * Reads one named controller variable.
   *
   * @adapted Returns a value or null in place of Carbon's boolean plus float output.
   * @param {string} _name The variable's name.
   * @returns {number|null} Its value, or null when no controller exposes it.
   * @carbon
   * @delegates ITr2ControllerOwner#GetControllerValueByName
   */
  GetControllerValueByName(_name)
  {
    return ITr2ControllerOwner.prototype.GetControllerValueByName.call(this, _name);
  }

  /**
   * Adopts a controller, however it arrived - SOF, a resource, or code.
   *
   * @implemented
   * @param {object} _controller An `ITr2Controller`.
   * @carbon
   * @returns {void}
   * @delegates ITr2ControllerOwner#AddController
   */
  AddController(_controller)
  {
    return ITr2ControllerOwner.prototype.AddController.call(this, _controller);
  }

  /**
   * Leaves starting all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#PlayAllCurveSets
   */
  PlayAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.PlayAllCurveSets.call(this);
  }

  /**
   * Leaves stopping all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#StopAllCurveSets
   */
  StopAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.StopAllCurveSets.call(this);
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

// Native exposure includes the concrete class itself; JS has no implicit self mapping.

// EveStretch3_Blue.cpp: native exposure.
