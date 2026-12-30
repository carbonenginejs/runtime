import { BeClasses } from "#exposure/registry";
import { BlueList, BlueClasses } from "#blue";
// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightMesh.h
import { exposure as be } from "#be";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { IEveShadowCaster } from "../IEveShadowCaster.js";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
//   trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightMesh.cpp
//   trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightMesh_Blue.cpp
import { color } from "#math/color";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { EveChildMesh } from "../child/EveChildMesh.js";
import { EveChildInstanceMeshRenderer } from "../child/EveChildInstanceMeshRenderer.js";
import { PlacementDataWithIdentifier } from "../PlacementDataWithIdentifier.js";
import { EveSmartLightBaseGroup, resolveGroupColor } from "./EveSmartLightBaseGroup.js";
import { IEveSmartLightGroup } from "./IEveSmartLightGroup.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2InstancedMesh } from "../../core/mesh/Tr2InstancedMesh.js";
import { RotationalConstraints } from "../../generated/eve/child/enums.js";
import { BLUELISTEVENT } from "#consts/blue";
import { IEveSmartLightGroupAttributeModifier } from "./attributeModifiers/IEveSmartLightGroupAttributeModifier.js";


/**
 * A smart-light group rendered through the shared instance-mesh CPU stream.
 * Carbon's EveSmartLightBaseGroup secondary base is flattened because
 * JavaScript has single inheritance.
 */
@be.define({
  name: "EveSmartLightMesh",
  // EveSmartLightMesh.h:12-14: the C++ base list, in Carbon's order.
  inherit: [ EveChildInstanceMeshRenderer, EveSmartLightBaseGroup ],
  // EveSmartLightMesh_Blue.cpp:12-43, in Carbon's order.
  interfaces: [ EveChildInstanceMeshRenderer, IEveSmartLightGroup, ITr2Renderable, IInitialize, INotify, IEveShadowCaster ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "mesh", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "castShadows", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "rotationConstraint", be.READWRITE | be.PERSIST | be.ENUM, "trinity.EveChildInstanceMeshRenderer.RotationalConstraints" ],
    [ be.ATTR, "staticOffsetTranslation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticOffsetRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticOffsetScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shaderParamColorName", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useFactionColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "factionColor", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.SOFDataFactionColorChooser.ColorType" ],
    [ be.ATTR, "customColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentScreenSize", be.READ ],
    [ be.ATTR, "attributeModifiers", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "RefreshStaticGeometry", be.WRAP ]
  ]
})
@meta.ui({
  icon: "ufo"
})
export class EveSmartLightMesh extends EveChildInstanceMeshRenderer
{
  /** m_shaderParamColorName (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  @meta.ui({
    group: "ShaderColorOverride"
  })
  shaderParamColorName = "";

  // Flattened EveSmartLightBaseGroup secondary base.

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightMesh_Blue.cpp:35); chooser EveSOFDataFactionColorSetTypeChooser (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData_Blue.cpp:10). */
  @type.int32
  @meta.ui({
    group: "ShaderColorOverride"
  })
  factionColor = -1;

  /** m_useFactionColor (bool) [READWRITE, PERSIST]: the area colour is the faction colour, not `customColor`. */
  @type.boolean
  @meta.ui({
    group: "ShaderColorOverride"
  })
  useFactionColor = false;

  /**
   * m_attributeModifiers (PIEveSmartLightGroupAttributeModifierVector) [READ, PERSIST, NOTIFY]: the group's attribute
   * modifiers.
   */
  @type.list("IEveSmartLightGroupAttributeModifier")
  attributeModifiers = new BlueList();

  /** m_color (Color) [READWRITE, PERSIST]: the area colour when no faction colour is used, linear. */
  @type.color
  @meta.ui({
    group: "ShaderColorOverride",
    srgb: false
  })
  customColor = color.createLinear();

  /**
   * Carbon EveSmartLightMesh constructor (cpp:13, EveSmartLightBaseGroup).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.attributeModifiers.SetNotify(this);
  }

  /**
   * Carbon m_castShadow is exposed under the canonical derived key:
   * MAP_ATTRIBUTE("castShadows", m_castShadow, "", Be::READWRITE | Be::PERSIST)
   * (EveSmartLightMesh_Blue.cpp:25). Ours: the storage is the inherited
   * castShadow member, so the row is an attribute over this accessor pair.
   *
   * @returns {boolean} True when the mesh casts shadows.
   */
  @type.boolean
  get castShadows()
  {
    return this.castShadow;
  }

