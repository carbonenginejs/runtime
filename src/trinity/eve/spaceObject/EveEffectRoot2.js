import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/EveEffectRoot2.h
// Source: trinity/trinity/Eve/EveEffectRoot2.cpp
// Source: trinity/trinity/Eve/EveEffectRoot2_Blue.cpp
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { IWorldPosition } from "../../core/IWorldPosition.js";
import { ITriTargetable } from "../../core/ITriTargetable.js";
import { ITr2SoundEmitterOwner } from "../ITr2SoundEmitterOwner.js";
import { ITr2ControllerOwner } from "../../controllers/ITr2ControllerOwner.js";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import "#consts/trinity";
import { mat4 } from "#math/mat4";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { box3 } from "#math/box3";
import { quat } from "#math/quat";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { IsMatch, BlueList } from "#blue";
import { ITr2LightOwner } from "../lights/ITr2LightOwner.js";
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { IEveEffectChildrenOwner } from "../child/IEveEffectChildrenOwner.js";
import { ITr2BoundingBox } from "../../core/ITr2BoundingBox.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";
import { ITr2SecondaryLightSource } from "../../core/lighting/ITr2SecondaryLightSource.js";
import { EveEntity } from "../EveEntity.js";
import { EveChildUpdateParams } from "../EveChildUpdateParams.js";
import { EveLODHelper, Tr2Lod } from "../EveLODHelper.js";
import { RawData } from "../../core/rawData/RawData.js";
import { EveComponentType } from "../EntityComponents.js";
import { BLUELISTEVENT } from "#consts/blue";
import { ITr2Controller } from "../../controllers/ITr2Controller/ITr2Controller.js";
import { UnlinkReason } from "../../controllers/enums.js";
import { IEveSpaceObjectChild } from "../child/IEveSpaceObjectChild.js";
import { Tr2Light } from "../lights/Tr2Light.js";
import { Tr2ExternalParameter } from "../../core/binding/Tr2ExternalParameter.js";
import { TriCurveSet } from "../../curves/TriCurveSet.js";
import { TriObserverLocal } from "../../core/variable/TriObserverLocal.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";


/**
 * A standalone effect root: curve-driven placement plus the effect children,
 * lights, controllers, curve sets and observers that make up an effect not
 * attached to a hull.
 */
