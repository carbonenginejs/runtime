// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightColorShareGroup.h
import { exposure as be } from "#be";
import { IsMatch, BlueList } from "#blue";
import { IListNotify } from "../../../blue/exposure/IListNotify.js";
import { INotify } from "../../../blue/exposure/INotify.js";
import { EveSmartLightBaseGroup } from "./EveSmartLightBaseGroup.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { EveEntity } from "../EveEntity.js";
import { resolveGroupColor } from "../../eve/smartLights/EveSmartLightBaseGroup.js";
import { PlacementDataWithIdentifier } from "../PlacementDataWithIdentifier.js";
import { color } from "#math/color";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { BLUELISTEVENT } from "#consts/blue";
import { IEveSmartLightGroupAttributeModifier } from "./attributeModifiers/IEveSmartLightGroupAttributeModifier.js";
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
    [ be.ATTR, "lightGroups", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "factionColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "useFactionColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "attributeModifiers", be.READ | be.PERSIST ],
    [ be.ATTR, "customColor", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveSmartLightBaseGroup
})
export class EveSmartLightColorShareGroup extends EveEntity
{

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_lightGroups (PIEveSmartLightGroupVector) [READ, PERSIST, NOTIFY] */


  @type.list("IEveSmartLightGroup")
  lightGroups = new BlueList(IEveSmartLightGroup);

  // Flattened EveSmartLightBaseGroup secondary base (Carbon multiple
  // inheritance; EveSmartLightBaseGroup_Blue.cpp:15-20 - the wire format of
  // this class carries these fields).

  /** m_selectedColor (int32_t) [READWRITE, PERSIST, NOTIFY, ENUM] (EveSmartLightBaseGroup.h:31) */
  @type.int32
  factionColor = -1;

  /** m_useFactionColor (bool) [READWRITE, PERSIST] (EveSmartLightBaseGroup.h:32) */
  @type.boolean
  useFactionColor = false;

  /** m_attributeModifiers (PIEveSmartLightGroupAttributeModifierVector) [READ, PERSIST] (EveSmartLightBaseGroup.h:29) */
  @type.list("IEveSmartLightGroupAttributeModifier")
  attributeModifiers = new BlueList(IEveSmartLightGroupAttributeModifier);

  /** m_color (Color) [READWRITE, PERSIST] (EveSmartLightBaseGroup.h:30) */
  @type.color
  customColor = color.createLinear();

  /** m_parentColorSet (const Color*) - inherited faction color set, never persisted. */
  _parentColorSet = null;

  /** Caller-owned faction-colour result; never aliases the SOF model. */
  _resolvedGroupColor = color.createLinear();

  /** Last `display` value the settle hook applied (JS-only change detection). */

  /**
   * Carbon EveSmartLightColorShareGroup constructor (cpp:13-14).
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
   * Faction-aware group color (Carbon base EveSmartLightBaseGroup.cpp:43-53).
   *
   * @adapted Carbon inherits EveSmartLightBaseGroup; JS single inheritance flattens the
   *   base-group surface through the shared resolveGroupColor helper.
   */
  GetGroupColor()
  {
    return resolveGroupColor(
      this.customColor,
      this.useFactionColor,
      this.factionColor,
      this._parentColorSet,
      this._resolvedGroupColor
    );
  }

  /**
   * Overwrites the custom color (Carbon base EveSmartLightBaseGroup.cpp:55-58).
   *
   * @adapted Carbon inherits EveSmartLightBaseGroup; JS single inheritance flattens the
   *   base-group surface.
   */
  SetColor(color)
  {
    vec4.copy(this.customColor, color);
  }

  /**
   * display edits re-register the shared groups (EveSmartLightColorShareGroup.cpp:17-24).
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName)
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
      if (maskedEvent === BLUELISTEVENT.BELIST_INSERTED && value instanceof EveEntity)
      {
        value.Register(registry);
      }
      else if (maskedEvent === BLUELISTEVENT.BELIST_REMOVED && value instanceof EveEntity)
      {
        value.UnRegister(registry);
      }
      else if (maskedEvent === BLUELISTEVENT.BELIST_UNLOADSTART)
      {
        for (const group of this.lightGroups)
        {
          if (group instanceof EveEntity)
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
        if (group instanceof EveEntity)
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
        if (group instanceof EveEntity)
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
   */

  AddQuadsToQuadRenderer(placements, size, frustum, quadRenderer)
  {
    if (!this.display)
    {
      return;
    }

    for (const group of this.lightGroups)
    {
      group.AddQuadsToQuadRenderer(placements, size, frustum, quadRenderer);
    }
  }

  /**
   * Renderable fan-out, gated on display (EveSmartLightColorShareGroup.cpp:127-138).
   *
   * @implemented
   * @carbon
   */

  GetRenderables(renderables)
  {
    if (!this.display)
    {
      return renderables;
    }

    for (const group of this.lightGroups)
    {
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
   */

  UpdateSyncronous__Distribution(updateContext, params, distribution)
  {
    for (const group of this.lightGroups)
    {
      group.UpdateSyncronous__Distribution(updateContext, params, distribution);
    }

    for (const attributeModifier of this.attributeModifiers)
    {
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
   */

  UpdateAsyncronous__Distribution(updateContext, params, distribution)
  {
    const statics = EveSmartLightColorShareGroup;
    const groupColor = this.GetGroupColor();
    const colorValues = statics._colorValues;
    vec3.set(colorValues, groupColor[0], groupColor[1], groupColor[2]);

    for (const attributeModifier of this.attributeModifiers)
    {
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

    for (const group of this.lightGroups)
    {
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
   */

  SetControllerVariable(name, value)
  {
    for (const attributeModifier of this.attributeModifiers)
    {
      attributeModifier.SetControllerVariable(name, value);
    }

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
   */

  SetInheritProperties(colorSet)
  {
    if (colorSet)
    {
      this._parentColorSet = colorSet;
      for (const attributeModifier of this.attributeModifiers)
      {
        attributeModifier.SetInheritProperties(colorSet);
      }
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
   */

  UpdateVisibility(updateContext, parentTransform, parentLod)
  {
    for (const group of this.lightGroups)
    {
      group.UpdateVisibility(updateContext, parentTransform, parentLod);
    }
  }

  // s_PlacementDataWithIdentifierDefaultKey (EveSmartLightColorShareGroup.cpp:7).
  static _defaultPlacement = new PlacementDataWithIdentifier();

  static _up = vec3.fromValues(0, 1, 0);

  static _colorValues = vec3.create();

  static _sharedColor = vec4.create();

}

// EveSmartLightColorShareGroup_Blue.cpp: native exposure.
