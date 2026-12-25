// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightColorShareGroup.h
import { exposure as be } from "#be";
import { IsMatch, BlueList, BlueClasses } from "#blue";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { INotify } from "#exposure/interfaces/INotify";
import { EveSmartLightBaseGroup } from "./EveSmartLightBaseGroup.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { EveEntity } from "../EveEntity.js";
import { BeClasses } from "#exposure/registry";
import { PlacementDataWithIdentifier } from "../PlacementDataWithIdentifier.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { BLUELISTEVENT } from "#consts/blue";
import { IEveSmartLightGroup } from "./IEveSmartLightGroup.js";

/** A smart-light group that computes one shared faction-aware colour, applies it to its child light groups, and fans out their per-frame updates. */
@be.define({
  name: "EveSmartLightColorShareGroup",
  // EveSmartLightColorShareGroup.h:13-16: the C++ base list, in Carbon's order.
  inherit: [ EveSmartLightBaseGroup, INotify, EveEntity ],
  // EveSmartLightColorShareGroup_Blue.cpp:11-23, in Carbon's order.
  interfaces: [ EveSmartLightBaseGroup, INotify, IListNotify, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "lightGroups", be.READ | be.PERSIST | be.NOTIFY ]
  ],
  chainTo: EveSmartLightBaseGroup
})
@meta.ui({
  icon: "folder-gear",
  iconColor: [ 118, 205, 255 ]
})
export class EveSmartLightColorShareGroup extends EveSmartLightBaseGroup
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

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_lightGroups (PIEveSmartLightGroupVector) [READ, PERSIST, NOTIFY] */


  @type.list("IEveSmartLightGroup")
  lightGroups = new BlueList();

  /**
   * Carbon EveSmartLightColorShareGroup constructor (cpp:9-15). Its body
   * repeats the base's attribute-modifier notify (cpp:13) before wiring the
   * light groups (cpp:14).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.attributeModifiers.SetNotify(this);
    this.lightGroups.SetNotify(this);
  }

  /**
   * display edits re-register the shared groups (EveSmartLightColorShareGroup.cpp:17-24).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; only "display" re-registers.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "display")) this.ReRegister();
    return true;
  }

  /**
   * Inserted attribute modifiers and light groups inherit the current color
   * set; inserted light groups register while this entity is registered
   * (EveSmartLightColorShareGroup.cpp:26-82).
   *
   * @implemented
   * @carbon
   * @param {number} event The list event, a BLUELISTEVENT value with its flags.
   * @param {number} _key The index of the changed entry; unused.
   * @param {number} _key2 The second index of a swap or move; unused.
   * @param {*} value The inserted or removed attribute modifier or light group.
   * @param {BlueList} list The list that changed: the attribute modifiers or the light groups.
   */
  OnListModified(event, _key, _key2, value, list)
  {
    const maskedEvent = Number(event) & BLUELISTEVENT.BELIST_EVENTMASK;
    if (
      Number(event) === BLUELISTEVENT.BELIST_INSERTED &&
      this._parentColorSet &&
      value &&
      (list === this.attributeModifiers || list === this.lightGroups)
    )
    {
      value.SetInheritProperties(this._parentColorSet);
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
   * Registers the shared groups while displayed (EveSmartLightColorShareGroup.cpp:84-97).
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.display)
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
   * Unregisters the shared groups (EveSmartLightColorShareGroup.cpp:99-112).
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
   * Quad fan-out, gated on display (EveSmartLightColorShareGroup.cpp:114-125).
   *
   * @implemented
   * @carbon
   * @param {Array<PlacementDataWithIdentifier>} placements The distribution placements, handed to every light group.
   * @param {number} size The number of placements.
   * @param {TriFrustum} frustum The frustum handed to every light group.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer handed to every light group.
   */
  AddQuadsToQuadRenderer(placements, size, frustum, quadRenderer)
  {
    if (!this.display)
    {
      return;
    }

    for (let i = 0; i < this.lightGroups.length; i++)
    {
      const group = this.lightGroups[i];
      group.AddQuadsToQuadRenderer(placements, size, frustum, quadRenderer);
    }
  }

  /**
   * Renderable fan-out, gated on display (EveSmartLightColorShareGroup.cpp:127-138).
   *
   * @implemented
   * @carbon
   * @param {Array} renderables Receives the light groups' renderables.
   * @returns {Array} `renderables`.
   */
  GetRenderables(renderables)
  {
    if (!this.display)
    {
      return renderables;
    }

    for (let i = 0; i < this.lightGroups.length; i++)
    {
      const group = this.lightGroups[i];
      group.GetRenderables(renderables);
    }
    return renderables;
  }

  /**
   * Updates the shared groups, then the group's own attribute modifiers with
   * full strength (EveSmartLightColorShareGroup.cpp:140-151).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the light groups and the attribute modifiers.
   * @param {EveChildUpdateParams} params Passed to the light groups and the attribute modifiers.
   * @param {IEveDistributionMethod} distribution Passed to the light groups.
   */
  UpdateSyncronous__Distribution(updateContext, params, distribution)
  {
    for (let i = 0; i < this.lightGroups.length; i++)
    {
      const group = this.lightGroups[i];
      group.UpdateSyncronous__Distribution(updateContext, params, distribution);
    }

    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.UpdateSyncronous(updateContext, params, 1);
    }
  }

  /**
   * Runs the shared attribute modifiers once over the group color (default
   * placement key, up direction), then pushes the shared color into every
   * child group before their asynchronous update
   * (EveSmartLightColorShareGroup.cpp:153-168).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the light groups.
   * @param {EveChildUpdateParams} params Supplies the activation strength and is passed to the light groups.
   * @param {IEveDistributionMethod} distribution Passed to the light groups.
   */
  UpdateAsyncronous__Distribution(updateContext, params, distribution)
  {
    const statics = EveSmartLightColorShareGroup;
    const groupColor = this.GetGroupColor();
    const colorValues = statics._colorValues;
    vec3.set(colorValues, groupColor[0], groupColor[1], groupColor[2]);

    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.ProcessAttributeModifier(
        colorValues,
        statics._defaultPlacement,
        statics._defaultPlacement.initialTranslation,
        statics._up,
        params.activationStrength
      );
    }
    const sharedColor = statics._sharedColor;
    vec4.set(sharedColor, colorValues[0], colorValues[1], colorValues[2], this.customColor[3]);

    for (let i = 0; i < this.lightGroups.length; i++)
    {
      const group = this.lightGroups[i];
      group.SetColor(sharedColor);
      group.UpdateAsyncronous__Distribution(updateContext, params, distribution);
    }
  }

  /**
   * Fans a controller variable to the group's own modifiers, then to the
   * shared groups (EveSmartLightColorShareGroup.cpp:170-178).
   *
   * @implemented
   * @carbon
   * @param {string} name The controller variable name.
   * @param {number} value The value handed to the modifiers and the light groups.
   */
  SetControllerVariable(name, value)
  {
    EveSmartLightBaseGroup.prototype.SetControllerVariable.call(this, name, value);

    for (const group of this.lightGroups)
    {
      group.SetControllerVariable(name, value);
    }
  }

  /**
   * Stores the inherited color set and fans it out to the modifiers and shared
   * groups; a null set is ignored entirely
   * (EveSmartLightColorShareGroup.cpp:180-190).
   *
   * @implemented
   * @carbon
   * @param {Array<vec4>|null} colorSet The inherited faction colour set; null is ignored.
   */
  SetInheritProperties(colorSet)
  {
    if (colorSet)
    {
      EveSmartLightBaseGroup.prototype.SetInheritProperties.call(this, colorSet);
      for (const group of this.lightGroups)
      {
        group.SetInheritProperties(colorSet);
      }
    }
  }

  /**
   * Effect-registration fan-out (EveSmartLightColorShareGroup.cpp:192-198).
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
   * Carbon debug-render fan-out, gated by this group's display flag.
   *
   * @implemented
   * @carbon
   * @param {ITr2DebugRenderer2} renderer The debug renderer handed to every light group.
   * @param {Array<PlacementDataWithIdentifier>} placements The distribution placements.
   * @param {number} size The number of placements.
   */
  RenderDebugInfo(renderer, placements, size)
  {
    if (!this.display)
    {
      return;
    }
    for (const group of this.lightGroups)
    {
      group.RenderDebugInfo(renderer, placements, size);
    }
  }

  /**
   * Visibility fan-out (EveSmartLightColorShareGroup.cpp:213-219).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the light groups.
   * @param {mat4} parentTransform Passed to the light groups.
   * @param {number} parentLod The parent Tr2Lod, passed to the light groups.
   */
  UpdateVisibility(updateContext, parentTransform, parentLod)
  {
    for (let i = 0; i < this.lightGroups.length; i++)
    {
      const group = this.lightGroups[i];
      group.UpdateVisibility(updateContext, parentTransform, parentLod);
    }
  }

  // s_PlacementDataWithIdentifierDefaultKey (EveSmartLightColorShareGroup.cpp:7).
  static _defaultPlacement = new PlacementDataWithIdentifier();

  static _up = vec3.fromValues(0, 1, 0);

  static _colorValues = vec3.create();

  static _sharedColor = vec4.create();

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

// EveSmartLightColorShareGroup_Blue.cpp: native exposure.
