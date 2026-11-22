import { CjsGraph } from "../../../global/graph/CjsGraph.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInstanceContainer.h
import { exposure as be } from "#be";
import { IListNotify } from "../../../blue/exposure/IListNotify.js";
import { ITr2ControllerOwner } from "../../controllers/ITr2ControllerOwner.js";
import { INotify } from "../../../blue/exposure/INotify.js";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { quat } from "#math/quat";
import { EveChildTransform } from "./EveChildTransform.js";
import { Origin } from "../../generated/eve/child/enums.js";
import { EveChildUpdateParams } from "../EveChildUpdateParams.js";
import { Tr2Lod } from "../EveLODHelper.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { EveChildContainer } from "./EveChildContainer.js";
import { EveChildInstanceTransform } from "./EveChildInstanceTransform.js";
import { EveChildModifierAttachToBone } from "./modifiers/EveChildModifierAttachToBone.js";
import { IEveChildTransformModifier } from "./modifiers/IEveChildTransformModifier.js";
import { EveSpaceObject2 } from "../spaceObject/EveSpaceObject2.js";
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { ITr2DebugRenderable } from "#interfaces/ITr2DebugRenderable";
import { EveEntity } from "../EveEntity.js";
import { Tr2QuadRenderer } from "../../core/Tr2QuadRenderer/index.js";
import { blue, BlueList, IsMatch } from "#blue";
import { IEveEffectChildrenOwner } from "./IEveEffectChildrenOwner.js";