@be.define({
  name: "EveEffectRoot2",
  boundaries: [
    "controllers"
  ],
  // EveEffectRoot2.h:38-54: the C++ base list, in Carbon's order.
  inherit: [ IWorldPosition, IEveSpaceObject2, IInitialize, ITr2SecondaryLightSource, ITriTargetable, ITr2DebugRenderable, ITr2CurveSetOwner, INotify, IListNotify, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, ITr2ControllerOwner, ITr2LightOwner, ITr2BoundingBox, EveEntity ],
  interfaces: [ IEveSpaceObject2, IInitialize, INotify, ITr2SecondaryLightSource, ITriTargetable, ITr2CurveSetOwner, IEveEffectChildrenOwner, ITr2ControllerOwner, IShaderConfigurer, ITr2SoundEmitterOwner, ITr2LightOwner, ITr2BoundingBox, IWorldPosition, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "mute", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "estimatedSize", be.READ ],
    [ be.ATTR, "lodLevel", be.READ ],
    [ be.ATTR, "dynamicLOD", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "modelTranslationCurve", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "modelRotationCurve", be.READWRITE | be.PERSIST ],
    [ be.PROP_PERSISTED, "boundingSphereCenter" ],
    [ be.ATTR_INDEX, "boundingSphereRadius", be.READWRITE | be.PERSIST, 3, "_boundingSphere" ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "duration", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effectChildren", be.READ | be.PERSIST ],
    [ be.ATTR, "observers", be.READ | be.PERSIST ],
    [ be.METHOD, "GetBoundingSphereRadius", be.WRAP ],
    [ be.ATTR, "lights", be.READ | be.PERSIST ],
    [ be.ATTR, "externalParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "controllers", be.READ | be.PERSIST ],
    [ be.ATTR, "secondaryLightingSphereRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "secondaryLightingEmissiveColor", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "Start", be.WRAP ],
    [ be.METHOD, "Stop", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.METHOD, "FreezeHighDetailMesh", be.WRAP ],
    [ be.METHOD, "SetProceduralContainerVariable", be.WRAP ]
  ]
})
export class EveEffectRoot2 extends IWorldPosition
{
  // Inherited from EveEntity (EveEntity.h:58-61)

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_effectChildren (PEveSpaceObjectChildVector) [READ, PERSIST] */
  @type.list("EveSpaceObjectChild")
  effectChildren = new BlueList();

  /** m_estimatedSize (float) [READ] */
  @type.float32
  estimatedSize = 0;

  /** m_lodLevel (Tr2Lod - enum Tr2Lod) [READ] */
  @type.int32
  @type.enum("trinity.Tr2Lod")
  lodLevel = Tr2Lod.TR2_LOD_HIGH;

  /** m_mute (bool) [READWRITE, NOTIFY] */
  @type.boolean
  mute = false;

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_dynamicLODSelection (bool) [READWRITE, PERSIST] */
  @type.boolean
  dynamicLOD = false;

  /** m_scaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_rotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  rotation = quat.create();

  /** m_translation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  translation = vec3.create();

  /** m_effectDuration (float) [READWRITE, PERSIST] */
  @type.float32
  duration = -1;

  /** m_secondaryLightingEmissiveColor (Color) [READWRITE, PERSIST] */
  @type.color
  secondaryLightingEmissiveColor = vec4.create();

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_lights (PTr2LightVector) [READ, PERSIST] */
  @type.list("Tr2Light")
  lights = new BlueList();

  /** m_externalParameters (PTr2ExternalParameterVector) [READ, PERSIST] */
  @type.list("Tr2ExternalParameter")
  externalParameters = new BlueList();

  /** m_controllers (PITr2ControllerVector) [READ, PERSIST] */
  @type.list("ITr2Controller")
  controllers = new BlueList();

  /**
   * Unlinks controllers for deletion and detaches this owner's native back pointers.
   * Carbon: ~EveEffectRoot2 (trinity/trinity/Eve/EveEffectRoot2.cpp:47-57).
   * @adapted Detaches owned list observers as BlueList member destruction does (blueexposure/include/BlueListUtil.h:198-204), retaining content.
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    for (const controller of this.controllers) controller.Unlink(UnlinkReason.DELETING);
    for (const child of this.effectChildren) child.SetOwner(null);
    this.controllers.SetNotify(null);
    this.effectChildren.SetNotify(null);
    this.lights.SetNotify(null);
  }

  /** m_observers (PTriObserverLocalVector) [READ, PERSIST] */
  @type.list("TriObserverLocal")
  observers = new BlueList();

  /** m_ballRotation (ITriQuaternionFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriQuaternionFunction")
  rotationCurve = null;

  /** m_secondaryLightingSphereRadiusLocal (float) [READWRITE, PERSIST] */
  @type.float32
  secondaryLightingSphereRadius = 0.5;

  /**
   * m_boundingSphere (Vector4, private, EveEffectRoot2.h:186): the effect's minimum bounding sphere in local coordinates, centre
   * in xyz and radius in w. The radius is exposed as its w (EveEffectRoot2_Blue.cpp:91); the centre through boundingSphereCenter.
   */
  @type.vec4
  _boundingSphere = vec4.create();

  /** A view onto _boundingSphere's xyz, made once; the sphere is written in place and never replaced. */
  _boundingSphereCenter = this._boundingSphere.subarray(0, 3);

  /**
   * Carbon EveEffectRoot2 constructor (cpp:42-44).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.controllers.SetNotify(this);
    this.effectChildren.SetNotify(this);
    this.lights.SetNotify(this);
  }

  /**
   * The centre of the effect's minimum bounding sphere: the first three floats of _boundingSphere.
   *
   * @adapted Stands in for Carbon's MAPFLOATARRAYSIZE( "boundingSphereCenter", m_boundingSphere, ..., Be::READWRITE | Be::PERSIST, 3 )
   *   (EveEffectRoot2_Blue.cpp:88) as a persisted property over the same floats.
   * @returns {Float32Array} The live view.
   */
  @type.vec3
  get boundingSphereCenter()
  {
    return this._boundingSphereCenter;
  }

  /**
   * Writes the centre into the sphere's first three floats, in place, so the view stays valid.
   *
   * @param {ArrayLike<number>} value The centre.
   */
  set boundingSphereCenter(value)
  {
    this._boundingSphereCenter[0] = value[0];
    this._boundingSphereCenter[1] = value[1];
    this._boundingSphereCenter[2] = value[2];
  }

  /** m_modelTranslation (ITriVectorFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriVectorFunction")
  modelTranslationCurve = null;

  /** m_modelRotation (ITriQuaternionFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriQuaternionFunction")
  modelRotationCurve = null;

  /** m_ballPosition (ITriVectorFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriVectorFunction")
  translationCurve = null;

  /** @carbon */
  _changeLOD = true;
  /** @carbon */
  _controllerVariables = new Map();
  /** @carbon */
  _lastUpdateMatrix = mat4.create();
  /** @carbon */
  _localTransform = mat4.create();
  /** @carbon */
  _secondaryLightingSphereRadiusWorld = 0.5;
  /** @carbon */
  _worldTransform = mat4.create();

  /** The translation view registered with the SH lighting manager (_GetWorldTranslation). */
  _worldTranslation = null;

  /**
   * Scratch for Carbon's local `params` in UpdateSyncronous (EveEffectRoot2.cpp:217), reset each pass by
   * _FillChildUpdateParams. Per instance, as Carbon's local is per call.
   * @type {EveChildUpdateParams}
   */
  _syncParams = new EveChildUpdateParams();

  /**
   * Scratch for Carbon's local `params` in UpdateAsyncronous (EveEffectRoot2.cpp:265), reset each pass by
   * _FillChildUpdateParams.
   * @type {EveChildUpdateParams}
   */
  _asyncParams = new EveChildUpdateParams();

  /**
   * Assigns child owners and links authored controllers after hydration (EveEffectRoot2.cpp:59-72).
   *
   * @adapted Blue root locking is represented by the hydrated JavaScript object identity.
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    for (const child of this.effectChildren) child.SetOwner(this);
    for (const controller of this.controllers)
    {
      if (!controller.IsLinked()) controller.Link(this);
      EveEffectRoot2._ApplyControllerVariables(controller, this._controllerVariables, "SetVariable");
    }
    return true;
  }

  /**
   * Carbon EveEffectRoot2 inherits ITr2ControllerOwner's empty AddController (ITr2ControllerOwner.h:33).
   *
   * @implemented
   * @delegates ITr2ControllerOwner#AddController
   * @param {ITr2Controller} controller The controller passed to the inherited no-op.
   * @returns {void}
   * @carbon
   */
  AddController(controller)
  {
    ITr2ControllerOwner.prototype.AddController.call(this, controller);
  }

  /**
   * Evaluates root curves and updates children that require synchronous placement.
   *
   * @adapted Carbon task and lock ownership is omitted; child update parameters retain the
   *   source graph contract.
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the time.
   * @returns {boolean} Always true.
   */
  UpdateSyncronous(updateContext = null)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveEffectRoot2::UpdateSyncronous");
    const time = updateContext.GetTime();
    this.UpdateWorldTransform(time);
    mat4.fromRotationTranslationScale(this._localTransform, this.rotation, this.translation, this.scaling);
    // Carbon (row-vector): m_localTransform * m_worldTransform - local first.
    mat4.multiply(this._lastUpdateMatrix, this._worldTransform, this._localTransform);
    // Carbon cpp:205: the average of the absolute scaling, so a mirrored axis does not shrink the radius.
    this._secondaryLightingSphereRadiusWorld = this.secondaryLightingSphereRadius *
      (Math.abs(this.scaling[0]) + Math.abs(this.scaling[1]) + Math.abs(this.scaling[2])) / 3;

    const observers = this.observers;
    for (let i = 0; i < observers.length; i++)
    {
      observers[i].SetParentBall(this.translationCurve); // Carbon: SetParentBall( m_ballPosition ) (cpp:209)
      observers[i].Update(this._lastUpdateMatrix);
    }
    if (this.effectChildren.length)
    {
      const params = this._FillChildUpdateParams(this._syncParams);
      for (const child of this.effectChildren) child.UpdateSyncronous(updateContext, params);
    }
    TelemetryZone.end(zone);
    return true;
  }

  /**
   * Advances controllers, root curve sets, and effect children.
   *
   * @adapted Controller and child work is forwarded synchronously through the GPU-free graph
   *   instead of Carbon task groups.
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the time and detail threshold.
   * @returns {number} The controller update frequency used this frame.
   */
  UpdateAsyncronous(updateContext = null)
  {
    let frequency = 0;
    if (this.display)
    {
      if (this.dynamicLOD)
      {
        const threshold = updateContext.GetHighDetailThreshold();
        if (threshold > 0) frequency = Math.min(1, this.estimatedSize / threshold);
      }
      else
      {
        frequency = 0.5;
      }
    }

    this.UpdateControllers(frequency);
    const time = updateContext.GetTime();
    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      curveSet.Update__RealTimeSimTime(time, time);
    }
    if (this.effectChildren.length)
    {
      const params = this._FillChildUpdateParams(this._asyncParams);
      params.controllerUpdateFrequency = frequency;
      for (const child of this.effectChildren) child.UpdateAsyncronous(updateContext, params);
    }
    return frequency;
  }

  /**
   * Updates dynamic LOD and forwards visibility to the effect children.
   *
   * @adapted Frustum and threshold state is supplied by the explicit update context rather
   *   than renderer globals.
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the frustum and detail thresholds.
   * @param {mat4} parentTransform The parent transform handed to the children; identity by default.
   * @returns {boolean} False when not displayed; otherwise true.
   */
  UpdateVisibility(updateContext = null, parentTransform = EveEffectRoot2._identity)
  {
    if (!this.display) return false;
    if (this.dynamicLOD)
    {
      this.GetBoundingSphere(EveEffectRoot2._localSphere);
      sph3.transformMat4(EveEffectRoot2._worldSphere, EveEffectRoot2._localSphere, this._worldTransform);
      const frustum = updateContext.GetFrustum();
      if (frustum.IsSphereVisible(EveEffectRoot2._worldSphere))
      {
        this.estimatedSize = frustum.GetPixelSizeAccross(EveEffectRoot2._worldSphere);
      }

      const oldLod = this.lodLevel;
      this.lodLevel = Tr2Lod.TR2_LOD_LOW;
      const medium = updateContext.GetMediumDetailThreshold();
      const low = updateContext.GetLowDetailThreshold();
      if (this.estimatedSize >= medium) this.lodLevel = Tr2Lod.TR2_LOD_HIGH;
      else if (this.estimatedSize >= low) this.lodLevel = Tr2Lod.TR2_LOD_MEDIUM;
      this._changeLOD ||= oldLod !== this.lodLevel;
    }

    for (let i = 0; i < this.effectChildren.length; i++)
    {
      const child = this.effectChildren[i];
      child.UpdateVisibility(updateContext, parentTransform, this.lodLevel);
    }
    return true;
  }

  /**
   * Collects child renderables after applying a pending LOD change.
   *
   * @implemented
   * @carbon
   * @param {Array} out The list the child renderables are appended to.
   * @param {object|null} _impostors The impostor manager; unused.
   * @returns {Array} out
   */
  GetRenderables__Impostors(out, _impostors)
  {
    if (!this.display) return out;
    if (this._changeLOD)
    {
      this._changeLOD = false;
      for (let i = 0; i < this.effectChildren.length; i++)
      {
        const child = this.effectChildren[i];
        child.ChangeLOD(this.lodLevel);
      }
    }
    for (let i = 0; i < this.effectChildren.length; i++)
    {
      const child = this.effectChildren[i];
      child.GetRenderables(out);
    }
    return out;
  }

  /**
   * Advances every controller at the selected detail frequency.
   *
   * @implemented
   * @carbon
   * @param {number} updateFrequency The frequency handed to each controller.
   */
  UpdateControllers(updateFrequency)
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.Update(updateFrequency);
    }
  }

  /**
   * Returns the authored local bounding sphere.
   *
   * @implemented
   * @carbon
   * @param {vec4} out Receives the sphere as (x, y, z, radius).
   * @returns {boolean} Always true.
   */
  GetBoundingSphere(out)
  {
    vec4.set(
      out,
      this.boundingSphereCenter[0],
      this.boundingSphereCenter[1],
      this.boundingSphereCenter[2],
      this._boundingSphere[3]
    );
    return true;
  }

  /**
   * Returns the authored bounding-sphere radius.
   *
   * @implemented
   * @returns {number} The radius.
   */
  GetBoundingSphereRadius()
  {
    return this._boundingSphere[3];
  }

  /**
   * Evaluates the ball/model curves into the detached root transform through their Be::Time overloads
   * (EveEffectRoot2.cpp:358-397).
   *
   * @adapted static scratch values replace Carbon's stack locals, and the curves' Be::Time overloads have their own
   *   names; returns the world transform, where Carbon returns void.
   * @param {number} time Scene time in Blue 100ns ticks.
   * @returns {mat4} The root's own world transform, valid until the next call.
   * @carbon
   */
  UpdateWorldTransform(time)
  {
    if (this.translationCurve) this.translationCurve.Update__Ticks(time, EveEffectRoot2._translation);
    else vec3.copy(EveEffectRoot2._translation, EveEffectRoot2._zero);
    if (this.rotationCurve) this.rotationCurve.Update__Ticks(time, EveEffectRoot2._rotation);
    else quat.copy(EveEffectRoot2._rotation, EveEffectRoot2._identityRotation);
    if (this.modelRotationCurve)
    {
      this.modelRotationCurve.Update__Ticks(time, EveEffectRoot2._modelRotation);
      // Carbon (row-vector): rotation = modelRotation * rotation - model first.
      quat.multiply(EveEffectRoot2._rotation, EveEffectRoot2._rotation, EveEffectRoot2._modelRotation);
    }

    mat4.fromRotationTranslation(this._worldTransform, EveEffectRoot2._rotation, EveEffectRoot2._translation);
    if (this.modelTranslationCurve)
    {
      this.modelTranslationCurve.Update__Ticks(time, EveEffectRoot2._modelTranslation);
      vec3.transformMat4(EveEffectRoot2._modelTranslation, EveEffectRoot2._modelTranslation, this._worldTransform);
      this._worldTransform[12] = EveEffectRoot2._modelTranslation[0];
      this._worldTransform[13] = EveEffectRoot2._modelTranslation[1];
      this._worldTransform[14] = EveEffectRoot2._modelTranslation[2];
    }
    return this._worldTransform;
  }

  /**
   * Carbon EveEffectRoot2::UpdateModelCenterWorldPosition (EveEffectRoot2.cpp:399-408): updates the world transform
   * to t, then the bounding-sphere centre through the local transform and the world transform.
   *
   * @implemented
   * @param {vec3} position - receives the world-space centre
   * @param {number} t - Blue ticks
   * @returns {vec3} position
   * @carbon
   */
  UpdateModelCenterWorldPosition(position, t)
  {
    this.UpdateWorldTransform(t);
    mat4.fromRotationTranslationScale(this._localTransform, this.rotation, this.translation, this.scaling);
    // Carbon (row-vector): currentTransform * m_worldTransform - local first.
    mat4.multiply(EveEffectRoot2._centerTransform, this._worldTransform, this._localTransform);
    return vec3.transformMat4(position, this.boundingSphereCenter, EveEffectRoot2._centerTransform);
  }

  /**
   * Carbon EveEffectRoot2::GetModelCenterWorldPosition (EveEffectRoot2.cpp:410): the last model centre, without
   * advancing curves.
   *
   * @adapted out is returned as well as written.
   * @carbon
   * @param {vec3} out Receives the model centre in world space.
   * @returns {vec3} out
   */
  GetModelCenterWorldPosition(out)
  {
    return vec3.transformMat4(out, this.boundingSphereCenter, this._lastUpdateMatrix);
  }

  /**
   * Writes the authored sphere's local axis-aligned bounds when its radius is valid.
   *
   * @implemented
   * @carbon
   * @param {vec3} min Receives the box minimum.
   * @param {vec3} max Receives the box maximum.
   * @returns {boolean} False when the radius is not positive; otherwise true.
   */
  GetLocalBoundingBox(min, max)
  {
    if (this._boundingSphere[3] <= 0) return false;
    const radius = this._boundingSphere[3];
    vec3.set(
      min,
      this.boundingSphereCenter[0] - radius,
      this.boundingSphereCenter[1] - radius,
      this.boundingSphereCenter[2] - radius
    );
    vec3.set(
      max,
      this.boundingSphereCenter[0] + radius,
      this.boundingSphereCenter[1] + radius,
      this.boundingSphereCenter[2] + radius
    );
    return true;
  }

  /**
   * Returns the last composed local-to-world transform.
   *
   * @adapted CarbonEngineJS returns the caller-owned output matrix.
   * @carbon
   * @param {mat4} out Receives the transform.
   * @returns {mat4} out
   */
  GetLocalToWorldTransform(out)
  {
    return mat4.copy(out, this._lastUpdateMatrix);
  }

  /**
   * Writes the authored sphere's bounds transformed by the last composed root matrix.
   *
   * @implemented
   * @param {vec3} min Receives the box minimum.
   * @param {vec3} max Receives the box maximum.
   * @returns {boolean} False when the radius is not positive; otherwise true.
   */
  GetWorldBoundingBox(min, max)
  {
    if (!this.GetLocalBoundingBox(min, max)) return false;
    const bounds = EveEffectRoot2._bounds;
    box3.fromBounds(bounds, min, max);
    box3.transformMat4(bounds, bounds, this._lastUpdateMatrix);
    vec3.set(min, bounds[0], bounds[1], bounds[2]);
    vec3.set(max, bounds[3], bounds[4], bounds[5]);
    return true;
  }

  /**
   * Reports whether the authored sphere can currently supply a bounding box.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the radius is positive.
   */
  IsBoundingBoxReady()
  {
    return this._boundingSphere[3] > 0;
  }

  /**
   * Protected-equivalent read of Carbon's m_worldTransform
   * (EveEffectRoot2.h:219, protected) - the detached root transform
   * UpdateWorldTransform evaluates, WITHOUT the local SRT composition that
   * GetLocalToWorldTransform's #lastUpdateMatrix carries. EvePlanet reads the
   * member directly for the z-only depth-prepass drive (EvePlanet.cpp:137).
   *
   * @adapted Copies the stored world transform into the caller's output matrix where Carbon
   *   accesses its protected member directly.
   * @param {mat4} out Receives the world transform.
   * @returns {mat4} out
   */
  GetWorldTransform(out)
  {
    return mat4.copy(out, this._worldTransform);
  }

  /**
   * Registers every child with an injected quad renderer.
   *
   * @adapted The quad renderer is an injected engine-owned capability.
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    for (const child of this.effectChildren) child.RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Adds visible child quads to an injected renderer.
   *
   * @adapted The quad renderer is an injected engine-owned capability.
   * @carbon
   * @param {TriFrustum} frustum The frame's frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (!this.display) return;
    for (const child of this.effectChildren) child.AddQuadsToQuadRenderer(frustum, quadRenderer);
  }

  /**
   * Carbon EveEffectRoot2::RegisterComponents (cpp:496-513): LightOwner when
   * lights are authored, then forwards the effect children. Gate m_display.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
    {
      if (this.lights.length)
      {
        registry.RegisterComponent(EveComponentType.LightOwner, this);
      }
      for (const child of this.effectChildren)
      {
        const entity = BeClasses.DynamicCast(child, EveEntity);
        if (entity) entity.Register(registry);
      }
    }
  }

  /**
   * Carbon EveEffectRoot2::UnRegisterComponents (cpp:515-528): forwards the
   * effect children only (own components were already removed by
   * EveEntity::UnRegister, EveEntity.cpp:90); no display re-check.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      for (const child of this.effectChildren)
      {
        const entity = BeClasses.DynamicCast(child, EveEntity);
        if (entity) entity.UnRegister(registry);
      }
    }
  }

  /**
   * Carbon OnListModified (EveEffectRoot2.cpp:88-193), branch for branch,
   * dispatched by list identity. Controllers: insert links and replays the
   * recorded controller variables, remove unlinks, unload-start unlinks
   * everything. Effect children: insert takes ownership, replays variables,
   * starts controllers and registers the entity when this root is in a
   * registry; remove unregisters and clears ownership; unload-start does
   * both for every child (Carbon's UNLOADSTART case falls through into an
   * empty default - no break, cpp:168 - which changes nothing and is not
   * reproduced as a bug, just noted). Lights: the FIRST insert registers
   * this root as a LightOwner component and the LAST removal (or
   * unload-start) unregisters it - the same size-edge rule
   * RegisterComponents applies at registration time.
   *
   * @implemented
   * @carbon
   * @param {number} event The list event flags.
   * @param {number} _key Unused.
   * @param {number} _key2 Unused.
   * @param {*} value The inserted or removed item.
   * @param {BlueList} list The list that changed: the controllers, the effect children or the lights.
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    const masked = event & BLUELISTEVENT.BELIST_EVENTMASK;

    if (list === this.controllers && (event & BLUELISTEVENT.BELIST_LOADING) === 0)
    {
      switch (masked)
      {
        case BLUELISTEVENT.BELIST_INSERTED:
          if (value)
          {
            value.Link(this);
            EveEffectRoot2._ApplyControllerVariables(value, this._controllerVariables, "SetVariable");
          }
          break;
        case BLUELISTEVENT.BELIST_REMOVED:
          if (value) value.Unlink();
          break;
        case BLUELISTEVENT.BELIST_UNLOADSTART:
          for (const controller of this.controllers) controller.Unlink();
          break;
        default:
          break;
      }
      return;
    }

    if (list === this.effectChildren && (event & BLUELISTEVENT.BELIST_LOADING) === 0)
    {
      const registry = this.IsInRegistry() ? this.GetComponentRegistry() : null;
      switch (masked)
      {
        case BLUELISTEVENT.BELIST_INSERTED:
          if (value)
          {
            value.SetOwner(this);
            EveEffectRoot2._ApplyControllerVariables(value, this._controllerVariables, "SetControllerVariable");
            value.StartControllers();
            const entity = BeClasses.DynamicCast(value, EveEntity);
            if (registry && entity) entity.Register(registry);
          }
          break;
        case BLUELISTEVENT.BELIST_REMOVED:
          if (value)
          {
            const entity = BeClasses.DynamicCast(value, EveEntity);
            if (registry && entity) entity.UnRegister(registry);
            value.SetOwner(null);
          }
          break;
        case BLUELISTEVENT.BELIST_UNLOADSTART:
          for (const child of this.effectChildren)
          {
            const entity = BeClasses.DynamicCast(child, EveEntity);
            if (registry && entity) entity.UnRegister(registry);
            child.SetOwner(null);
          }
          break;
        default:
          break;
      }
      return;
    }

    if (list === this.lights)
    {
      const registry = this.GetComponentRegistry();
      if (!registry) return;
      if (masked === BLUELISTEVENT.BELIST_UNLOADSTART || (masked === BLUELISTEVENT.BELIST_REMOVED && this.lights.length === 0))
      {
        registry.UnRegisterComponent(EveComponentType.LightOwner, this);
      }
      else if (masked === BLUELISTEVENT.BELIST_INSERTED && this.lights.length === 1)
      {
        registry.RegisterComponent(EveComponentType.LightOwner, this);
      }
    }
  }

  /**
   * Adds authored lights using the effect's composed placement and average scale.
   *
   * @adapted The light manager is an injected engine-owned capability.
   * @carbon
   * @param {Tr2LightManager} lightManager The light manager that receives the lights.
   */
  GetLights(lightManager)
  {
    if (!this.display) return;
    const transform = this._lastUpdateMatrix;
    const scale = (
      Math.sqrt(transform[0] * transform[0] + transform[1] * transform[1] + transform[2] * transform[2]) +
      Math.sqrt(transform[4] * transform[4] + transform[5] * transform[5] + transform[6] * transform[6]) +
      Math.sqrt(transform[8] * transform[8] + transform[9] * transform[9] + transform[10] * transform[10])
    ) / 3;
    for (const light of this.lights) light.AddLight(lightManager, transform, scale);
  }

  /**
   * Adds an authored light.
   *
   * @implemented
   * @carbon
   * @param {Tr2Light} light The light to append.
   * @returns {Tr2Light} The light.
   */
  AddLight(light)
  {
    this.lights.Append(light);
    return light;
  }

  /**
   * Removes all authored lights.
   *
   * @implemented
   * @carbon
   */
  ClearLights()
  {
    this.lights.Clear();
  }

  /**
   * Carbon EveEffectRoot2::GetPerObjectStructs (cpp:463-478): zeroes both
   * records, then sets activation strength and bounding-sphere radius to 1. An
   * effect root carries no hull values of its own, so a child parented to one
   * inherits neutral data rather than nothing.
   *
   * @implemented
   * @param {RawData} vsData Receives the vertex-stage per-object data.
   * @param {RawData} psData Receives the pixel-stage per-object data.
   * @carbon
   */
  GetPerObjectStructs(vsData, psData)
  {
    vsData.Zero();
    psData.Zero();
    vsData.Set("shipData", EveEffectRoot2._neutralShipData);
    psData.Set("shipData", EveEffectRoot2._neutralShipData);
  }

  /**
   * Registers this root as a secondary light source (EveEffectRoot2.cpp:520-528).
   * Carbon hands the manager pointers it reads live; the translation here is
   * one live view of the world transform (_GetWorldTranslation), and the same
   * view is what unregistering matches by identity - a fresh subarray per call
   * never matched, so a removed root was never unregistered.
   *
   * @adapted Carbon passes the radius as a pointer the manager reads live;
   *   a getter supplies the current value at every source refresh.
   * @param {import("../../core/lighting/Tr2ShLightingManager.js").Tr2ShLightingManager} manager The scene's manager.
   * @returns {boolean} Whether the manager registered it.
   * @carbon
   */
  RegisterSecondaryLightSource(manager)
  {
    return manager.RegisterSecondaryLightSource(
      this._GetWorldTranslation(),
      () => this._secondaryLightingSphereRadiusWorld,
      EveEffectRoot2._noAlbedo,
      this.secondaryLightingEmissiveColor
    );
  }

  /**
   * Unregisters this root as a secondary light source (EveEffectRoot2.cpp:530-533),
   * by the same translation view it registered with.
   *
   * @adapted no raw pointers: a translation view of the world transform is the registration key; returns what the
   *   manager returns, where Carbon returns void.
   * @param {import("../../core/lighting/Tr2ShLightingManager.js").Tr2ShLightingManager} manager The scene's manager.
   * @returns {boolean} Whether the manager removed it.
   * @carbon
   */
  UnregisterSecondaryLightSource(manager)
  {
    return manager.UnregisterSecondaryLightSource(this._GetWorldTranslation());
  }

  /**
   * The live translation view of the world transform - Carbon's
   * `&m_worldTransform.GetTranslation()` - made once, after construction, so
   * a subclass's own transform field is the one viewed.
   *
   * @returns {Float32Array} Elements 12-14 of the world transform.
   */
  _GetWorldTranslation()
  {
    this._worldTranslation ??= this._worldTransform.subarray(12, 15);
    return this._worldTranslation;
  }

  /**
   * Plays root and child-owned curve sets.
   *
   * @implemented
   */
  @meta.ui({
    icon: "timeline/play.png",
    favorite: true
  })
  Start()
  {
    for (const curveSet of this.curveSets) curveSet.Play();
    for (const child of this.effectChildren)
    {
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.PlayAllCurveSets();
    }
  }

  /**
   * Stops root and child-owned curve sets.
   *
   * @implemented
   */
  @meta.ui({
    icon: "timeline/stop.png",
    favorite: true
  })
  Stop()
  {
    for (const curveSet of this.curveSets) curveSet.Stop();
    for (const child of this.effectChildren)
    {
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.StopAllCurveSets();
    }
  }

  /**
   * Effect roots have no damage locators.
   *
   * @implemented
   * @carbon
   * @returns {number} Always 0.
   */
  GetDamageLocatorCount()
  {
    return 0;
  }

  /**
   * Returns the detached root translation as the sole target point.
   *
   * @adapted CarbonEngineJS uses output parameters last and returns the targetable validity
   *   flag.
   * @carbon
   * @param {number} _index Unused.
   * @param {boolean} _inWorldSpace Unused.
   * @param {vec3} out Receives the root's world translation.
   * @returns {boolean} Always true.
   */
  GetDamageLocatorPosition(_index, _inWorldSpace, out)
  {
    vec3.set(out, this._worldTransform[12], this._worldTransform[13], this._worldTransform[14]);
    return true;
  }

  /**
   * Returns Carbon's constant +Y target direction.
   *
   * @adapted CarbonEngineJS uses output parameters last and returns the targetable validity
   *   flag.
   * @carbon
   * @param {number} _index Unused.
   * @param {boolean} _inWorldSpace Unused.
   * @param {vec3} out Receives (0, 1, 0).
   * @returns {boolean} Always true.
   */
  GetDamageLocatorDirection(_index, _inWorldSpace, out)
  {
    vec3.set(out, 0, 1, 0);
    return true;
  }

  /**
   * Tests whether a projectile has reached the root target point.
   *
   * @adapted CarbonEngineJS uses an out-last signature for output parameters.
   * @carbon
   * @param {number} locator The damage locator index.
   * @param {vec3} _posPrev Unused.
   * @param {vec3} posNow The projectile's current position.
   * @param {number} epsilon The squared distance that counts as a hit.
   * @param {vec3} out Receives the target point.
   * @returns {boolean} True when posNow is within epsilon of the target point.
   */
  GetImpactPosition(locator, _posPrev, posNow, epsilon, out)
  {
    this.GetDamageLocatorPosition(locator, true, out);
    return vec3.squaredDistance(posNow, out) < Number(epsilon);
  }

  /**
   * Effect roots never use shield impact geometry.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always false.
   */
  HasImpactConfigurationShield()
  {
    return false;
  }

  /**
   * Effect roots use their only target point.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position Unused.
   * @returns {number} Always 0.
   */
  GetClosestDamageLocatorIndex(_position)
  {
    return 0;
  }

  /**
   * Effect roots use their only target point.
   *
   * @implemented
   * @carbon
   * @param {vec3} _position Unused.
   * @returns {number} Always 0.
   */
  GetGoodDamageLocatorIndex(_position)
  {
    return 0;
  }

  /**
   * Returns the authored target radius.
   *
   * @implemented
   * @carbon
   * @returns {number} The bounding-sphere radius.
   */
  GetRadius()
  {
    return this._boundingSphere[3];
  }

  /**
   * Effect roots do not create attached impact overlays.
   *
   * @implemented
   * @carbon
   * @param {number} _damageLocatorIndex Unused.
   * @param {vec3} _direction Unused.
   * @param {number} _lifeTime Unused.
   * @param {number} _size Unused.
   * @returns {number} Always -1.
   */
  CreateImpact(_damageLocatorIndex, _direction, _lifeTime, _size)
  {
    return -1;
  }

  /**
   * Effect roots do not update attached impact overlays.
   *
   * @implemented
   * @carbon
   * @param {vec3} _out Unused.
   * @param {vec3} _direction Unused.
   * @param {number} _impactIndex Unused.
   * @returns {boolean} Always false.
   */
  UpdateImpact(_out, _direction, _impactIndex)
  {
    return false;
  }

  /**
   * Returns the detached root world position.
   *
   * @adapted CarbonEngineJS returns the caller-owned output vector.
   * @carbon
   * @param {vec3} out Receives the world position.
   * @returns {vec3} out
   */
  GetWorldPosition(out)
  {
    return vec3.set(out, this._worldTransform[12], this._worldTransform[13], this._worldTransform[14]);
  }

  /**
   * Returns the authored local rotation composed with the detached root rotation.
   *
   * @adapted CarbonEngineJS returns the caller-owned output quaternion.
   * @carbon
   * @param {quat} out Receives the world rotation.
   * @returns {quat} out
   */
  GetWorldRotation(out)
  {
    mat4.getRotation(EveEffectRoot2._worldRotation, this._worldTransform);
    // Carbon (row-vector): m_rotation * RotationQuaternion(world) - local first.
    quat.multiply(out, EveEffectRoot2._worldRotation, this.rotation);
    return quat.normalize(out, out);
  }

  /**
   * Computes a miss point just outside the root's spherical silhouette.
   *
   * @implemented
   * @carbon
   * @param {vec3} hit The hit position.
   * @param {vec3} source The firing position.
   * @param {vec3} out Receives the miss position.
   * @returns {vec3} out
   */
  GetMissPosition(hit, source, out)
  {
    this.GetDamageLocatorPosition(-1, true, out);
    if (!hit || !source) return out;
    vec3.subtract(EveEffectRoot2._missOffset, hit, out);
    vec3.subtract(EveEffectRoot2._missDirection, hit, source);
    const directionLength = vec3.length(EveEffectRoot2._missDirection);
    if (directionLength) vec3.scale(EveEffectRoot2._missDirection, EveEffectRoot2._missDirection, 1 / directionLength);
    vec3.scaleAndAdd(
      EveEffectRoot2._missOffset,
      EveEffectRoot2._missOffset,
      EveEffectRoot2._missDirection,
      -vec3.dot(EveEffectRoot2._missDirection, EveEffectRoot2._missOffset)
    );
    const offsetLength = vec3.length(EveEffectRoot2._missOffset);
    if (offsetLength) vec3.scale(EveEffectRoot2._missOffset, EveEffectRoot2._missOffset, 1 / offsetLength);
    return vec3.scaleAndAdd(out, out, EveEffectRoot2._missOffset, this._boundingSphere[3] * 1.125);
  }

  /**
   * Returns the owned effect-child list.
   *
   * @implemented
   * @carbon
   * @returns {BlueList} The effect children.
   */
  GetChildren()
  {
    return this.effectChildren;
  }

  /**
   * Decomposes a matrix into the authored local SRT fields (EveEffectRoot2.cpp:723-726).
   *
   * @implemented
   * @carbon
   * @param {mat4} transform The matrix to decompose.
   */
  SetTransform(transform)
  {
    mat4.decomposeMirrorAware(transform, this.rotation, this.translation, this.scaling);
  }

  /**
   * Plays matching root and child curve sets.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @param {string} rangeName The time range to play; empty plays the whole set.
   */
  PlayCurveSet(name, rangeName = "")
  {
    const target = String(name ?? "");
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() !== target) continue;
      if (rangeName) curveSet.PlayTimeRange(rangeName);
      else
      {
        curveSet.ResetTimeRange();
        curveSet.Play();
      }
    }
    for (const child of this.effectChildren)
    {
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.PlayCurveSet(target, rangeName);
    }
  }

  /**
   * Stops matching root and child curve sets.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   */
  StopCurveSet(name)
  {
    const target = String(name ?? "");
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() === target) curveSet.Stop();
    }
    for (const child of this.effectChildren)
    {
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.StopCurveSet(target);
    }
  }

  /**
   * Samples matching root and child curve sets at an explicit time.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @param {number} time The time to sample at.
   */
  UpdateCurveSet(name, time)
  {
    const target = String(name ?? "");
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() === target) curveSet.Update__RealTimeSimTime(time, time);
    }
    for (const child of this.effectChildren)
    {
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) owner.UpdateCurveSet(target, time);
    }
  }

  /**
   * Returns the maximum duration of matching root and child curve sets.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @returns {number} The longest duration; 0 when nothing matches.
   */
  GetCurveSetDuration(name)
  {
    const target = String(name ?? "");
    let duration = 0;
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() === target)
      {
        duration = Math.max(duration, curveSet.GetMaxCurveDuration());
      }
    }
    for (const child of this.effectChildren)
    {
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) duration = Math.max(duration, owner.GetCurveSetDuration(target));
    }
    return duration;
  }

  /**
   * Returns the maximum named range duration in matching root and child sets.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name.
   * @param {string} rangeName The time range name.
   * @returns {number} The longest range duration; 0 when nothing matches.
   */
  GetRangeDuration(name, rangeName)
  {
    const target = String(name ?? "");
    let duration = 0;
    for (const curveSet of this.curveSets)
    {
      if (curveSet.GetName() === target)
      {
        duration = Math.max(duration, curveSet.GetRangeDuration(rangeName));
      }
    }
    for (const child of this.effectChildren)
    {
      const owner = BeClasses.DynamicCast(child, ITr2CurveSetOwner);
      if (owner) duration = Math.max(duration, owner.GetRangeDuration(target, rangeName));
    }
    return duration;
  }

  /**
   * Carbon EveEffectRoot2::GetDebugOptions (EveEffectRoot2.cpp:830-847): its
   * own two options, then every observer's, then those of each effect child
   * that is debug-renderable.
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Bounding Sphere");
    options.add("Lights");

    for (const observer of this.observers)
    {
      observer.GetDebugOptions(options);
    }

    for (const child of this.effectChildren)
    {
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable) renderable.GetDebugOptions(options);
    }
  }

  /**
   * Carbon EveEffectRoot2::RenderDebugInfo (EveEffectRoot2.cpp:850-877): the
   * bounding sphere, every debug-renderable effect child, the lights in world
   * space, then every observer.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (renderer.HasOption(this, "Bounding Sphere"))
    {
      renderer.DrawSphere__CenterRadius(
        Tr2DebugObjectReference.create__Object(this),
        this.boundingSphereCenter,
        this.GetBoundingSphereRadius(),
        8,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xffff00ff));
    }

    for (const child of this.effectChildren)
    {
      const renderable = BeClasses.DynamicCast(child, ITr2DebugRenderable);
      if (renderable) renderable.RenderDebugInfo(renderer);
    }

    if (renderer.HasOption(this, "Lights"))
    {
      for (const light of this.lights)
      {
        light.RenderDebugInfo(renderer, this._worldTransform);
      }
    }

    for (const observer of this.observers)
    {
      observer.RenderDebugInfo(renderer);
    }
  }

  /**
   * Stores and propagates a controller variable to current and future members.
   *
   * @implemented
   * @param {string} name The variable name.
   * @param {number} value The variable value.
   */
  SetControllerVariable(name, value)
  {
    const key = String(name ?? "");
    const next = Number(value);
    this._controllerVariables.set(key, next);
    for (const controller of this.controllers) controller.SetVariable(key, next);
    for (const child of this.effectChildren) child.SetControllerVariable(key, next);
  }

  /**
   * Propagates an event to controllers and effect children.
   *
   * @implemented
   * @param {string} name The event name.
   */
  HandleControllerEvent(name)
  {
    const eventName = String(name ?? "");
    for (const controller of this.controllers) controller.HandleEvent(eventName);
    for (const child of this.effectChildren) child.HandleControllerEvent(eventName);
  }

  /**
   * Starts controllers on the root and its effect children.
   *
   * @implemented
   */
  StartControllers()
  {
    for (const controller of this.controllers) controller.Start();
    for (const child of this.effectChildren) child.StartControllers();
  }

  /**
   * Finds a named direct effect child.
   *
   * @implemented
   * @carbon
   * @param {string} name The child name.
   * @returns {EveSpaceObjectChild|null} The first child with that name, or null.
   */
  GetEffectChildByName(name)
  {
    const target = String(name ?? "");
    for (const child of this.effectChildren)
    {
      if (child.GetName() === target) return child;
    }
    return null;
  }

  /**
   * Carbon EveEffectRoot2::AddToEffectChildrenList (cpp:941-951): the INSERTED event
   * does the rest of the set-up.
   *
   * @adapted returns the child.
   * @carbon
   * @param {EveSpaceObjectChild} child The child to append.
   * @returns {EveSpaceObjectChild} The child.
   */
  AddToEffectChildrenList(child)
  {
    if (this.IsInRegistry() && this.display)
    {
      const entity = BeClasses.DynamicCast(child, EveEntity);
      if (entity) entity.Register(this.GetComponentRegistry());
    }

    this.effectChildren.Append(child);
    return child;
  }

  /**
   * Carbon EveEffectRoot2::RemoveFromEffectChildrenList (cpp:954-968).
   *
   * @adapted returns whether the child was in the list.
   * @carbon
   * @param {EveSpaceObjectChild} child The child to remove.
   * @returns {boolean} False when the child is not in the list; otherwise true.
   */
  RemoveFromEffectChildrenList(child)
  {
    const index = this.effectChildren.indexOf(child);
    if (index === -1) return false;

    if (this.IsInRegistry())
    {
      const entity = BeClasses.DynamicCast(child, EveEntity);
      if (entity) entity.UnRegister(this.GetComponentRegistry());
    }

    this.effectChildren.Remove(index);
    return true;
  }

  /**
   * Applies a shader option to every effect child.
   *
   * @implemented
   * @carbon
   * @param {string} name The shader option name.
   * @param {string} value The shader option value.
   */
  SetShaderOption(name, value)
  {
    for (const child of this.effectChildren) child.SetShaderOption(name, value);
  }

  /**
   * Finds a named observer or child-owned sound emitter.
   *
   * @implemented
   * @carbon
   * @param {string} name The emitter name.
   * @returns {*} The emitter, or null.
   */
  FindSoundEmitter(name)
  {
    const target = String(name ?? "");
    for (const observer of this.observers)
    {
      if (observer.name === target)
      {
        return observer.GetObserver();
      }
    }
    for (const child of this.effectChildren)
    {
      const owner = BeClasses.DynamicCast(child, ITr2SoundEmitterOwner);
      if (owner)
      {
        const emitter = owner.FindSoundEmitter(target);
        if (emitter) return emitter;
      }
    }
    return null;
  }

  /**
   * Adds a placement observer.
   *
   * @implemented
   * @carbon
   * @param {TriObserverLocal} observer The observer to append.
   * @returns {TriObserverLocal} The observer.
   */
  AddObserver(observer)
  {
    this.observers.push(observer);
    return observer;
  }

  /**
   * Carbon EveEffectRoot2::OnModified (EveEffectRoot2.cpp:76-87): a display
   * change re-registers with the scene component registry; a mute change
   * pushes the new state to effect children and observers. Carbon's SetMute
   * ignores its argument and reads m_mute (cpp:1010-1020), so the written value
   * is passed here.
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
    else if (IsMatch(value, "mute"))
    {
      this.SetMute(this.mute);
    }
    return true;
  }

  /**
   * Applies the mute state to effect children and placement observers.
   *
   * @adapted The explicit setter replaces Carbon's Blue field-notify callback.
   * @carbon
   * @param {boolean} isMute Whether sound is muted.
   */
  SetMute(isMute)
  {
    this.mute = !!isMute;
    for (const child of this.effectChildren) child.SetMute(this.mute);
    for (const observer of this.observers) observer.SetMute(this.mute);
  }

  /**
   * Freezes every child at Carbon's high-detail LOD.
   *
   * @implemented
   */
  FreezeHighDetailMesh()
  {
    this.lodLevel = Tr2Lod.TR2_LOD_HIGH;
    this._changeLOD = false;
    for (const child of this.effectChildren) child.ChangeLOD(this.lodLevel);
  }

  /**
   * Propagates a procedural-container variable to every effect child.
   *
   * @implemented
   * @param {string} name The variable name.
   * @param {number} value The variable value.
   */
  SetProceduralContainerVariable(name, value)
  {
    for (const child of this.effectChildren) child.SetProceduralContainerVariable(name, value);
  }

  /**
   * Resets a pass's scratch to a fresh construction, standing in for Carbon's stack
   * `EveChildUpdateParams params;` (cpp:217, 265), then fills it as Carbon does: this root as the
   * space-object parent, its display state, a copy of the current root matrix and its translation
   * curve as the ball position (cpp:218-224, 266-273).
   *
   * @param {EveChildUpdateParams} params This instance's scratch for the pass, overwritten.
   * @returns {EveChildUpdateParams} The same params, filled.
   */
  _FillChildUpdateParams(params)
  {
    params.Copy(EveEffectRoot2._freshParams);
    params.spaceObjectParent = this;
    params.isVisible = this.display;
    mat4.copy(params.localToWorldTransform, this._lastUpdateMatrix);
    params.ballPosition = this.translationCurve;
    return params;
  }

  /**
   * Replays every stored controller variable onto a newly added controller or
   * effect child through the named setter, so late additions start with the same
   * state. The typed receiver must provide its setter.
   * Source: trinity/trinity/Eve/EveEffectRoot2.cpp:94-102,122-132,880-897
   *
   * @param {object} target The controller or effect child that receives the variables.
   * @param {Map<string, number>} variables The stored variables.
   * @param {string} methodName The setter to call on target.
   */
  static _ApplyControllerVariables(target, variables, methodName)
  {
    for (const [name, value] of variables) target[methodName](name, value);
  }

  /** Carbon's neutral hull data: full activation, unit bounding radius. */
  static _neutralShipData = [ 0, 1, 0, 1 ];

  /** A never-written EveChildUpdateParams: the fresh construction each pass's scratch is reset to. */
  static _freshParams = new EveChildUpdateParams();
  static _identity = mat4.create();
  static _centerTransform = mat4.create();
  static _bounds = box3.create();
  static _localSphere = vec4.create();
  static _worldSphere = vec4.create();
  static _zero = vec3.create();
  /** @carbon */
  static _translation = vec3.create();
  /** @carbon */
  static _modelTranslation = vec3.create();
  static _missOffset = vec3.create();
  static _missDirection = vec3.create();
  static _identityRotation = quat.create();
  /** @carbon */
  static _rotation = quat.create();
  /** @carbon */
  static _modelRotation = quat.create();
  static _worldRotation = quat.create();
  static _noAlbedo = vec4.create();

  /** Tr2Lod (Tr2LodResource.h:7), the type of lodLevel. */
  static Tr2Lod = Tr2Lod;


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
   * Carbon's default (ITriTargetable.h:23-26): no impact configuration.
   * @returns {number}
   *
   * @implemented
   * @carbon
   * @delegates ITriTargetable#GetImpactConfiguration
   */
  GetImpactConfiguration()
  {
    return ITriTargetable.prototype.GetImpactConfiguration.call(this);
  }

  /**
   * Carbon's default (ITriTargetable.h:32-34) ignores the locator.
   * @param {number} _locator
   *
   * @implemented
   * @carbon
   * @returns {void}
   * @delegates ITriTargetable#SetLastDamageLocatorHit
   */
  SetLastDamageLocatorHit(_locator)
  {
    return ITriTargetable.prototype.SetLastDamageLocatorHit.call(this, _locator);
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
   * Whether this entity currently belongs to a component registry.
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

// EveEffectRoot2_Blue.cpp: native exposure; unported contracts: ITriTargetable, IEveEffectChildrenOwner, IShaderConfigurer, ITr2LightOwner.