  /**
   * Updates the inherited runtime flag through Carbon's derived key.
   *
   * @param {boolean} value True to cast shadows.
   */
  set castShadows(value)
  {
    this.castShadow = !!value;
  }

  /** Carbon m_parentColorSet, never persisted. */
  _parentColorSet = null;

  /** Caller-owned faction-colour result; never aliases the SOF model. */
  _resolvedGroupColor = color.createLinear();

  /**
   * Carbon m_lastAreaColor = (0,0,0,1).
   *
   * @carbon
   */
  _lastAreaColor = color.createLinear();

  /**
   * Faction-aware group color from the flattened secondary base.
   *
   * @adapted Carbon multiply-inherits EveSmartLightBaseGroup; JS flattens that base through
   *   its shared resolver.
   * @returns {vec4} The resolved colour, in this mesh's own storage.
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
   * Overwrites the authored custom color.
   *
   * @adapted Carbon multiply-inherits EveSmartLightBaseGroup; JS flattens that base surface.
   * @param {vec4} color The colour copied into customColor.
   */
  SetColor(color)
  {
    vec4.copy(this.customColor, color);
  }

  /**
   * Stores the inherited faction colors and updates every modifier directly.
   *
   * @adapted Carbon multiply-inherits EveSmartLightBaseGroup; JS flattens that base surface.
   * @param {Array<vec4>|null} colorSet The inherited faction colour set; null keeps the stored one, but is still passed to the modifiers.
   */
  SetInheritProperties(colorSet)
  {
    if (colorSet)
    {
      this._parentColorSet = colorSet;
    }
    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.SetInheritProperties(colorSet);
    }
  }

  /**
   * Fans a controller variable out to every modifier.
   *
   * @adapted Carbon multiply-inherits EveSmartLightBaseGroup; JS flattens that base surface.
   * @param {string} name The controller variable name.
   * @param {number} value The value handed to every attribute modifier.
   */
  SetControllerVariable(name, value)
  {
    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
      attributeModifier.SetControllerVariable(name, value);
    }
  }

  /**
   * Newly inserted modifiers receive the current inherited color set.
   *
   * @adapted Receives the Blue list event, inserted value and owning array explicitly; only
   *   an inserted modifier inherits the current colour set.
   * @param {number} event The list event; only an exact BELIST_INSERTED is handled.
   * @param {number} _key The index of the changed entry; unused.
   * @param {number} _key2 The second index of a swap or move; unused.
   * @param {*} value The inserted attribute modifier.
   * @param {BlueList} list The list that changed; only the attribute modifier list is handled.
   */
  OnListModified(event, _key, _key2, value, list)
  {
    if (
      list === this.attributeModifiers &&
      Number(event) === BLUELISTEVENT.BELIST_INSERTED &&
      this._parentColorSet &&
      value
    )
    {
      value.SetInheritProperties(this._parentColorSet);
    }
  }

  /**
   * Carbon's EveChildMesh overload UpdateSyncronous( context, params ): an
   * empty override (EveSmartLightMesh.h:23); the owning EveChildSmartLightSet
   * drives this mesh through UpdateSyncronous__Distribution instead.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   */
  UpdateSyncronous(_updateContext, _params)
  {
  }

  /**
   * Carbon's IEveSmartLightGroup overload UpdateSyncronous( context, params,
   * distribution ) (EveSmartLightMesh.cpp:21); the owning EveChildSmartLightSet
   * supplies the distribution.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the EveChildMesh update.
   * @param {EveChildUpdateParams} params Passed to the EveChildMesh update; its activation strength goes to the attribute modifiers.
   * @param {IEveDistributionMethod} distribution Supplies the placements; nothing more happens without one.
   */
  UpdateSyncronous__Distribution(updateContext, params, distribution)
  {
    EveChildMesh.prototype.UpdateSyncronous.call(this, updateContext, params);
    if (!distribution || !this.display)
    {
      return;
    }

    const entityCount = Number(distribution.GetNumberOfPlacements()) >>> 0;
    const updateCount = this._lastEntityCount !== entityCount;
    this._lastEntityCount = entityCount;
    if (updateCount) this._geometryDirty = true;

    if (entityCount === 0)
    {
      return;
    }

    const placements = distribution.GetPlacementData();
    const color = EveSmartLightMesh._color;
    vec4.scale(color, this.GetGroupColor(), this._GetActivationStrength());

    if (this.attributeModifiers.length)
    {
      const firstPlacement = EveSmartLightMesh._ClonePlacement(placements[0]);
      const firstRotation = EveSmartLightMesh._firstRotation;
      const firstRotationQuaternion = EveSmartLightMesh._firstRotationQuaternion;
      vec3.set(firstRotation, 0, 1, 0);
      // Carbon row-vector: initialRotation * additionalRotation.
      quat.multiply(
        firstRotationQuaternion,
        firstPlacement.additionalRotation,
        firstPlacement.initialRotation
      );
      vec3.applyQuaternion(firstRotation, firstRotation, firstRotationQuaternion);
      EveSmartLightMesh._TransformNormal(firstRotation, firstRotation, this.worldTransform);
      const center = distribution.GetPlacementDataCenter();
      for (let i = 0; i < this.attributeModifiers.length; i++)
      {
        const attributeModifier = this.attributeModifiers[i];
        attributeModifier.ProcessAttributeModifier(
          EveSmartLightMesh._colorRgb,
          firstPlacement,
          center,
          firstRotation,
          params.activationStrength
        );
      }
    }

    this.SetMeshColorParameter(color);

    // Carbon's BlueCastPtr<Tr2InstancedMesh>( m_mesh ), a silent QueryThisInterface (cpp:56); a
    // non-instanced mesh is skipped.
    const mesh = this.mesh ? BeClasses.QueryThisInterface(this.mesh, Tr2InstancedMesh, this.mesh.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
    if (!mesh)
    {
      return;
    }
    if (!mesh.GetInstanceGeometryResource())
    {
      this.ConfigureInstanceData();
      this._geometryDirty = true;
    }

    const alwaysUpdate = distribution.GetHasDynamicMovement() ||
      this.rotationConstraint !== RotationalConstraints.NONE;
    if (this._geometryDirty || alwaysUpdate || this._refreshStaticGeometry)
    {
      const published = this.UpdateGeometryResource(placements, entityCount);
      this.UpdateBoundingSphere(placements, distribution);
      if (published)
      {
        this._geometryDirty = false;
        this._refreshStaticGeometry = false;
      }
    }
  }

  /**
   * Carbon's EveChildMesh overload UpdateAsyncronous( context, params ): an empty override (EveSmartLightMesh.h:24).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   */
  UpdateAsyncronous(_updateContext, _params)
  {
  }

  /**
   * Carbon's IEveSmartLightGroup overload UpdateAsyncronous( context, params,
   * distribution ) (EveSmartLightMesh.cpp:139): updates the instance-mesh base.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the instance-mesh base.
   * @param {EveChildUpdateParams} params Passed to the instance-mesh base.
   * @param {IEveDistributionMethod} _distribution The distribution; unused.
   * @returns {void} The base's result, which is nothing.
   */
  UpdateAsyncronous__Distribution(updateContext, params, _distribution)
  {
    return super.UpdateAsyncronous(updateContext, params);
  }

  /**
   * Forward to the instance renderer's two-stage visibility pass.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the base.
   * @param {mat4} parentTransform Passed to the base.
   * @param {number} parentLod The parent Tr2Lod, passed to the base.
   * @returns {boolean} The base's answer: whether the placements are visible.
   */
  UpdateVisibility(updateContext, parentTransform, parentLod)
  {
    return super.UpdateVisibility(updateContext, parentTransform, parentLod);
  }

  /**
   * Forward renderable collection to the instance renderer.
   *
   * @implemented
   * @carbon
   * @param {Array} renderables Receives the renderables.
   * @returns {Array} `renderables`.
   */
  GetRenderables(renderables)
  {
    return super.GetRenderables(renderables);
  }

  /**
   * Smart groups report the last set-owned distribution count.
   *
   * @implemented
   * @carbon
   * @returns {number} The last placement count.
   */
  GetNumberOfEntities()
  {
    return this._lastEntityCount;
  }

  /**
   * Keeps SmartLightMesh's separate refresh latch armed as well.
   *
   * @adapted The inherited Carbon method is exposed on this derived Blue class; JS also arms
   *   the derived distribution path's explicit deferred-work latch.
   */
  @meta.ui({
    placement: "TOOLBAR"
  })
  RefreshStaticGeometry()
  {
    super.RefreshStaticGeometry();
    this._geometryDirty = true;
  }

  /**
   * Applies a resolved group color to every Tr2Effect area, preserving Carbon's
   * path/display/resource/mesh-index guards and exact last-color cache.
   *
   * @adapted TriGeometryRes exposes mesh validity through its maintained count contract
   *   instead of Carbon's native GetMeshData pointer.
   * @carbon
   * @param {vec4} meshColor The colour to apply.
   * @returns {boolean} True when the colour was applied; false when a guard stopped it or it matches the last colour.
   */
  SetMeshColorParameter(meshColor)
  {
    if (!this.shaderParamColorName || !this.display || vec4.exactEquals(this._lastAreaColor, meshColor))
    {
      return false;
    }
    if (!this.mesh)
    {
      return false;
    }

    const geometry = this.mesh.GetGeometryResource();
    if (!geometry || !geometry.IsGood())
    {
      return false;
    }
    const meshIndex = this.mesh.GetMeshIndex();
    if (meshIndex < 0 || meshIndex >= geometry.GetMeshCount())
    {
      return false;
    }
    if (!this.mesh.GetDisplay())
    {
      return false;
    }

    const items = this.mesh.GetAllAreas();
    for (let i = 0; i < items.length; i++)
    {
      const area = items[i];
      // Carbon's BlueCastPtr<Tr2Effect>( materialInterface ), a silent QueryThisInterface (cpp:130).
      const materialInterface = area.GetMaterialInterface();
      const effect = materialInterface ? BeClasses.QueryThisInterface(materialInterface, Tr2Effect, materialInterface.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) : null;
      if (effect)
      {
        effect.SetParameter__Vector4(this.shaderParamColorName, meshColor);
      }
    }

    vec4.copy(this._lastAreaColor, meshColor);
    return true;
  }

  /**
   * Clone Carbon's by-value first placement before modifiers see it.
   *
   * @param {PlacementDataWithIdentifier} value The placement to copy.
   * @returns {PlacementDataWithIdentifier} A new placement holding the copy.
   */
  static _ClonePlacement(value)
  {
    const out = new PlacementDataWithIdentifier();
    vec3.copy(out.initialTranslation, value.initialTranslation);
    quat.copy(out.initialRotation, value.initialRotation);
    vec3.copy(out.initialScale, value.initialScale);
    vec3.copy(out.additionalTranslation, value.additionalTranslation);
    vec3.copy(out.translationFrameDelta, value.translationFrameDelta);
    quat.copy(out.additionalRotation, value.additionalRotation);
    vec3.copy(out.additionalScale, value.additionalScale);
    out.boneIndex = value.boneIndex;
    out.lifeTime = value.lifeTime;
    out.uniqueID = value.uniqueID;
    out.initialPlacementID = value.initialPlacementID;
    return out;
  }

  /**
   * Carbon TriVectorRotateMatrix: basis-only transform, no translation.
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

  static _color = vec4.create();

  /** Carbon passes currentColor.GetXYZ(), so modifiers cannot mutate alpha. */
  static _colorRgb = EveSmartLightMesh._color.subarray(0, 3);

  static _firstRotation = vec3.create();

  static _firstRotationQuaternion = quat.create();

  /**
   * Reads the group color through this class's GetGroupColor implementation.
   *
   * Carbon: MAP_PROPERTY_READONLY activeColor (EveSmartLightBaseGroup_Blue.cpp:18).
   *
   * @adapted Keeps the secondary base's JavaScript getter without adding an exposure row.
   * @returns {Float32Array} The active color.
   */
  get activeColor()
  {
    return this.GetGroupColor();
  }
}

// EveSmartLightMesh_Blue.cpp: native exposure.