/** A child that instantiates a source template across a list of authored or locator-driven transforms, forwarding controller and registration calls to the instances. */
@be.define({
  name: "EveChildInstanceContainer",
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
export class EveChildInstanceContainer extends EveChildTransform
{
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


  /** m_translation (Vector3) [READWRITE, PERSIST] - EveChildInstanceContainer_Blue.cpp:30 */

  @type.vec3
  translation = vec3.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] - EveChildInstanceContainer_Blue.cpp:31 */

  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_localTransform (Matrix) [READWRITE, PERSIST] (EveChildInstanceContainer_Blue.cpp:33) */

  @type.mat4
  localTransform = mat4.create();

  /** m_rotation (Quaternion) [READWRITE, PERSIST] - EveChildInstanceContainer_Blue.cpp:32 */

  @type.quat
  rotation = quat.create();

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

  /** m_transformModifiers (PIEveChildTransformModifierVector) [READ, PERSIST, NOTIFY] */


  @type.list("IEveChildTransformModifier")
  transformModifiers = new BlueList(IEveChildTransformModifier);

  /** m_transforms (PEveChildInstanceTransformStructureList) [READ, PERSIST] */

  @type.structList("EveChildInstanceTransform")
  transforms = [];

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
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

  /** m_instances (PIEveSpaceObjectChildVector) [READ] */
  @type.list("IEveSpaceObjectChild")
  instances = new BlueList(IEveSpaceObjectChild);

  /** m_locatorSetName (BlueSharedString) [READWRITE, PERSIST, NOTIFY] */


  @type.string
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
   * @implemented
   * @carbon
   */

  SetOwner(owner)
  {
    if (this.GetOwner() === owner) return;
    super.SetOwner(owner);
    for (const child of this.instances) child.SetOwner(owner);
    if (this._source) this._source.SetOwner(owner);
  }

  /**
   * Propagates a modular part tag to the source and live instances.
   *
   * @implemented
   * @carbon
   */

  SetPartTag(tag)
  {
    const next = Number(tag) >>> 0;
    if (this.GetPartTag() === next) return;
    super.SetPartTag(next);
    for (const child of this.instances) child.SetPartTag(next);
    if (this._source) this._source.SetPartTag(next);
  }

  /**
   * Carbon EveChildInstanceContainer.cpp:160-166: modifiers invalidate distributed instances.
   *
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
   * @implemented
   * @param {*} [value=null] The modified member, by exposed name.
   * @returns {boolean} Always true.
   * @carbon
   */

  OnModified(value = null)
  {
    // Blue's `locatorSet` is m_locatorSetName.
    if (IsMatch(value, "source") || IsMatch(value, "locatorSet"))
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
   * @implemented
   * @carbon
   */

  GetSource()
  {
    return this._source;
  }

  /**
   * Transfers child ownership and the source's edit-mode registration (cpp:128).
   *
   * @implemented
   * @carbon
   */

  SetSource(source)
  {
    const registry = this.GetComponentRegistry();
    CjsGraph.cast(this._source, EveEntity)?.UnRegister(registry);
    this.UnregisterChild(this._source);
    this._source = source;
    this.RegisterChild(source);
    if (!this.instances.length && !this.disableEditMode)
      CjsGraph.cast(source, EveEntity)?.Register(registry);
  }

  /**
   * Retains an authored transform and immediately creates its instance (cpp:146).
   *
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
    this.transforms.push(transform);
    this.CreateInstance(scale, rotation, translation, boneIndex);
    this.reset = false;
  }

  /**
   * Recreates locator instances first, followed by authored transforms (cpp:194).
   *
   * @implemented
   * @carbon
   */

  CreateInstances(parent)
  {
    this.ClearInstanceList();
    if (!this._source) return;
    if (this.locatorSet)
    {
      const spaceObject = CjsGraph.cast(parent, EveSpaceObject2);
      const locators = spaceObject?.GetLocatorsForSet(this.locatorSet);
      if (locators) for (const locator of locators)
        this.CreateInstance(EveChildInstanceContainer._unitScale, locator.direction, locator.position, locator.boneIndex);
    }
    for (const transform of this.transforms)
      this.CreateInstance(transform.scale, transform.rotation, transform.translation, transform.boneIndex);
  }

  /**
   * Carbon GetEffectChildByName (cpp:513-517): none; the instances are not named children.
   *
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
   * @implemented
   * @carbon
   */

  AddToEffectChildrenList(_child)
  {
  }

  /**
   * Carbon RemoveFromEffectChildrenList (cpp:524-527): does nothing.
   *
   * @implemented
   * @carbon
   */

  RemoveFromEffectChildrenList(_child)
  {
  }

  /**
   * Copies the source with Blue's copier, retaining native wrapper/registration order (cpp:234).
   *
   * @implemented
   * @carbon
   */

  CreateInstance(scale, rotation, translation, boneIndex = -1)
  {
    if (!this._source) return;
    const translationParent = new EveChildContainer();
    const instance = blue.classes.CopyTo(this._source, null);
    if (!instance) return;
    for (const modifier of this.transformModifiers) instance.AddTransformModifier(modifier);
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
    this.instances.Clear();
  }

  /**
   * Carbon PopFront (EveChildInstanceContainer.cpp:346-360): removes the oldest
   * instance, unregistering it first when this container is in a registry.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */

  PopFront()
  {
    if (this.instances.length)
    {
      const front = CjsGraph.cast(this.instances[0], EveEntity);
      if (front && this.IsInRegistry())
      {
        front.UnRegister(this.GetComponentRegistry());
      }
      this.UnregisterChild(this.instances[0]);
      this.instances.splice(0, 1);
    }
  }

  /**
   * Selects whether an empty container exposes its source (cpp:333).
   *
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
   * @adapted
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
   * @adapted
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
   * @implemented
   */
  HandleControllerEvent(name)
  {
    this._RunOnInstances(instance => instance.HandleControllerEvent(name));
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
    this._source?.SetControllerVariable(key, next);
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
   * @implemented
   * @carbon
   */

  PlayCurveSet(name, rangeName = "")
  {
    this._RunOnInstances(instance => {
      const owner = CjsGraph.cast(instance, ITr2CurveSetOwner);
      if (owner) owner.PlayCurveSet(name, rangeName);
    });
  }

  /**
   * Carbon EveChildInstanceContainer::StopCurveSet (cpp:590-600).
   *
   * @implemented
   * @carbon
   */

  StopCurveSet(name)
  {
    this._RunOnInstances(instance => {
      const owner = CjsGraph.cast(instance, ITr2CurveSetOwner);
      if (owner) owner.StopCurveSet(name);
    });
  }

  /**
   * Carbon EveChildInstanceContainer::UpdateCurveSet (cpp:602-611).
   *
   * @implemented
   * @carbon
   */

  UpdateCurveSet(name, time)
  {
    this._RunOnInstances(instance => {
      const owner = CjsGraph.cast(instance, ITr2CurveSetOwner);
      if (owner) owner.UpdateCurveSet(name, time);
    });
  }

  /**
   * Carbon EveChildInstanceContainer::GetCurveSetDuration (cpp:613-623): the source template answers.
   *
   * @implemented
   * @carbon
   */

  GetCurveSetDuration(name)
  {
    const owner = CjsGraph.cast(this._source, ITr2CurveSetOwner);
    return owner ? owner.GetCurveSetDuration(name) : 0;
  }

  /**
   * Carbon EveChildInstanceContainer::GetRangeDuration (cpp:625-635): the source template answers.
   *
   * @implemented
   * @carbon
   */

  GetRangeDuration(name, rangeName)
  {
    const owner = CjsGraph.cast(this._source, ITr2CurveSetOwner);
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
      const container = CjsGraph.cast(instance, EveChildContainer);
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
      const container = CjsGraph.cast(instance, EveChildContainer);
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

  /** Carbon EveChildInstanceContainer::RunOnInstances (cpp:318-331): with no
   * instances, the source template stands in - but only while edit mode is
   *
   * @carbon
   * enabled. */
  _RunOnInstances(func)
  {
    if (!this.instances.length && this._source && !this.disableEditMode)
    {
      func(this._source);
      return;
    }
    for (const instance of this.instances)
    {
      if (instance) func(instance);
    }
  }

  /** Carbon copies the incoming params before overriding (cpp:404-407,
   * 429-432); the duck-tolerant reads mirror EveChildContainer, because the
   * turret ambient path passes a plain object literal, not a full params. */
  static _DeriveChildParams(params)
  {
    const next = new EveChildUpdateParams();
    if (params)
    {
      next.spaceObjectParent = params.spaceObjectParent ?? null;
      next.childParent = params.childParent ?? null;
      next.boneCount = params.boneCount ?? 0;
      next.bones = params.bones ?? null;
      next.ownerMaxSpeed = Number(params.ownerMaxSpeed) || 0;
      next.activationStrength = Number(params.activationStrength ?? 1);
      next.controllerUpdateFrequency = Number(params.controllerUpdateFrequency ?? 0.5);
      next.isVisible = params.isVisible !== false;
      if (params.localToWorldTransform?.length === 16)
      {
        mat4.copy(next.localToWorldTransform, params.localToWorldTransform);
      }
      if (params.worldVelocity)
      {
        vec3.copy(next.worldVelocity, params.worldVelocity);
      }
    }
    return next;
  }

  /**
   * Recreates pending instances, captures owner speed, and forwards native child params (cpp:388-410).
   *
   * @implemented
   * @carbon
   */

  UpdateSyncronous(updateContext, params)
  {
    if (!this.display) return;

    if (this.reset)
    {
      this.CreateInstances(params?.spaceObjectParent ?? null);
      this.reset = false;
    }
    this._ownerMaxSpeed = Number(params?.ownerMaxSpeed) || 0;

    const newParams = EveChildInstanceContainer._DeriveChildParams(params);
    newParams.isVisible = (params?.isVisible !== false) && this.display;
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    this._RunOnInstances(child => child.UpdateSyncronous(updateContext, newParams));
  }

  /**
   * Carbon EveChildInstanceContainer::UpdateAsyncronous (cpp:418-443):
   * rebuild the world transform from the parent, fan out with childParent
   * params, sample the owner's world velocity when space-object rooted, and
   * arm GetRenderables. The Matrix-overload declaration at header:64 has no
   * definition - it exists only to un-hide the base overload under C++ name
   * hiding, so JS ports ONE method.
   *
   * @implemented
   * @carbon
   */

  UpdateAsyncronous(updateContext, params)
  {
    if (!this.display) return;

    const parentTransform = params?.localToWorldTransform;
    if (parentTransform && parentTransform.length === 16)
    {
      this.UpdateTransform(parentTransform);
    }

    const newParams = EveChildInstanceContainer._DeriveChildParams(params);
    newParams.isVisible = (params?.isVisible !== false) && this.display;
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    this._RunOnInstances(child => child.UpdateAsyncronous(updateContext, newParams));

    if (params?.spaceObjectParent && !params.childParent)
    {
      params.spaceObjectParent.GetWorldVelocity(this._worldVelocity);
    }

    this._hasUpdated = true;
  }

  /**
   * Carbon EveChildInstanceContainer::UpdateVisibility (cpp:378-386): the
   * display gate, then the parent transform and LOD pass through UNCHANGED -
   * unlike the update pair, which rebase onto this container's transform.
   *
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
   * Carbon EveChildInstanceContainer::RegisterWithQuadRenderer (cpp:467-473):
   * the shared source registers once for every instance.
   *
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
   * @implemented
   * @carbon
   */

  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    this._RunOnInstances(child => child.AddQuadsToQuadRenderer(frustum, quadRenderer));
  }

  /**
   * Carbon EveChildInstanceContainer::RegisterComponents (cpp:83-103):
   * forwards the instances; with no instances (and edit mode enabled) the source
   * template registers instead. Gate IsInRegistry() && m_display.
   *
   * @implemented
   * @carbon
   */

  RegisterComponents()
  {
    if (this.IsInRegistry() && this.display)
    {
      const registry = this.GetComponentRegistry();
      for (const instance of this.instances)
      {
        instance?.Register(registry);
      }

      if (!this.instances.length && !this.disableEditMode)
      {
        this._source?.Register(registry);
      }
    }
  }

  /**
   * Carbon EveChildInstanceContainer::UnRegisterComponents (cpp:105-122):
   * forwards the instances and the source; no display re-check.
   *
   * @implemented
   * @carbon
   */

  UnRegisterComponents()
  {
    if (this.IsInRegistry())
    {
      const registry = this.GetComponentRegistry();
      for (const instance of this.instances)
      {
        instance?.UnRegister(registry);
      }
      this._source?.UnRegister(registry);
    }
  }

  static _unitScale = vec3.fromValues(1, 1, 1);

  static Origin = Origin;

}

// EveChildInstanceContainer_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
