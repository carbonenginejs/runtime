import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/EveChildProceduralContainer.h
import { exposure as be } from "#be";
import { INotify } from "#exposure/interfaces/INotify";
import { IShaderConfigurer } from "../../../shader/IShaderConfigurer.js";
import { ITr2DebugRenderable } from "../../../../blue/interfaces/ITr2DebugRenderable.js";
import { EveEntity } from "../../EveEntity.js";
import { ITr2SoundEmitterOwner } from "../../ITr2SoundEmitterOwner.js";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { ITr2CurveSetOwner } from "../../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "../IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "../EveSpaceObjectChild.js";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { IsMatch, BlueClasses } from "#blue";
import { quat } from "#math/quat";
import { IEveInheritPropertiesOwner } from "../../IEveInheritPropertiesOwner.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { EveChildTransform, applyTransformModifiers } from "../EveChildTransform.js";
import { EveChildUpdateParams } from "../../EveChildUpdateParams.js";
import { Tr2Lod } from "../../EveLODHelper.js";
import { BlueList } from "#blue";
import { IEveChildTransformModifier } from "../modifiers/IEveChildTransformModifier.js";

/** EveChildProceduralContainer (eve/child/procedural) - generated from schema shapeHash 91d6cbc5.... */
@be.define({
  name: "EveChildProceduralContainer",
  // EveChildProceduralContainer.h:15-26: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, ITr2CurveSetOwner, IEveInheritPropertiesOwner, EveChildTransform, ITr2SoundEmitterOwner, IInitialize, INotify, IListNotify, ITr2DebugRenderable, IShaderConfigurer, EveEntity ],
  // EveChildProceduralContainer_Blue.cpp:9-48, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, IInitialize, IListNotify, IShaderConfigurer, ITr2SoundEmitterOwner, IEveInheritPropertiesOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useStaticRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "selectionMethod", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "selectedObject", be.READ ],
    [ be.ATTR, "transformModifiers", be.READ | be.PERSIST ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.METHOD, "GetMethodVariableName", be.WRAP ],
    [ be.METHOD, "SetProceduralContainerVariable", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildProceduralContainer extends EveSpaceObjectChild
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

  /**
   * Detaches the selected child's parent and owner pointers.
   * Carbon: ~EveChildProceduralContainer (trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/EveChildProceduralContainer.cpp:15-18).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.UnregisterChild(this.selectedObject);
  }

  /** @carbon */
  _proceduralContainerVariables = new Map();

  /** m_transformModifiers (PIEveChildTransformModifierVector) [READ, PERSIST] */
  @type.list("IEveChildTransformModifier")
  @meta.ui({
    hidden: true
  })
  transformModifiers = new BlueList();

  /** m_selectedObject (IEveSpaceObjectChildPtr) [READ] */
  @type.object.ref("IEveSpaceObjectChild")
  @meta.ui({
    icon: "fa-cube"
  })
  selectedObject = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_selectionMethod (IEveProceduralSelectionMethodPtr) [READWRITE, PERSIST] */
  @type.object.ref("IEveProceduralSelectionMethod")
  selectionMethod = null;

  /**
   * Scratch for Carbon's local `newParams` (cpp:84, 111), the by-value copy of the caller's params handed to the
   * selected object. Per instance, not class scratch: a procedural container can select another, so one class-level
   * record would be overwritten mid-update while this container still hands it out.
   */
  _newParams = new EveChildUpdateParams();

  /**
   * Carbon EveChildProceduralContainer::Initialize (cpp:20-23).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    return true;
  }

  /**
   * Carbon EveChildProceduralContainer::OnModified (cpp:306-313): a display
   * change re-registers with the scene component registry.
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
   * Carbon EveChildProceduralContainer::OnListModified (cpp:25-27) is an
   * intentional no-op.
   *
   * @param {number} [_event] BLUELISTEVENT bits; unused.
   * @param {number} [_key] List key of the change; unused.
   * @param {number} [_key2] Second list key of the change; unused.
   * @param {*} [_value] The inserted or removed item; unused.
   * @param {BlueList|null} [_list] The list that changed; unused.
   * @implemented
   * @carbon
   */
  OnListModified(_event = 0, _key = 0, _key2 = 0, _value = null, _list = null)
  {
  }

  /**
   * Carbon method GetName, EveSpaceObjectChild's (EveSpaceObjectChild.cpp:12-15).
   *
   * @returns {string} The container name.
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Carbon method SetName, EveSpaceObjectChild's (EveSpaceObjectChild.cpp:17-20).
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Carbon EveChildProceduralContainer::ConfigureSelectedObject
   * (cpp:127-149): pull the newly selected child from the selection method
   * and replay the stored procedural variables into it, then swap it in -
   * the old object leaves the component registry and the child hierarchy,
   * the new one joins both, each through Carbon's BlueCastPtr<EveEntity>
   * (cpp:138, 145), a silent QueryThisInterface that answers null for no
   * selection. The only caller checks the selection method first (cpp:94-97).
   *
   * @implemented
   * @carbon
   */
  ConfigureSelectedObject()
  {
    const child = this.selectionMethod.GetSelectedChild();
    if (child)
    {
      for (const [name, value] of this._proceduralContainerVariables)
      {
        child.SetProceduralContainerVariable(name, value);
      }
    }

    const registry = this.GetComponentRegistry();
    const previous = this.selectedObject && BeClasses.QueryThisInterface(this.selectedObject, EveEntity, this.selectedObject.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (previous)
    {
      previous.UnRegister(registry);
    }
    this.UnregisterChild(this.selectedObject);

    this.selectedObject = child;

    this.RegisterChild(this.selectedObject);
    const next = this.selectedObject && BeClasses.QueryThisInterface(this.selectedObject, EveEntity, this.selectedObject.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (next)
    {
      next.Register(registry);
    }
  }

  /**
   * Carbon EveChildProceduralContainer::RegisterWithQuadRenderer (cpp:62-68):
   * forwards to the selected object.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this.selectedObject !== null)
    {
      this.selectedObject.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon EveChildProceduralContainer::AddQuadsToQuadRenderer (cpp:70-81):
   * forwards to the selected object while displayed.
   *
   * @implemented
   * @param {TriFrustum} frustum
   * @param {Tr2QuadRenderer} quadRenderer
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display)
    {
      return;
    }

    if (this.selectedObject !== null)
    {
      this.selectedObject.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Carbon EveChildProceduralContainer::SetOwner (cpp:386-396): a change of
   * owner also reaches the selected object.
   *
   * @implemented
   * @param {IEveSpaceObject2|null} owner
   * @carbon
   */
  SetOwner(owner)
  {
    if (this.GetOwner() !== owner)
    {
      EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
      if (this.selectedObject)
      {
        this.selectedObject.SetOwner(owner);
      }
    }
  }

  /**
   * Carbon EveChildProceduralContainer::SetPartTag (cpp:398-408): a change of
   * part tag also reaches the selected object.
   *
   * @implemented
   * @param {number} tag
   * @carbon
   */
  SetPartTag(tag)
  {
    if (this.GetPartTag() !== tag)
    {
      EveSpaceObjectChild.prototype.SetPartTag.call(this, tag);
      if (this.selectedObject)
      {
        this.selectedObject.SetPartTag(tag);
      }
    }
  }

  /**
   * Carbon method GetMethodVariableName (MAP_METHOD_AND_WRAP).
   *
   * @returns {string} The selection method's variable name, or "methodUnassigned" without a method.
   * @implemented
   */
  GetMethodVariableName()
  {
    return this.selectionMethod ? this.selectionMethod.GetProceduralMethodVariable() : "methodUnassigned";
  }

  /**
   * Carbon method HandleControllerEvent (MAP_METHOD_AND_WRAP).
   *
   * @param {string} name Controller event name, passed to the selected child.
   * @implemented
   */
  HandleControllerEvent(name)
  {
    if (this.selectedObject !== null) this.selectedObject.HandleControllerEvent(name);
  }

  /**
   * Carbon method SetControllerVariable (MAP_METHOD_AND_WRAP).
   *
   * @param {string} name Controller variable name, passed to the selected child.
   * @param {number} value Controller variable value.
   * @implemented
   */
  SetControllerVariable(name, value)
  {
    if (this.selectedObject !== null) this.selectedObject.SetControllerVariable(name, value);
  }

  /**
   * Carbon method SetProceduralContainerVariable (MAP_METHOD_AND_WRAP).
   *
   * @param {string} name Procedural variable name.
   * @param {number} value Procedural variable value, recorded and passed to the selection method.
   * @implemented
   */
  SetProceduralContainerVariable(name, value)
  {
    const key = String(name);
    const next = Number(value);
    this._proceduralContainerVariables.set(key, next);
    if (this.selectionMethod) this.selectionMethod.SetProceduralMethodVariable(key, next);
  }

  /**
   * Carbon method StartControllers (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  StartControllers()
  {
    if (this.selectedObject !== null) this.selectedObject.StartControllers();
  }

  /**
   * Sync-side frame update (Carbon EveChildProceduralContainer::
   * UpdateSyncronous, cpp:82-98): rebase the params onto this container's
   * world transform, tick the selected child, then reconfigure when the
   * selection method reports a change.
   *
   * @implemented
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {EveChildUpdateParams} params
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display; // Carbon: newParams.isVisible &= m_display (cpp:85)
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    if (this.selectedObject !== null) this.selectedObject.UpdateSyncronous(updateContext, newParams);

    if (this.selectionMethod && this.selectionMethod.IsSelectedChildModified())
    {
      this.ConfigureSelectedObject();
    }
  }

  /**
   * Per-frame async update (Carbon EveChildProceduralContainer::
   * UpdateAsyncronous, cpp:100-125): rebuild the world transform from the
   * parent (the Carbon row-vector m_localTransform * parentTransform
   * composition lives in EveChildTransform.UpdateTransform as
   * mat4.multiply(world, parent, local)), fold the transform modifiers, then
   * fan out to the selected child and the selection method.
   *
   * @implemented
   * @param {Object} updateContext - frame context (EveUpdateContext)
   * @param {EveChildUpdateParams} params - localToWorldTransform + boneCount/bones
   * @returns {Float32Array} worldTransform
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    this.UpdateTransform(params.localToWorldTransform);

    applyTransformModifiers(this, params.boneCount, params.bones);

    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display; // Carbon: newParams.isVisible &= m_display (cpp:112)
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    if (this.selectedObject !== null) this.selectedObject.UpdateAsyncronous(updateContext, newParams);

    if (this.selectionMethod) this.selectionMethod.UpdateAsyncronous(updateContext, newParams);

    return this.worldTransform;
  }

  /**
   * Carbon EveChildProceduralContainer::UpdateVisibility (cpp:29-40): gate on
   * display, then forward the unchanged parent transform/LOD to the selected
   * child.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to the selected child.
   * @param {mat4|null} [parentTransform] Parent-to-world transform, passed unchanged.
   * @param {number} [parentLod] LOD of the owner space object, passed unchanged.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext, parentTransform = null, parentLod = Tr2Lod.TR2_LOD_HIGH)
  {
    if (!this.display)
    {
      return;
    }

    if (this.selectedObject !== null) this.selectedObject.UpdateVisibility(updateContext, parentTransform, parentLod);
  }

  /**
   * Carbon EveChildProceduralContainer::GetRenderables (cpp:42-48).
   *
   * @param {Array} out Receives the selected child's renderables while displayed.
   * @returns {Array} The same out array.
   * @implemented
   * @carbon
   */
  GetRenderables(out)
  {
    if (this.display && this.selectedObject)
    {
      this.selectedObject.GetRenderables(out);
    }
    return out;
  }

  /**
   * Carbon EveChildProceduralContainer::GetBoundingSphere (cpp:50-60): the
   * selected child's sphere or nothing. The child sphere is a per-call local
   * rather than module scratch because procedural containers nest through
   * their selected children; this is a bounds query, not the per-frame hot
   * path.
   *
   * @param {vec4} out Receives the selected child's bounding sphere.
   * @param {number} [_query] The bounding-sphere query type; unused, the normal query is passed.
   * @returns {boolean} True when the selected child supplied a sphere.
   * @implemented
   * @carbon
   */
  GetBoundingSphere(out, _query = 0)
  {
    const childSphere = vec4.create();
    if (this.selectedObject && this.selectedObject.GetBoundingSphere(childSphere, 0))
    {
      vec4.copy(out, childSphere);
      return true;
    }
    return false;
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildProceduralContainer.cpp:174-177): copies the world transform into out, and returns out.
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
   * Carbon EveChildProceduralContainer::ChangeLOD (cpp:179-185).
   *
   * @param {number} lod The owner's new LOD, passed to the selected child.
   * @implemented
   * @carbon
   */
  ChangeLOD(lod)
  {
    if (this.selectedObject) this.selectedObject.ChangeLOD(lod);
  }

  /**
   * Carbon EveChildProceduralContainer::PlayCurveSet (cpp:187-193): the selected child, when it owns curve sets.
   *
   * @param {string} name Name of the curve sets to play.
   * @param {string} [rangeName] Name of the range to play; empty plays the whole set.
   * @implemented
   * @carbon
   */
  PlayCurveSet(name, rangeName = "")
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.PlayCurveSet(name, rangeName);
  }

  /**
   * Carbon EveChildProceduralContainer::StopCurveSet (cpp:211-217).
   *
   * @param {string} name Name of the curve sets to stop.
   * @implemented
   * @carbon
   */
  StopCurveSet(name)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.StopCurveSet(name);
  }

  /**
   * Carbon EveChildProceduralContainer::UpdateCurveSet (cpp:219-225).
   *
   * @param {string} name Name of the curve sets to sample.
   * @param {number} time The time to sample at.
   * @implemented
   * @carbon
   */
  UpdateCurveSet(name, time)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.UpdateCurveSet(name, time);
  }

  /**
   * Carbon EveChildProceduralContainer::GetCurveSetDuration (cpp:227-237).
   *
   * @param {string} name Name of the curve sets to measure.
   * @returns {number} The selected child's duration, at least 0; 0 when it owns no curve sets.
   * @implemented
   * @carbon
   */
  GetCurveSetDuration(name)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    return owner ? Math.max(0, owner.GetCurveSetDuration(name)) : 0;
  }

  /**
   * Carbon EveChildProceduralContainer::GetRangeDuration (cpp:239-249).
   *
   * @param {string} name Name of the curve sets to measure.
   * @param {string} rangeName Name of the range to measure.
   * @returns {number} The selected child's range duration, at least 0; 0 when it owns no curve sets.
   * @implemented
   * @carbon
   */
  GetRangeDuration(name, rangeName)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    return owner ? Math.max(0, owner.GetRangeDuration(name, rangeName)) : 0;
  }

  /**
   * Carbon EveChildProceduralContainer::PlayAllCurveSets (cpp:195-201).
   *
   * @implemented
   * @carbon
   */
  PlayAllCurveSets()
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.PlayAllCurveSets();
  }

  /**
   * Carbon EveChildProceduralContainer::StopAllCurveSets (cpp:203-209).
   *
   * @implemented
   * @carbon
   */
  StopAllCurveSets()
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2CurveSetOwner);
    if (owner) owner.StopAllCurveSets();
  }

  /**
   * Carbon EveChildProceduralContainer::Setup (EveChildProceduralContainer.cpp:251-254): applies the SRT values
   * through EveChildTransform's Setup, qualified.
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
   * Carbon EveChildProceduralContainer::FindSoundEmitter (cpp:280-291): the
   * selected child through Carbon's ITr2SoundEmitterOwner dynamic_cast.
   *
   * @param {string} name The emitter name to find.
   * @returns {object|null} The selected child's emitter, or null.
   * @implemented
   * @carbon
   */
  FindSoundEmitter(name)
  {
    const owner = BeClasses.DynamicCast(this.selectedObject, ITr2SoundEmitterOwner);
    return owner ? owner.FindSoundEmitter(name) : null;
  }

  /**
   * Carbon EveChildProceduralContainer::AddTransformModifier
   * (cpp:293-296).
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
   * Carbon EveChildProceduralContainer::SetShaderOption (cpp:298-304).
   *
   * @param {string} name Shader option name, passed to the selected child.
   * @param {string} value Shader option value.
   * @implemented
   * @carbon
   */
  SetShaderOption(name, value)
  {
    if (this.selectedObject) this.selectedObject.SetShaderOption(name, value);
  }

  /**
   * Carbon EveChildProceduralContainer::SetInheritProperties (cpp:339-349):
   * the IEveInheritPropertiesOwner BlueCast is the instanceof gate.
   *
   * @param {object} colorSet The color set, passed to the selected child when it inherits properties.
   * @implemented
   * @carbon
   */
  SetInheritProperties(colorSet)
  {
    if (BeClasses.DynamicCast(this.selectedObject, IEveInheritPropertiesOwner)) this.selectedObject.SetInheritProperties(colorSet);
  }

  /**
   * Carbon EveChildProceduralContainer::RegisterComponents (cpp:315-326):
   * forward-only to the selected object, through Carbon's BlueCastPtr<EveEntity>
   * (cpp:321), a silent QueryThisInterface that answers null for no selection.
   * Gate m_display.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      const entity = this.selectedObject && BeClasses.QueryThisInterface(this.selectedObject, EveEntity, this.selectedObject.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.Register(registry);
    }
  }

  /**
   * Carbon EveChildProceduralContainer::UnRegisterComponents (cpp:327-337):
   * forwards to the selected object, through Carbon's BlueCastPtr<EveEntity>
   * (cpp:332); no display re-check.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      const entity = this.selectedObject && BeClasses.QueryThisInterface(this.selectedObject, EveEntity, this.selectedObject.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.UnRegister(registry);
    }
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
   * Collects the referenced child's debug options. Adds the procedural-volume option.
   *
   * Carbon: EveChildProceduralContainer::GetDebugOptions (trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/EveChildProceduralContainer.cpp:351-358).
   *
   * @adapted BeClasses.DynamicCast supplies the native dynamic_cast; options use the existing JavaScript Set.
   * @param {Set<string>} options Caller-owned debug options.
   * @returns {void}
   * @carbon
   */
  GetDebugOptions(options)
  {
    const renderable = BeClasses.DynamicCast(this.selectedObject, ITr2DebugRenderable);
    if (renderable) renderable.GetDebugOptions(options);
    options.add("ProceduralVolumes");
  }

  /**
   * Draws the referenced child's debug information while this container is displayed. Draws enabled selection volumes afterwards.
   *
   * Carbon: EveChildProceduralContainer::RenderDebugInfo (trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/EveChildProceduralContainer.cpp:360-384).
   *
   * @adapted BeClasses.DynamicCast supplies Carbon's dynamic_cast.
   * @param {ITr2DebugRenderer2} renderer Debug renderer.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.display) return;
    const renderable = BeClasses.DynamicCast(this.selectedObject, ITr2DebugRenderable);
    if (renderable) renderable.RenderDebugInfo(renderer);
    if (renderer.HasOption(this, "ProceduralVolumes") && this.selectionMethod)
    {
      const debugVolumes = this.selectionMethod.GetDebugVolumes();
      for (let i = 0; i < debugVolumes.length; i++)
      {
        const volume = debugVolumes[i];
        volume.RenderDebugInfo(renderer, this.worldTransform);
      }
    }
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildProceduralContainer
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
   * the SRT values when useSRT is set. EveChildProceduralContainer inherits it unchanged.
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
   * sets up. EveChildProceduralContainer inherits it unchanged.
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
   * sets up. EveChildProceduralContainer inherits it unchanged.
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
   * parent's for this frame. EveChildProceduralContainer inherits it unchanged.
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

// EveChildProceduralContainer_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
