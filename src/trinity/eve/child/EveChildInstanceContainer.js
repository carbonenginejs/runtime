import { BeClasses } from "#exposure/registry";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceContainer.h
import { exposure as be } from "#be";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { ITr2ControllerOwner } from "../../controllers/ITr2ControllerOwner.js";
import { INotify } from "#exposure/interfaces/INotify";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { quat } from "#math/quat";
import { EveChildTransform } from "./EveChildTransform.js";
import { Origin } from "#consts/trinity";
import { EveChildUpdateParams } from "../EveChildUpdateParams.js";
import { Tr2Lod } from "../EveLODHelper.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { sph3 } from "#math/sph3";
import { EveChildContainer } from "./EveChildContainer.js";
import { EveChildInstanceTransform } from "./EveChildInstanceTransform.js";
import { EveChildModifierAttachToBone } from "./modifiers/EveChildModifierAttachToBone.js";
import { IEveChildTransformModifier } from "./modifiers/IEveChildTransformModifier.js";
import { EveSpaceObject2 } from "../spaceObject/EveSpaceObject2.js";
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { EveEntity } from "../EveEntity.js";
import { Tr2QuadRenderer } from "../../core/Tr2QuadRenderer/index.js";
import { blue, BlueList, IsMatch, BlueClasses } from "#blue";
import { IEveEffectChildrenOwner } from "./IEveEffectChildrenOwner.js";
import { BlueStructureList } from "#exposure/BlueStructureList";

/** One instance's sphere, joined into the container's (GetBoundingSphere). */
const INSTANCE_SPHERE = vec4.create();

