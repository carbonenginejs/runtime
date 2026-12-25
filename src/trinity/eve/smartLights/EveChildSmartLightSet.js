// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveChildSmartLightSet.h
import { exposure as be } from "#be";
import { IsMatch, BlueList, BlueClasses } from "#blue";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { INotify } from "#exposure/interfaces/INotify";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { IEveSpaceObjectChild } from "../child/IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "../child/EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { IEveInheritPropertiesOwner } from "../IEveInheritPropertiesOwner.js";
import { EveChildTransform } from "../child/EveChildTransform.js";
import { EveChildInheritProperties } from "../child/EveChildInheritProperties.js";
import { EveEntity } from "../EveEntity.js";
import { BeClasses } from "#exposure/registry";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { BLUELISTEVENT } from "#consts/blue";
import { IEveSmartLightGroup } from "./IEveSmartLightGroup.js";

/** A child that drives a placement distribution and fans its per-frame update, visibility, rendering and registration across a set of smart-light groups. */
@be.define({
  name: "EveChildSmartLightSet",
  // EveChildSmartLightSet.h:17-24: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2DebugRenderable, IEveInheritPropertiesOwner, INotify, IListNotify, EveEntity ],
  // EveChildSmartLightSet_Blue.cpp:10-28, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2DebugRenderable, INotify, IListNotify, IEveInheritPropertiesOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distribution", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightGroups", be.READ | be.PERSIST ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildSmartLightSet extends EveSpaceObjectChild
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

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_distribution (IEveDistributionMethodPtr) [READWRITE, PERSIST] */
  @type.object.ref("IEveDistributionMethod")
  @meta.ui({
    icon: "map-location-dot",
    helpUrl: "https://ccpgames.atlassian.net/wiki/spaces/TTL/pages/1311441160/Distributions"
  })
  distribution = null;

  /** m_lightGroups (PIEveSmartLightGroupVector) [READ, PERSIST] */
  @type.list("IEveSmartLightGroup")
  lightGroups = new BlueList();

  /**
   * m_inheritProperties (EveChildInheritPropertiesPtr) - lazily created, never persisted (EveChildSmartLightSet.h:64).
   *
   * @carbon
   */
  _inheritProperties = null;

  /**
   * Carbon EveChildSmartLightSet constructor (cpp:8-14).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.lightGroups.SetNotify(this);
  }

  /**
   * The smart light set's name.
   *
   * @implemented
   * @returns {string} The set name.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the smart light set's name, coercing the value to a string.
   *
   * @implemented
   * @param {*} name The new name, converted to a string; null or undefined becomes empty.
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Rebuilds the world transform, then updates the distribution and every
   * light group (EveChildSmartLightSet.cpp:63-76).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the distribution and the light groups.
   * @param {EveChildUpdateParams} params Supplies the local-to-world transform and is passed on.
   */
  UpdateSyncronous(updateContext, params)
  {
    this.UpdateTransform(params.localToWorldTransform);

    if (this.distribution)
    {
      this.distribution.UpdateSyncronous(updateContext, params);
    }

    for (let i = 0; i < this.lightGroups.length; i++)
    {
      const group = this.lightGroups[i];
      group.UpdateSyncronous__Distribution(updateContext, params, this.distribution);
    }
  }

  /**
   * Asynchronous fan-out to the distribution and light groups (EveChildSmartLightSet.cpp:78-89).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the distribution and the light groups.
   * @param {EveChildUpdateParams} params Passed to the distribution and the light groups.
   */
  UpdateAsyncronous(updateContext, params)
  {
    if (this.distribution)
    {
      this.distribution.UpdateAsyncronous(updateContext, params);
    }

    for (let i = 0; i < this.lightGroups.length; i++)
    {
      const group = this.lightGroups[i];
      group.UpdateAsyncronous__Distribution(updateContext, params, this.distribution);
    }
  }

  /**
   * Visibility fan-out, gated on the distribution and display (EveChildSmartLightSet.cpp:91-100).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the light groups.
   * @param {mat4} parentTransform Passed to the light groups.
   * @param {number} parentLod The parent Tr2Lod, passed to the light groups.
   */
  UpdateVisibility(updateContext, parentTransform, parentLod)
  {
    if (this.distribution && this.display)
    {
      for (let i = 0; i < this.lightGroups.length; i++)
      {
        const group = this.lightGroups[i];
        group.UpdateVisibility(updateContext, parentTransform, parentLod);
      }
    }
  }

  /**
   * display/distribution edits re-register the entity components
   * (EveChildSmartLightSet.cpp:102-109).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; "display" and "distribution" re-register.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "display") || IsMatch(propertyName, "distribution")) this.ReRegister();
    return true;
  }

  /**
   * Inserted light groups inherit the current color set
   * (EveChildSmartLightSet.cpp:16-61). Carbon's registry (un)wiring of the
   * inserted/removed EveEntity groups is a dynamic list-notify trigger and
   * stays a follow-up (registration is one-shot via
   * EveSpaceScene.ReregisterEntities in this pass).
   *
   * @implemented
   * @carbon
   * @param {number} event The list event, a BLUELISTEVENT value with its flags.
   * @param {number} _key The index of the changed entry; unused.
   * @param {number} _key2 The second index of a swap or move; unused.
   * @param {*} value The inserted or removed light group.
   * @param {BlueList} list The list that changed; only the light group list is handled.
   */
  OnListModified(event, _key, _key2, value, list)
  {
    const maskedEvent = Number(event) & BLUELISTEVENT.BELIST_EVENTMASK;
    if (
      list === this.lightGroups &&
      maskedEvent === BLUELISTEVENT.BELIST_INSERTED &&
      this._inheritProperties &&
      value
    )
    {
      value.SetInheritProperties(this._inheritProperties.GetProperties());
    }

    if (
      list === this.lightGroups &&
      (Number(event) & BLUELISTEVENT.BELIST_LOADING) === 0 &&
      this.IsInRegistry()
    )
    {
      const registry = this.GetComponentRegistry();
      if (maskedEvent === BLUELISTEVENT.BELIST_INSERTED && BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT))
      {
        value.Register(registry);
      }
      else if (maskedEvent === BLUELISTEVENT.BELIST_REMOVED && BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT))
      {
        value.UnRegister(registry);
      }
      else if (maskedEvent === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        for (const group of this.lightGroups)
        {
          if (BeClasses.QueryThisInterface(group, EveEntity, group.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT))
          {
            group.UnRegister(registry);
          }
        }
      }
    }
  }

  /**
   * Carbon EveChildSmartLightSet::RegisterComponents (cpp:111-124):
   * forward-only to the light groups. Gate m_distribution && m_display.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.distribution && this.display)
    {
      for (const group of this.lightGroups)
      {
        if (BeClasses.QueryThisInterface(group, EveEntity, group.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT))
        {
          group.Register(registry);
        }
      }
    }
  }

  /**
   * Carbon EveChildSmartLightSet::UnRegisterComponents (cpp:126-139):
   * forwards to the light groups; no distribution/display re-check.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry)
    {
      for (const group of this.lightGroups)
      {
        if (BeClasses.QueryThisInterface(group, EveEntity, group.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT))
        {
          group.UnRegister(registry);
        }
      }
    }
  }

  /**
   * Renderable fan-out, gated on the distribution and display (EveChildSmartLightSet.cpp:141-150).
   *
   * @implemented
   * @carbon
   * @param {Array} renderables Receives the light groups' renderables.
   * @returns {Array} `renderables`.
   */
  GetRenderables(renderables)
  {
    if (this.distribution && this.display)
    {
      for (let i = 0; i < this.lightGroups.length; i++)
      {
        const group = this.lightGroups[i];
        group.GetRenderables(renderables);
      }
    }
    return renderables;
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildSmartLightSet.cpp:152-155): copies the world transform into out, and returns out.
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
   * Fans a controller variable to the distribution and light groups (EveChildSmartLightSet.cpp:157-168).
   *
   * @implemented
   * @carbon
   * @param {string} name The controller variable name.
   * @param {number} value The value handed to the distribution and the light groups.
   */
  SetControllerVariable(name, value)
  {
    if (this.distribution)
    {
      this.distribution.SetControllerVariable(name, value);
    }

    for (const group of this.lightGroups)
    {
      group.SetControllerVariable(name, value);
    }
  }

  /**
   * Carbon debug-render fan-out for every light group at every placement (EveChildSmartLightSet.cpp:170-179).
   *
   * @implemented
   * @carbon
   * @param {ITr2DebugRenderer2} renderer The debug renderer handed to every light group.
   */
  RenderDebugInfo(renderer)
  {
    if (this.display && this.distribution)
    {
      const placements = this.distribution.GetPlacementData();
      const size = this.distribution.GetNumberOfPlacements();
      for (const group of this.lightGroups)
      {
        group.RenderDebugInfo(renderer, placements, size);
      }
    }
  }

  /**
   * Advertises the smartLightSets debug option (EveChildSmartLightSet.cpp:200-203).
   *
   * @adapted The caller supplies a JavaScript Set for native debug-option strings.
   * @carbon
   * @param {Set<string>} options Receives "smartLightSets".
   */
  GetDebugOptions(options)
  {
    options.add("smartLightSets");
  }

  /**
   * Quad fan-out with the distribution's placement data
   * (EveChildSmartLightSet.cpp:181-190).
   *
   * @implemented
   * @carbon
   * @param {TriFrustum} frustum The frustum handed to every light group.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer handed to every light group.
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (this.display && this.distribution)
    {
      const placements = this.distribution.GetPlacementData();
      const size = Number(this.distribution.GetNumberOfPlacements());
      for (let i = 0; i < this.lightGroups.length; i++)
      {
        const group = this.lightGroups[i];
        group.AddQuadsToQuadRenderer(placements, size, frustum, quadRenderer);
      }
    }
  }

  /**
   * Effect-registration fan-out (EveChildSmartLightSet.cpp:192-198).
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer handed to every light group.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    for (const group of this.lightGroups)
    {
      group.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Lazily creates the property holder, stores the color set, and fans it out
   * to every light group (EveChildSmartLightSet.cpp:205-217).
   *
   * @implemented
   * @carbon
   * @param {Array<vec4>} colorSet The inherited faction colour set.
   */
  SetInheritProperties(colorSet)
  {
    if (!this._inheritProperties)
    {
      this._inheritProperties = new EveChildInheritProperties();
    }
    this._inheritProperties.SetProperties(colorSet);

    for (const group of this.lightGroups)
    {
      group.SetInheritProperties(colorSet);
    }
  }

  static _identity = mat4.create();

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform.
   * EveChildSmartLightSet inherits it unchanged.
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
   * the SRT values when useSRT is set. EveChildSmartLightSet inherits it unchanged.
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
   * sets up. EveChildSmartLightSet inherits it unchanged.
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
   * sets up. EveChildSmartLightSet inherits it unchanged.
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
   * parent's for this frame. EveChildSmartLightSet inherits it unchanged.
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

// EveChildSmartLightSet_Blue.cpp: native exposure.
