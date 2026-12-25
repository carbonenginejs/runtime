// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightPointLight.h
import { exposure as be } from "#be";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { EveSmartLightBaseGroup } from "./EveSmartLightBaseGroup.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { IsMatch, blue } from "#blue";
import { EveEntity } from "../EveEntity.js";
import { num } from "#math/num";
import { color } from "#math/color";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { ITr2LightOwner } from "../lights/ITr2LightOwner.js";
import { Tr2Light } from "../lights/Tr2Light.js";
import { ReleaseLightRecord } from "../lights/lightConversion.js";
import { EveComponentType } from "../EntityComponents.js";
import { EnumFilter } from "../../core/EnumFilter.js";
import { LightData } from "../lights/LightData.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../blue/interfaces/Tr2DebugObjectReference.js";

/** A smart-light group member that places faction-colour-aware point or spot lights at each distribution placement and submits them to the light manager. */
@be.define({
  name: "EveSmartLightPointLight",
  // EveSmartLightPointLight.h:14-19: the C++ base list, in Carbon's order.
  inherit: [ EveSmartLightBaseGroup, IInitialize, INotify, ITr2LightOwner, EveEntity ],
  // EveSmartLightPointLight_Blue.cpp:12-40, in Carbon's order.
  interfaces: [ EveSmartLightBaseGroup, IInitialize, INotify, IListNotify, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "flags", be.READWRITE | be.PERSIST, "trinity.Tr2LightFlags" ],
    [ be.ATTR_CHOOSER, "lightingQuality", be.READWRITE | be.PERSIST, "trinity.LightingQualityFilter" ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "innerRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightProfilePath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lightProfile", be.READ ],
    [ be.ATTR, "staticOffsetTranslation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticOffsetRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaleBrightness", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveSmartLightBaseGroup
})
@meta.ui({
  icon: "brightness"
})
export class EveSmartLightPointLight extends EveSmartLightBaseGroup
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

  /**
   * m_lightGroupData (LightData), held by value
   * (EveSmartLightPointLight.h:42).
   *
   * @carbon
   */
  _lightGroupData = new LightData();

  // Carbon maps these rows into the embedded LightData m_lightGroupData
  // (EveSmartLightPointLight.h:42). Each is an attribute over that path, as
  // Tr2SkinnedObject's m_lod rows are: the accessors only read and write the
  // record.

  /**
   * m_lightGroupData.flags (uint16_t) [READWRITE, PERSIST], with Tr2LightFlagChooser and no ENUM bit (EveSmartLightPointLight_Blue.cpp:24).
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightPointLight_Blue.cpp:24); chooser Tr2LightFlagChooser (trinity/trinity/Lights/Tr2Light_Blue.cpp:34).
   *
   * @returns {number} The light flag bits.
   */
  @type.uint16
  get flags()
  {
    return this._lightGroupData.flags;
  }

  /**
   * Writes m_lightGroupData.flags.
   *
   * @param {number} value The light flag bits.
   */
  set flags(value)
  {
    this._lightGroupData.flags = value;
  }

  /**
   * m_lightGroupData.lightingQuality.m_filter (uint8_t) [READWRITE, PERSIST], with LightingQualityFilterChooser and no ENUM bit (EveSmartLightPointLight_Blue.cpp:25): one bit per LightingQuality the lights are active under.
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightPointLight_Blue.cpp:25); chooser LightingQualityFilterChooser (trinity/trinity/Lights/Tr2Light_Blue.cpp:16).
   *
   * @returns {number} The lighting quality filter bits.
   */
  @type.uint8
  get lightingQuality()
  {
    return this._lightGroupData.lightingQuality;
  }

  /**
   * Writes m_lightGroupData.lightingQuality.m_filter.
   *
   * @param {number} value The lighting quality filter bits.
   */
  set lightingQuality(value)
  {
    this._lightGroupData.lightingQuality = value;
  }

  /**
   * m_lightGroupData.radius (float) [READWRITE, PERSIST] (EveSmartLightPointLight_Blue.cpp:27).
   *
   * @returns {number} The radius.
   */
  @type.float32
  get radius()
  {
    return this._lightGroupData.radius;
  }

  /**
   * Writes m_lightGroupData.radius.
   *
   * @param {number} value The radius.
   */
  set radius(value)
  {
    this._lightGroupData.radius = value;
  }

  /**
   * m_lightGroupData.innerRadius (float) [READWRITE, PERSIST] (EveSmartLightPointLight_Blue.cpp:28).
   *
   * @returns {number} The inner radius.
   */
  @type.float32
  get innerRadius()
  {
    return this._lightGroupData.innerRadius;
  }

  /**
   * Writes m_lightGroupData.innerRadius.
   *
   * @param {number} value The inner radius.
   */
  set innerRadius(value)
  {
    this._lightGroupData.innerRadius = value;
  }

  /**
   * m_lightGroupData.brightness (float) [READWRITE, PERSIST] (EveSmartLightPointLight_Blue.cpp:30).
   *
   * @returns {number} The brightness.
   */
  @type.float32
  get brightness()
  {
    return this._lightGroupData.brightness;
  }

  /**
   * Writes m_lightGroupData.brightness.
   *
   * @param {number} value The brightness.
   */
  set brightness(value)
  {
    this._lightGroupData.brightness = value;
  }

  /** m_lightProfile (Tr2LightProfileResPtr) [READ] */
  @type.object.ref("Tr2LightProfileRes")
  @meta.ui({
    hidden: true
  })
  lightProfile = null;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /**
   * m_scaleBrightness (bool) [READWRITE, PERSIST] = g_scaleLightBrightnessByRadiusDefault
   * (EveSmartLightPointLight.h:41; EveSmartLightPointLight.cpp:15; EveSmartLightPointLight_Blue.cpp:38): whether the
   * light manager scales each light's brightness by its radius.
   */
  @type.boolean
  scaleBrightness = Tr2Light.scaleLightBrightnessByRadiusDefault;

  /** m_lightProfilePath (std::wstring) [READWRITE, PERSIST, NOTIFY] */


  @type.wpath("Tr2LightProfileRes")
  @meta.ui({
    widget: "filepath",
    fileFilter: "ies"
  })
  lightProfilePath = "";

  /** m_staticOffsetTranslation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "StaticOffsetFromDistribution"
  })
  staticOffsetTranslation = vec3.create();

  /** m_staticOffsetRotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  @meta.ui({
    group: "StaticOffsetFromDistribution"
  })
  staticOffsetRotation = quat.create();

  /**
   * m_lightType (Tr2Light::LIGHT_TYPE) - POINT_LIGHT here, SPOT_LIGHT on the subclass (EveSmartLightPointLight.cpp:18).
   *
   * @carbon
   */
  lightType = Tr2Light.POINT_LIGHT;

  /**
   * m_activationStrength (float) - captured from the update params (EveSmartLightPointLight.h:49).
   *
   * @carbon
   */
  _activationStrength = 1;

  /**
   * m_worldTransform (Matrix) - captured from the update params (EveSmartLightPointLight.h:45).
   *
   * @carbon
   */
  _worldTransform = mat4.create();

  /**
   * m_distribution (IEveDistributionMethodPtr) - captured from the update pass (EveSmartLightPointLight.h:52).
   *
   * @carbon
   */
  _distribution = null;

  /**
   * Carbon Initialize (EveSmartLightPointLight.cpp:18-27): resolve the profile.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this._ResolveLightProfile();
    return true;
  }

  /**
   * Carbon: Initialize / OnModified (trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightPointLight.cpp:18-40).
   * Shared request body: an empty path clears the profile, otherwise the "lp"
   * request suffix selects the light-profile factory for the original file.
   */
  _ResolveLightProfile()
  {
    if (!this.lightProfilePath)
    {
      this.lightProfile = null;
      return;
    }
    this.lightProfile = blue.resMan.GetResource(this.lightProfilePath, {
      ex: "lp"
    });
  }

  /**
   * A lightProfilePath edit re-resolves the profile
   * (EveSmartLightPointLight.cpp:29-41).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; only "lightProfilePath" is handled.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "lightProfilePath")) this._ResolveLightProfile();
    return true;
  }

  /**
   * Captures the frame state and updates the attribute modifiers with full
   * strength (EveSmartLightPointLight.cpp:43-54).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the attribute modifiers.
   * @param {EveChildUpdateParams} params Supplies the activation strength and local-to-world transform, and is passed to the attribute modifiers.
   * @param {IEveDistributionMethod|null} distribution The distribution whose placements GetLights reads.
   */
  UpdateSyncronous__Distribution(updateContext, params, distribution)
  {
    this._activationStrength = params.activationStrength;
    mat4.copy(this._worldTransform, params.localToWorldTransform);

    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.UpdateSyncronous(updateContext, params, 1);
    }

    this._distribution = distribution ?? null;
  }

  /**
   * Registers this entity as a light owner (EveSmartLightPointLight.cpp:56-63).
   *
   * @adapted Carbon's RegisterComponent<ITr2LightOwner> template is expressed as the
   *   registry's explicit component-name signature (verbatim "LightOwner",
   *   Lights/ITr2LightOwner.h:18).
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      registry.RegisterComponent(EveComponentType.LightOwner, this);
    }
  }

  /**
   * Registers one light per distribution placement with the injected light
   * manager (EveSmartLightPointLight.cpp:68-138), unless the group is hidden,
   * has no distribution, or its lightingQuality filter lacks the manager's
   * lighting quality (cpp:70-77); each light goes with scaleBrightness
   * (cpp:136). The submitted record keeps
   * typed CPU state (float32 color, half-rounded direction, unpacked flags, the
   * LightData and unresolved profile reference); Carbon's Float_16/
   * Vector3_16 values are rounded before submission. Physical storage and profile-index flag packing
   * (GetTextureIndex() + 1 << 4) are renderer/resource-adapter concerns.
   * The record is scratch - the manager must copy, as Carbon's
   * Tr2LightManager::AddLight copies PerLightData by value.
   *
   * @adapted Physical per-light packing (half words, profile-index flag bits) moves to the
   *   renderer backend; Trinity submits the typed CPU record per placement.
   * @carbon
   * @param {Tr2LightManager} lightManager Supplies the lighting quality and receives the lights.
   */
  GetLights(lightManager)
  {
    if (!this.display || !this._distribution)
    {
      return;
    }
    if (!EnumFilter.hasBit(this._lightGroupData.lightingQuality, lightManager.GetLightingQuality()))
    {
      return;
    }

    const placements = this._distribution.GetPlacementData();
    const size = Number(this._distribution.GetNumberOfPlacements());
    const statics = EveSmartLightPointLight;
    const m = this._worldTransform;

    // Carbon: (|X| + |Y| + |Z|) / 3 of the world basis rows - single-matrix
    // reads, no composition (cpp:82-85).
    const scaling = (
      Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) +
      Math.sqrt(m[4] * m[4] + m[5] * m[5] + m[6] * m[6]) +
      Math.sqrt(m[8] * m[8] + m[9] * m[9] + m[10] * m[10])
    ) / 3;
    const groupColor = this.GetGroupColor();
    const record = statics._lightRecord;
    const rotation = statics._rotation;
    const position = statics._position;
    const direction = statics._direction;

    for (let index = 0; index < size; index++)
    {
      const placement = placements[index];

      let perLightScaling = Math.max(placement.initialScale[0], placement.initialScale[1], placement.initialScale[2]);
      perLightScaling *= Math.max(placement.additionalScale[0], placement.additionalScale[1], placement.additionalScale[2]);

      record.radius = this._lightGroupData.radius * scaling * perLightScaling;
      record.innerRadius = num.fromHalfFloat(num.toHalfFloat(Math.fround(Math.fround(this._lightGroupData.innerRadius * scaling) * perLightScaling)));
      record.flags = this._lightGroupData.flags;

      // Carbon (row-vector): initialRotation * additionalRotation - initialRotation first.
      quat.multiply(rotation, placement.additionalRotation, placement.initialRotation);
      vec3.set(position, 0, 0, 0);
      const offset = this.staticOffsetTranslation;
      if (offset[0] !== 0 || offset[1] !== 0 || offset[2] !== 0)
      {
        // TriVectorRotateQuaternion == vec3.transformQuat (q v q* on both sides).
        vec3.transformQuat(position, offset, rotation);
      }

      vec3.add(position, position, placement.initialTranslation);
      vec3.add(position, position, placement.additionalTranslation);
      // TransformCoord == vec3.transformMat4 - identical on the shared layout.
      vec3.transformMat4(position, position, m);
      vec3.copy(record.position, position);

      // Carbon (row-vector): rotation * staticOffsetRotation - rotation first.
      quat.multiply(rotation, this.staticOffsetRotation, rotation);
      vec3.set(direction, 0, 1, 0);
      vec3.transformQuat(direction, direction, rotation);
      vec3.scale(direction, direction, -1);
      // TriVectorRotateMatrix: rotate by the world basis only (no translation).
      statics._TransformNormal(direction, direction, m);
      vec3.normalize(record.direction, direction);
      for (let axis = 0; axis < 3; axis++)
      {
        record.direction[axis] = num.fromHalfFloat(num.toHalfFloat(record.direction[axis]));
      }

      const strength = this._lightGroupData.brightness * this._activationStrength;
      vec3.set(record.color, groupColor[0] * strength, groupColor[1] * strength, groupColor[2] * strength);

      for (const attributeModifier of this.attributeModifiers)
      {
        attributeModifier.ProcessAttributeModifier(record.color, placement, position, direction, this._activationStrength);
      }

      record.outerAngle = 0;
      record.innerAngle = 0;

      if (this.lightType === Tr2Light.SPOT_LIGHT)
      {
        record.outerAngle = num.fromHalfFloat(num.toHalfFloat(Math.cos(Math.fround(Math.fround(Math.fround(2 * Math.PI) * this._lightGroupData.outerAngle) / 360))));
        record.innerAngle = num.fromHalfFloat(num.toHalfFloat(Math.cos(Math.fround(Math.fround(Math.fround(2 * Math.PI) * this._lightGroupData.innerAngle) / 360))));
      }

      record.lightType = this.lightType;
      record.lightData = this._lightGroupData;
      record.lightProfile = this.lightProfile;
      record.owner = this;

      lightManager.AddLight(record, this.scaleBrightness);
      ReleaseLightRecord(record);
    }
  }

  /**
   * Carbon EveSmartLightPointLight::RenderDebugInfo
   * (EveSmartLightPointLight.cpp:133-161): behind the "smartLightSets" option
   * and `display`, two solid spheres per placement, outer then inner radius,
   * in the captured world transform.
   *
   * The sphere centre is the static offset rotated by the placement rotation
   * (initial then additional) plus both placement translations; both radii
   * scale by the product of the largest initial and additional scale
   * components, and the inner radius is rounded through Float_16. The colour
   * is the group colour * brightness at alpha 0.03, zero-fail-selected
   * 1.5x + alpha 0.01.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @param {Array<object>} placements Placement data with identifiers.
   * @param {number} size Number of placements to draw.
   * @carbon
   */
  RenderDebugInfo(renderer, placements, size)
  {
    if (!renderer.HasOption(this, "smartLightSets") || !this.display)
    {
      return;
    }

    const statics = EveSmartLightPointLight;
    const baseColor = color.scale(statics._debugBaseColor, this.GetGroupColor(), this._lightGroupData.brightness);
    baseColor[3] = 0.03;
    const selectedColor = vec4.scaleAndAdd(statics._debugSelectedColor, statics._debugSelectedOffset, baseColor, 1.5);
    const lightTransform = mat4.copy(statics._debugLightTransform, this._worldTransform);

    for (let index = 0; index < size; index++)
    {
      const placement = placements[index];

      // Carbon (row-vector): initialRotation * additionalRotation - initialRotation first.
      const lightRotation = quat.multiply(statics._debugRotation, placement.additionalRotation, placement.initialRotation);
      // Carbon's own spelling of the local (cpp:147).
      const ligtPosition = vec3.transformQuat(statics._debugPosition, this.staticOffsetTranslation, lightRotation);
      vec3.add(ligtPosition, ligtPosition, vec3.add(statics._debugTranslation, placement.initialTranslation, placement.additionalTranslation));

      let perLightScaling = Math.max(placement.initialScale[0], placement.initialScale[1], placement.initialScale[2]);
      perLightScaling = Math.fround(perLightScaling * Math.max(placement.additionalScale[0], placement.additionalScale[1], placement.additionalScale[2]));

      const radius = Math.fround(this._lightGroupData.radius * perLightScaling);
      const innerRadius = num.fromHalfFloat(num.toHalfFloat(Math.fround(this._lightGroupData.innerRadius * perLightScaling)));

      renderer.DrawSphere__TransformCenterRadius(
        Tr2DebugObjectReference.create__Object(this),
        lightTransform,
        ligtPosition,
        radius,
        10,
        ITr2DebugRenderer2.Effect.Solid,
        Tr2DebugColor.create__ColorZFail(selectedColor, baseColor));
      renderer.DrawSphere__TransformCenterRadius(
        Tr2DebugObjectReference.create__Object(this),
        lightTransform,
        ligtPosition,
        innerRadius,
        10,
        ITr2DebugRenderer2.Effect.Solid,
        Tr2DebugColor.create__ColorZFail(selectedColor, baseColor));
    }
  }

  /**
   * TriVectorRotateMatrix (TriMath.cpp:81-94): basis-rows multiply, no translation.
   *
   * @param {vec3} out Receives the rotated direction.
   * @param {vec3} direction The direction to rotate.
   * @param {mat4} matrix The matrix whose basis rotates the direction.
   * @returns {vec3} `out`.
   */
  static _TransformNormal(out, direction, matrix)
  {
    const x = direction[0];
    const y = direction[1];
    const z = direction[2];
    out[0] = matrix[0] * x + matrix[4] * y + matrix[8] * z;
    out[1] = matrix[1] * x + matrix[5] * y + matrix[9] * z;
    out[2] = matrix[2] * x + matrix[6] * y + matrix[10] * z;
    return out;
  }

  static _identity = mat4.create();

  static _rotation = quat.create();

  static _position = vec3.create();

  static _direction = vec3.create();

  // RenderDebugInfo scratch (debug drawing is single-threaded); the spot
  // subclass shares it.
  static _debugBaseColor = color.create();

  static _debugSelectedColor = color.create();

  /** Carbon's `Color( 0.0, 0.0, 0.0, 0.01 )` (EveSmartLightPointLight.cpp:142). */
  static _debugSelectedOffset = color.fromValues(0, 0, 0, 0.01);

  static _debugLightTransform = mat4.create();

  static _debugRotation = quat.create();

  static _debugPosition = vec3.create();

  static _debugTranslation = vec3.create();

  /**
   * Per-light scratch (Tr2LightManager::PerLightData, Tr2LightManager.h:55-85).
   *
   * @adapted A reused static record stands in for Carbon's per-call local;
   *   ReleaseLightRecord clears its object references after each submission
   *   to keep the local's lifetime.
   */
  static _lightRecord = {
    owner: null,
    lightData: null,
    lightProfile: null,
    lightType: Tr2Light.POINT_LIGHT,
    position: vec3.create(),
    direction: vec3.create(),
    color: vec3.create(),
    radius: 0,
    innerRadius: 0,
    flags: 0,
    outerAngle: 0,
    innerAngle: 0,
    projectionPlaneDistance: 0
  };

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

  /**
   * Carbon's empty default (EveEntity.h:49); this class overrides only RegisterComponents.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegisterComponents
   */
  UnRegisterComponents()
  {
    return EveEntity.prototype.UnRegisterComponents.call(this);
  }
}

// EveSmartLightPointLight_Blue.cpp: native exposure.