/** A child that instantiates a source template across a list of authored or locator-driven transforms, forwarding controller and registration calls to the instances. */
@be.define({
  name: "EveChildInstanceContainer",
  boundaries: [
    "instances"
  ],
  // EveChildInstanceContainer.h:34-45: the C++ base list, in Carbon's order, less IBlueStructureListNotify (h:43). That
  // interface is ported (blue/exposure), but this class does not implement its OnStructureListModified: listing it would
  // install the interface's abstract thrower and make a cast to it succeed.
  inherit: [ EveSpaceObjectChild, ITr2CurveSetOwner, INotify, IEveEffectChildrenOwner, ITr2DebugRenderable, IShaderConfigurer, ITr2ControllerOwner, EveChildTransform, IListNotify, EveEntity ],
  // EveChildInstanceContainer_Blue.cpp:11-69, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, INotify, IEveEffectChildrenOwner, IShaderConfigurer, ITr2ControllerOwner, IListNotify, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "alwaysOn", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "inheritProperties", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "origin", be.READ ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useStaticRotation", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.ATTR, "source", be.PERSISTONLY, "_source" ],
    [ be.PROP, "source" ],
    [ be.ATTR, "locatorSet", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "reset", be.READWRITE ],
    [ be.ATTR, "instances", be.READ ],
    [ be.ATTR, "transforms", be.READ | be.PERSIST ],
    [ be.ATTR, "transformModifiers", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildInstanceContainer extends EveSpaceObjectChild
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
   * Detaches the instances and source from this container.
   * Carbon: ~EveChildInstanceContainer (trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceContainer.cpp:55-59).
   * @adapted Detaches the owned modifier-list observer as BlueList member destruction does (blueexposure/include/BlueListUtil.h:198-204); transforms is an unobserved JS array.
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.UnregisterChildren(this.instances);
    this.UnregisterChild(this._source);
    this.transformModifiers.SetNotify(null);
  }

  /** @carbon */
  _controllerVariables = new Map();

  /**
   * Native non-persisted edit-mode gate (cpp:43).
   *
   * @carbon
   */
  disableEditMode = false;

  // Carbon m_hasUpdated: set by UpdateAsyncronous, gates GetRenderables.
  /** @carbon */
  _hasUpdated = false;

  // Carbon m_ownerMaxSpeed, captured from the sync params each frame.
  /** @carbon */
  _ownerMaxSpeed = 0;

  // Carbon m_worldVelocity, sampled from a space-object-rooted parent.
  /** @carbon */
  _worldVelocity = vec3.create();

  /**
   * Scratch for Carbon's local `newParams` (cpp:404, 429), the by-value copy of the caller's params handed to the
   * instances. Per instance, not class scratch: an instance container can hold another, so one class-level record
   * would be overwritten mid-update while this container's loop still hands it out.
   */
  _newParams = new EveChildUpdateParams();

  /** m_transformModifiers (PIEveChildTransformModifierVector) [READ, PERSIST, NOTIFY] */


  @type.list("IEveChildTransformModifier")
  transformModifiers = new BlueList();

  /** m_transforms (PEveChildInstanceTransformStructureList) [READ, PERSIST] */
  @type.structList("EveChildInstanceTransform")
  transforms = new BlueStructureList(EveChildInstanceTransform);

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_isAlwaysOn (bool) [READWRITE, PERSIST] */
  @type.boolean
  alwaysOn = false;

  /** m_inheritProperties (EveChildInheritPropertiesPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveChildInheritProperties")
  inheritProperties = null;

  /** m_reset (bool) [READWRITE] */
  @type.boolean
  reset = true;

  /** m_instances (PEveSpaceObjectChildVector) [READ] */
  @type.list("EveSpaceObjectChild")
  @meta.ui({
    skipValidation: true
  })
  instances = new BlueList();

  /** m_locatorSetName (BlueSharedString) [READWRITE, PERSIST, NOTIFY] */


  @type.sharedString
  locatorSet = "";

  /**
   * Carbon EveChildInstanceContainer constructor (cpp:52).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.transformModifiers.SetNotify(this);
  }

  /**
   * m_source (EveSpaceObjectChildPtr, protected, h:154), persisted under its
   * exposed name by MAP_ATTRIBUTE "source" PERSISTONLY
   * (EveChildInstanceContainer_Blue.cpp:58). Readers write it directly,
   * bypassing the setter; OnModified then requests recreation.
   * Carbon: EveChildInstanceContainer::m_source (trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceContainer.h:154); MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceContainer_Blue.cpp:58).
   */

  /** Carbon: m_source (trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceContainer.h:154).
   */
  @type.object.ref("IEveSpaceObjectChild")
  _source = null;

  /**
   * Carbon MAP_PROPERTY "source" over GetSource/SetSource
   * (EveChildInstanceContainer_Blue.cpp:59): the setter moves child ownership
   * and the source's edit-mode registration to the replacement.
   *
   * @returns {IEveSpaceObjectChild|null} The source template, from GetSource.
   * @implemented
   */
  @type.rootRef("IEveSpaceObjectChild")
  get source()
  {
    return this.GetSource();
  }

  /**
   * Transfers child ownership and edit-mode registration to the replacement.
   *
   * @param {IEveSpaceObjectChild|null} value The replacement source template, passed to SetSource.
   * @implemented
   */
  set source(value)
  {
    this.SetSource(value);
  }

  /** m_origin (Origin - enum Origin) [READ] */
  @type.int32
  @type.enum("trinity.EveSpaceObjectChild.Origin")
  origin = 0;

  /**
   * Carbon EveChildInstanceContainer::GetOwnerMaxSpeed (cpp:362-365).
   *
   * @returns {number} The owner's maximum speed from the last sync update.
   * @implemented
   * @carbon
   */
  GetOwnerMaxSpeed()
  {
    return this._ownerMaxSpeed;
  }

  /**
   * Propagates the owning space object to the source and live instances.
   *
   * @param {object|null} owner The owner space object.
   * @implemented
   * @carbon
   */
  SetOwner(owner)
  {
    if (this.GetOwner() === owner) return;
    EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
    const instances = this.instances;
    for (let i = 0; i < instances.length; i++)
    {
      const child = instances[i];
      child.SetOwner(owner);
    }
    if (this._source) this._source.SetOwner(owner);
  }

  /**
   * Propagates a modular part tag to the source and live instances.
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
    const instances = this.instances;
    for (let i = 0; i < instances.length; i++)
    {
      const child = instances[i];
      child.SetPartTag(next);
    }
    if (this._source) this._source.SetPartTag(next);
  }

  /**
   * Carbon EveChildInstanceContainer.cpp:160-166: modifiers invalidate distributed instances.
   *
   * @param {number} _event BLUELISTEVENT bits describing the change; unused.
   * @param {number} [_key] List key of the change; unused.
   * @param {number} [_key2] Second list key of the change; unused.
   * @param {*} [_value] The inserted or removed item; unused.
   * @param {BlueList|null} [list] The list that changed; a transformModifiers change sets reset.
   * @implemented
   * @carbon
   */
  OnListModified(_event, _key = 0, _key2 = 0, _value = null, list = null)
  {
    if (list === this.transformModifiers) this.reset = true;
  }

  /**
   * Carbon EveChildInstanceContainer::OnModified (cpp:61-72): a new source or
   * locator set recreates the instances on the next update; a display change
   * re-registers with the scene component registry.
   *
   * @param {*} [value=null] The modified member, by JavaScript key.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value = null)
  {
    // Blue's `locatorSet` is m_locatorSetName.
    if (IsMatch(value, "_source") || IsMatch(value, "locatorSet"))
    {
      this.reset = true;
    }
    if (IsMatch(value, "display"))
    {
      this.ReRegister();
    }
    return true;
  }

  /**
   * Replaces the source and requests native instance recreation (cpp:116).
   *
   * @param {IEveSpaceObjectChild|null} sourceEffect The replacement source template.
   * @implemented
   * @carbon
   */
  SetSourceEffect(sourceEffect)
  {
    this.SetSource(sourceEffect);
    this.reset = true;
  }

  /**
   * Returns the authored source (cpp:122).
   *
   * @returns {IEveSpaceObjectChild|null} The source template.
   * @implemented
   * @carbon
   */
  GetSource()
  {
    return this._source;
  }

  /**
   * Transfers child ownership and the source's edit-mode registration (cpp:127-144). The old and new sources go
   * through Carbon's BlueCastPtr<EveEntity> (cpp:130, 139), a silent QueryThisInterface that answers null for null.
   *
   * @param {IEveSpaceObjectChild|null} source The replacement source template.
   * @implemented
   * @carbon
   */
  SetSource(source)
  {
    const registry = this.GetComponentRegistry();
    const previous = this._source && BeClasses.QueryThisInterface(this._source, EveEntity, this._source.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
    if (previous) previous.UnRegister(registry);
    this.UnregisterChild(this._source);
    this._source = source;
    this.RegisterChild(source);
    if (!this.instances.length && !this.disableEditMode)
    {
      const entity = source && BeClasses.QueryThisInterface(source, EveEntity, source.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.Register(registry);
    }
  }

  /**
   * Retains an authored transform and immediately creates its instance (cpp:146).
   *
   * @param {vec3} scale Instance scale, copied.
   * @param {quat} rotation Instance rotation, copied.
   * @param {vec3} translation Instance translation, copied.
   * @param {number} [boneIndex] Bone the instance follows; -1 for none.
   * @implemented
   * @carbon
   */
  AddInstanceTransform(scale, rotation, translation, boneIndex = -1)
  {
    const transform = new EveChildInstanceTransform();
    vec3.copy(transform.scale, scale);
    quat.copy(transform.rotation, rotation);
    vec3.copy(transform.translation, translation);
    transform.boneIndex = boneIndex;
    this.transforms.Append(transform);
    this.CreateInstance(scale, rotation, translation, boneIndex);
    this.reset = false;
  }

  /**
   * Recreates locator instances first, followed by authored transforms (cpp:194).
   *
   * @param {object|null} parent The parent; when it is an EveSpaceObject2 its locator set places instances.
   * @implemented
   * @carbon
   */
  CreateInstances(parent)
  {
    this.ClearInstanceList();
    if (!this._source) return;
    if (this.locatorSet)
    {
      const spaceObject = BeClasses.DynamicCast(parent, EveSpaceObject2);
      const locators = spaceObject ? spaceObject.GetLocatorsForSet(this.locatorSet) : null;
      if (locators)
      {
        for (let i = 0; i < locators.length; i++)
        {
          const locator = locators[i];
          this.CreateInstance(EveChildInstanceContainer._unitScale, locator.direction, locator.position, locator.boneIndex);
        }
      }
    }
    const transforms = this.transforms;
    for (let i = 0; i < transforms.length; i++)
    {
      const transform = transforms[i];
      this.CreateInstance(transform.scale, transform.rotation, transform.translation, transform.boneIndex);
    }
  }

  /**
   * Carbon GetEffectChildByName (cpp:513-517): none; the instances are not named children.
   *
   * @param {string} _name The child name; unused.
   * @returns {null} Always null.
   * @implemented
   * @carbon
   */
  GetEffectChildByName(_name)
  {
    return null;
  }

  /**
   * Carbon AddToEffectChildrenList (cpp:519-522): does nothing.
   *
   * @param {object} _child The child; unused.
   * @implemented
   * @carbon
   */
  AddToEffectChildrenList(_child)
  {
  }

  /**
   * Carbon RemoveFromEffectChildrenList (cpp:524-527): does nothing.
   *
   * @param {object} _child The child; unused.
   * @implemented
   * @carbon
   */
  RemoveFromEffectChildrenList(_child)
  {
  }

  /**
   * Copies the source with Blue's copier, retaining native wrapper/registration order (cpp:234).
   *
   * @param {vec3} scale Instance scale, set on the instance's translation parent.
   * @param {quat} rotation Instance rotation, set on the instance's translation parent.
   * @param {vec3} translation Instance translation, set on the instance's translation parent.
   * @param {number} [boneIndex] Bone the instance follows; -1 for none.
   * @implemented
   * @carbon
   */
  CreateInstance(scale, rotation, translation, boneIndex = -1)
  {
    if (!this._source) return;
    const translationParent = new EveChildContainer();
    const instance = blue.classes.CopyTo(this._source, null);
    if (!instance) return;
    const transformModifiers = this.transformModifiers;
    for (let i = 0; i < transformModifiers.length; i++)
    {
      const modifier = transformModifiers[i];
      instance.AddTransformModifier(modifier);
    }
    translationParent.AddToEffectChildrenList(instance);
    translationParent.Setup(scale, rotation, translation, Tr2Lod.TR2_LOD_LOW);
    translationParent.Initialize();
    for (const [name, value] of this._controllerVariables) translationParent.SetControllerVariable(name, value);
    translationParent.StartControllers();
    let root = translationParent;
    if (boneIndex >= 0)
    {
      root = new EveChildContainer();
      const modifier = new EveChildModifierAttachToBone();
      modifier.SetBoneIndex(boneIndex);
      root.AddTransformModifier(modifier);
      root.AddToEffectChildrenList(translationParent);
    }
    root.RegisterWithQuadRenderer(Tr2QuadRenderer.Instance());
    root.Register(this.GetComponentRegistry());
    root.SetOwner(this.GetOwner());
    root.SetParent(this);
    root.SetPartTag(this.GetPartTag());
    this.instances.push(root);
  }

  /**
   * Updates an existing root; an absent list entry is ignored (cpp:301).
   *
   * @param {number} index Index of the instance to update.
   * @param {vec3} scale New instance scale.
   * @param {quat} rotation New instance rotation.
   * @param {vec3} translation New instance translation.
   * @implemented
   * @carbon
   */
  UpdateInstance(index, scale, rotation, translation)
  {
    const instance = this.instances[Number(index) >>> 0];
    if (instance) instance.Setup(scale, rotation, translation, Tr2Lod.TR2_LOD_LOW);
  }

  /**
   * Unregisters components and detaches children before clearing (cpp:339).
   *
   * @implemented
   * @carbon
   */
  ClearInstanceList()
  {
    this.UnRegisterComponents();
    this.UnregisterChildren(this.instances);
    // Carbon's Clear drops the last holder of each copy this container made (cpp:343).
    this.instances.DestructAllItems();
  }

  /**
   * Carbon PopFront (EveChildInstanceContainer.cpp:346-360): removes the oldest
   * instance, unregistering it first when this container is in a registry. The
   * instance goes through Carbon's BlueCastPtr<EveEntity> (cpp:350), a silent
   * QueryThisInterface.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  PopFront()
  {
    if (this.instances.length)
    {
      const front = BeClasses.QueryThisInterface(this.instances[0], EveEntity, this.instances[0].constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (front && this.IsInRegistry())
      {
        front.UnRegister(this.GetComponentRegistry());
      }
      this.UnregisterChild(this.instances[0]);
      this.instances.DestructItem(this.instances[0]);
    }
  }

  /**
   * Selects whether an empty container exposes its source (cpp:333).
   *
   * @param {boolean} disable Whether edit mode is disabled.
   * @implemented
   * @carbon
   */
  DisableEditMode(disable)
  {
    this.disableEditMode = disable;
    this.ReRegister();
  }

  /**
   * Sets one instance variable, preserving the donor boundary bug (cpp:557-566).
   *
   * @param {number} index Index of the instance.
   * @param {string} name Controller variable name.
   * @param {number} value Controller variable value.
   * @adapted JavaScript has no out-of-bounds read: index == size throws where Carbon reads past the vector. The index
   *   is converted with Number( index ) >>> 0 where Carbon's parameter is typed uint32_t.
   * @carbon
   */
  SetControllerVariableForInstance(index, name, value)
  {
    index = Number(index) >>> 0;
    // Carbon bug: cpp:559 uses >, not >=. JS throws at size instead of native undefined access.
    if (index > this.instances.length) return;
    this.instances[index].SetControllerVariable(name, value);
  }

  /**
   * Sends one instance event; JS throws at the donor's invalid size boundary (cpp:568-577).
   *
   * @param {number} index Index of the instance.
   * @param {string} name Controller event name.
   * @adapted JavaScript has no out-of-bounds read: index == size throws where Carbon reads past the vector. The index
   *   is converted with Number( index ) >>> 0 where Carbon's parameter is typed uint32_t.
   * @carbon
   */
  HandleControllerEventForInstance(index, name)
  {
    index = Number(index) >>> 0;
    // Carbon bug: cpp:570 admits index == size, then dereferences past the vector.
    if (index > this.instances.length) return;
    this.instances[index].HandleControllerEvent(name);
  }

  /**
   * Carbon method HandleControllerEvent (MAP_METHOD_AND_WRAP).
   *
   * @param {string} name Controller event name, sent to every instance.
   * @implemented
   */
  HandleControllerEvent(name)
  {
    this._RunOnInstances(instance => instance.HandleControllerEvent(name));
  }

  /**
   * Carbon method SetControllerVariable (MAP_METHOD_AND_WRAP).
   *
   * @param {string} name Controller variable name.
   * @param {number} value Controller variable value, recorded and set on the source and every instance.
   * @implemented
   */
  SetControllerVariable(name, value)
  {
    const key = String(name);
    const next = Number(value);
    if (this._source) this._source.SetControllerVariable(key, next);
    this._controllerVariables.set(key, next);
    this._RunOnInstances(instance => instance.SetControllerVariable(key, next));
  }

  /**
   * Carbon method StartControllers (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  StartControllers()
  {
    this._RunOnInstances(instance => instance.StartControllers());
  }

  /**
   * Carbon EveChildInstanceContainer::PlayCurveSet (cpp:579-588): every curve-set-owning instance plays it.
   *
   * @param {string} name Name of the curve sets to play.
   * @param {string} [rangeName] Name of the range to play; empty plays the whole set.
   * @implemented
   * @carbon
   */
  PlayCurveSet(name, rangeName = "")
  {
    this._RunOnInstances(instance => {
      const owner = BeClasses.DynamicCast(instance, ITr2CurveSetOwner);
      if (owner) owner.PlayCurveSet(name, rangeName);
    });
  }

  /**
   * Carbon EveChildInstanceContainer::StopCurveSet (cpp:590-600).
   *
   * @param {string} name Name of the curve sets to stop.
   * @implemented
   * @carbon
   */
  StopCurveSet(name)
  {
    this._RunOnInstances(instance => {
      const owner = BeClasses.DynamicCast(instance, ITr2CurveSetOwner);
      if (owner) owner.StopCurveSet(name);
    });
  }

  /**
   * Carbon EveChildInstanceContainer::UpdateCurveSet (cpp:602-611).
   *
   * @param {string} name Name of the curve sets to sample.
   * @param {number} time The time to sample at.
   * @implemented
   * @carbon
   */
  UpdateCurveSet(name, time)
  {
    this._RunOnInstances(instance => {
      const owner = BeClasses.DynamicCast(instance, ITr2CurveSetOwner);
      if (owner) owner.UpdateCurveSet(name, time);
    });
  }

  /**
   * Carbon EveChildInstanceContainer::GetCurveSetDuration (cpp:613-623): the source template answers.
   *
   * @param {string} name Name of the curve sets to measure.
   * @returns {number} The source template's duration, or 0 when it owns no curve sets.
   * @implemented
   * @carbon
   */
  GetCurveSetDuration(name)
  {
    const owner = BeClasses.DynamicCast(this._source, ITr2CurveSetOwner);
    return owner ? owner.GetCurveSetDuration(name) : 0;
  }

  /**
   * Carbon EveChildInstanceContainer::GetRangeDuration (cpp:625-635): the source template answers.
   *
   * @param {string} name Name of the curve sets to measure.
   * @param {string} rangeName Name of the range to measure.
   * @returns {number} The source template's range duration, or 0 when it owns no curve sets.
   * @implemented
   * @carbon
   */
  GetRangeDuration(name, rangeName)
  {
    const owner = BeClasses.DynamicCast(this._source, ITr2CurveSetOwner);
    return owner ? owner.GetRangeDuration(name, rangeName) : 0;
  }

  /**
   * Carbon EveChildInstanceContainer::PlayAllCurveSets (cpp:637-646): only container instances are asked.
   *
   * @implemented
   * @carbon
   */
  PlayAllCurveSets()
  {
    this._RunOnInstances(instance => {
      const container = BeClasses.DynamicCast(instance, EveChildContainer);
      if (container) container.PlayAllCurveSets();
    });
  }

  /**
   * Carbon EveChildInstanceContainer::StopAllCurveSets (cpp:648-657): only container instances are asked.
   *
   * @implemented
   * @carbon
   */
  StopAllCurveSets()
  {
    this._RunOnInstances(instance => {
      const container = BeClasses.DynamicCast(instance, EveChildContainer);
      if (container) container.StopAllCurveSets();
    });
  }

  /**
   * Forwards a shader option to the instances, or to the editable source when
   * no instances exist (Carbon EveChildInstanceContainer.cpp:490-493).
   *
   * @implemented
   * @param {string} name Shader option name.
   * @param {string} value Shader option value.
   * @carbon
   */
  SetShaderOption(name, value)
  {
    this._RunOnInstances(instance => instance.SetShaderOption(name, value));
  }

  /**
   * Carbon EveChildInstanceContainer::RunOnInstances (cpp:318-331): with no
   * instances, the source template stands in - but only while edit mode is
   * enabled.
   *
   * @param {Function} func Called with each instance, or with the source template.
   * @carbon
   */
  _RunOnInstances(func)
  {
    if (!this.instances.length && this._source && !this.disableEditMode)
    {
      func(this._source);
      return;
    }
    for (let i = 0; i < this.instances.length; i++)
    {
      const instance = this.instances[i];
      if (instance) func(instance);
    }
  }

  /**
   * Recreates pending instances, captures owner speed, and forwards native child params (cpp:388-410).
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to the instances.
   * @param {EveChildUpdateParams} params The owner and parent update parameters.
   * @implemented
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    if (!this.display) return;

    if (this.reset)
    {
      this.CreateInstances(params.spaceObjectParent);
      this.reset = false;
    }
    this._ownerMaxSpeed = params.ownerMaxSpeed;

    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display; // Carbon: newParams.isVisible &= m_display (EveChildInstanceContainer.cpp:405, 430)
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    this._RunOnInstances(child => child.UpdateSyncronous(updateContext, newParams));
  }

  /**
   * Carbon EveChildInstanceContainer::AddTransformModifier (cpp:412-416): the modifier joins the list and the
   * instances are made again, since each takes the modifiers when it is created.
   *
   * @implemented
   * @param {IEveChildTransformModifier} modifier The modifier.
   * @returns {void}
   * @carbon
   */
  AddTransformModifier(modifier)
  {
    this.transformModifiers.Append(modifier);
    this.reset = true;
  }

  /**
   * Carbon EveChildInstanceContainer::UpdateAsyncronous (cpp:418-443):
   * rebuild the world transform from the parent, fan out with childParent
   * params, sample the owner's world velocity when space-object rooted, and
   * arm GetRenderables. The Matrix-overload declaration at header:64 has no
   * definition - it exists only to un-hide the base overload under C++ name
   * hiding, so JS ports ONE method.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to the instances.
   * @param {EveChildUpdateParams} params The owner and parent update parameters; supplies localToWorldTransform.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    if (!this.display) return;

    this.UpdateTransform(params.localToWorldTransform);

    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display; // Carbon: newParams.isVisible &= m_display (EveChildInstanceContainer.cpp:405, 430)
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    this._RunOnInstances(child => child.UpdateAsyncronous(updateContext, newParams));

    if (params.spaceObjectParent && !params.childParent)
    {
      params.spaceObjectParent.GetWorldVelocity(this._worldVelocity);
    }

    this._hasUpdated = true;
  }

  /**
   * Carbon EveChildInstanceContainer::Setup (EveChildInstanceContainer.cpp:445-448): applies the SRT values through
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
   * Carbon EveChildInstanceContainer::GetLocalToWorldTransform (cpp:450-453): copies the world transform into out, and
   * returns out.
   *
   * @implemented
   * @param {mat4} out Receives the transform.
   * @returns {mat4} out
   * @carbon
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this.worldTransform);
  }

  /**
   * Carbon EveChildInstanceContainer::UpdateVisibility (cpp:378-386): the
   * display gate, then the parent transform and LOD pass through UNCHANGED -
   * unlike the update pair, which rebase onto this container's transform.
   *
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to the instances.
   * @param {mat4|null} [parentTransform] Parent-to-world transform, passed unchanged.
   * @param {number} [parentLod] LOD of the owner space object, passed unchanged.
   * @implemented
   * @carbon
   */
  UpdateVisibility(updateContext, parentTransform = null, parentLod = Tr2Lod.TR2_LOD_HIGH)
  {
    if (!this.display) return;

    this._RunOnInstances(child => child.UpdateVisibility(updateContext, parentTransform, parentLod));
  }

  /**
   * Carbon EveChildInstanceContainer::GetRenderables (cpp:367-375): gated on
   * display AND a completed async update; the std::vector& out-param becomes
   * the returned array.
   *
   * @param {Array} out Receives the instances' renderables.
   * @returns {Array} The same out array.
   * @implemented
   * @carbon
   */
  GetRenderables(out)
  {
    if (!this.display || !this._hasUpdated) return out;

    this._RunOnInstances(child => child.GetRenderables(out));
    return out;
  }

  /**
   * Carbon EveChildInstanceContainer::GetBoundingSphere (cpp:455-464): nothing when hidden, else the instances' spheres
   * into `sphere`; always true.
   *
   * Fix (EveChildInstanceContainer.cpp:462; Carbon known defect CE-297): in Carbon every instance writes into the same
   * `sphere` and EveChildMesh::GetBoundingSphere overwrites it (EveChildMesh.cpp:613-622), so the container reports the
   * last instance that has a sphere, and the parent's frustum and pixel-size tests can cull or lower the LOD of
   * instances still on screen. Here the spheres are joined, as EveChildContainer joins its children's
   * (EveChildContainer.cpp:435-445).
   *
   * @adapted fixes CE-297 (the instances' spheres are joined)
   * @param {Float32Array} sphere Receives the sphere: center and radius.
   * @param {number} [query=0] The BoundingSphereQuery, passed to each instance.
   * @returns {boolean} True.
   * @carbon
   */
  GetBoundingSphere(sphere, query = 0)
  {
    if (!this.display)
    {
      return true;
    }

    let success = false;
    this._RunOnInstances(instance =>
    {
      if (!instance.GetBoundingSphere(INSTANCE_SPHERE, query)) return;
      if (success) sph3.boundingSphereUpdateCarbon__AddSphere(sphere, INSTANCE_SPHERE);
      else vec4.copy(sphere, INSTANCE_SPHERE);
      success = true;
    });
    return true;
  }

  /**
   * Carbon EveChildInstanceContainer::RegisterWithQuadRenderer (cpp:467-473):
   * the shared source registers once for every instance.
   *
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer, passed to the source template.
   * @implemented
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this._source) this._source.RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Carbon EveChildInstanceContainer::AddQuadsToQuadRenderer (cpp:475-478).
   *
   * @param {object} frustum The TriFrustum, passed to the instances.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer, passed to the instances.
   * @implemented
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    this._RunOnInstances(child => child.AddQuadsToQuadRenderer(frustum, quadRenderer));
  }

  /**
   * Carbon EveChildInstanceContainer::ChangeLOD (cpp:480-483).
   *
   * @implemented
   * @param {number} lod A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  ChangeLOD(lod)
  {
    this._RunOnInstances(child => child.ChangeLOD(lod));
  }

  /**
   * Carbon EveChildInstanceContainer::SetOrigin (cpp:485-488): stored on the container; the instances keep theirs.
   *
   * @implemented
   * @param {number} origin An `Origin`.
   * @returns {void}
   * @carbon
   */
  SetOrigin(origin)
  {
    this.origin = origin;
  }

  /**
   * Carbon EveChildInstanceContainer::IsAlwaysOn (cpp:495-498): the authored flag.
   *
   * @implemented
   * @returns {boolean} `alwaysOn`.
   * @carbon
   */
  IsAlwaysOn()
  {
    return this.alwaysOn;
  }

  /**
   * Carbon EveChildInstanceContainer::RegisterComponents (cpp:75-95):
   * forwards the instances; with no instances (and edit mode enabled) the source
   * template registers instead. Gate IsInRegistry() && m_display. Each goes
   * through Carbon's BlueCastPtr<EveEntity> (cpp:81, 89), a silent
   * QueryThisInterface that answers null for a null source.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    if (this.IsInRegistry() && this.display)
    {
      const registry = this.GetComponentRegistry();
      const instances = this.instances;
      for (let i = 0; i < instances.length; i++)
      {
        const instance = instances[i];
        const entity = BeClasses.QueryThisInterface(instance, EveEntity, instance.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.Register(registry);
      }

      if (!this.instances.length && !this.disableEditMode)
      {
        const entity = this._source && BeClasses.QueryThisInterface(this._source, EveEntity, this._source.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.Register(registry);
      }
    }
  }

  /**
   * Carbon EveChildInstanceContainer::UnRegisterComponents (cpp:97-114):
   * forwards the instances and the source, each through Carbon's
   * BlueCastPtr<EveEntity> (cpp:103, 109); no display re-check.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    if (this.IsInRegistry())
    {
      const registry = this.GetComponentRegistry();
      const instances = this.instances;
      for (let i = 0; i < instances.length; i++)
      {
        const instance = instances[i];
        const entity = BeClasses.QueryThisInterface(instance, EveEntity, instance.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
        if (entity) entity.UnRegister(registry);
      }
      const entity = this._source && BeClasses.QueryThisInterface(this._source, EveEntity, this._source.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.UnRegister(registry);
    }
  }

  static _unitScale = vec3.fromValues(1, 1, 1);

  /** EveSpaceObjectChild::Origin (EveSpaceObjectChild.h:66-70). */
  static Origin = Origin;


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
   * Forwards debug option collection to each instance selected by RunOnInstances.
   *
   * Carbon: EveChildInstanceContainer::GetDebugOptions (trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceContainer.cpp:659-667).
   *
   * @adapted BeClasses.DynamicCast supplies Carbon's dynamic_cast; the existing _RunOnInstances keeps edit-mode source selection.
   * @param {Set<string>} options Caller-owned debug options.
   * @returns {void}
   * @carbon
   */
  GetDebugOptions(options)
  {
    this._RunOnInstances(child =>
    {
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable) renderable.GetDebugOptions(options);
    });
  }

  /**
   * Forwards debug rendering to each instance selected by RunOnInstances.
   *
   * Carbon: EveChildInstanceContainer::RenderDebugInfo (trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceContainer.cpp:669-677).
   *
   * @adapted BeClasses.DynamicCast supplies Carbon's dynamic_cast; the existing _RunOnInstances keeps edit-mode source selection.
   * @param {ITr2DebugRenderer2} renderer Debug renderer.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    this._RunOnInstances(child =>
    {
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable) renderable.RenderDebugInfo(renderer);
    });
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildInstanceContainer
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
   * the SRT values when useSRT is set. EveChildInstanceContainer inherits it unchanged.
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
   * sets up. EveChildInstanceContainer inherits it unchanged.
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
   * sets up. EveChildInstanceContainer inherits it unchanged.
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
   * parent's for this frame. EveChildInstanceContainer inherits it unchanged.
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

// EveChildInstanceContainer_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
