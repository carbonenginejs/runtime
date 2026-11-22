// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightQuad.h
import { exposure as be } from "#be";
import { IsMatch, BlueList } from "#blue";
import { IListNotify } from "../../../blue/exposure/IListNotify.js";
import { INotify } from "../../../blue/exposure/INotify.js";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { EveSmartLightBaseGroup } from "./EveSmartLightBaseGroup.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { EveChildTransform } from "../child/EveChildTransform.js";
import { EveChildQuad } from "../../eve/child/EveChildQuad.js";
import { resolveGroupColor } from "../../eve/smartLights/EveSmartLightBaseGroup.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2QuadRenderer } from "../../core/Tr2QuadRenderer/index.js";
import { color } from "#math/color";
import { quat } from "#math/quat";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { TriBatchType } from "#consts/graphics";
import { BLUELISTEVENT } from "#consts/blue";
import { packQuadInstanceData, QUAD_INSTANCE_SIZE } from "../child/packQuadInstanceData.js";
import { IEveSmartLightGroupAttributeModifier } from "./attributeModifiers/IEveSmartLightGroupAttributeModifier.js";

/** A smart-light group member that places faction-colour-aware flare quads at each distribution placement and submits them to the quad renderer. */
@be.define({
  name: "EveSmartLightQuad",
  // EveSmartLightQuad.h:15-19: the C++ base list, in Carbon's order.
  inherit: [ EveSmartLightBaseGroup, EveChildTransform, IInitialize, INotify ],
  // EveSmartLightQuad_Blue.cpp:10-28, in Carbon's order.
  interfaces: [ EveSmartLightBaseGroup, IInitialize, INotify, IListNotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "editMode", be.READWRITE ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "softQuad", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "staticOffsetTranslation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticQuadScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "factionColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "useFactionColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "attributeModifiers", be.READ | be.PERSIST ],
    [ be.ATTR, "customColor", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveSmartLightBaseGroup
})
export class EveSmartLightQuad extends EveChildTransform
{

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */

  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_brightness (float) [READWRITE, PERSIST] */

  @type.float32
  brightness = 1;

  /** m_display (bool) [READWRITE, PERSIST] */

  @type.boolean
  display = true;

  /** m_staticQuadScale (Vector3) [READWRITE, PERSIST] */

  @type.vec3
  staticQuadScale = vec3.fromValues(1, 1, 1);

  /** m_staticOffsetTranslation (Vector3) [READWRITE, PERSIST] */

  @type.vec3
  staticOffsetTranslation = vec3.create();

  /** m_editMode (bool) [READWRITE] */
  @type.boolean
  editMode = false;

  /** m_softQuad (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  softQuad = false;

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

  /**
   * m_effectKey (unsigned) - cached Tr2Effect hash used as the quad-renderer bucket key (EveSmartLightQuad.h:59).
   *
   * @carbon
   */
  _effectKey = 0;

  /**
   * m_activationStrength (float) - captured from the update params (EveSmartLightQuad.h:54).
   *
   * @carbon
   */
  _activationStrength = 1;

  /** Last softQuad value the settle hook applied (JS-only change detection). */

  /**
   * Carbon EveSmartLightQuad constructor (cpp:13, EveSmartLightBaseGroup).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.attributeModifiers.SetNotify(this);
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
   * Stores the inherited faction color set and fans it out to the attribute
   * modifiers (Carbon base EveSmartLightBaseGroup.cpp:30-41).
   *
   * @adapted Carbon inherits EveSmartLightBaseGroup; JS single inheritance flattens the
   *   base-group surface.
   */
  SetInheritProperties(colorSet)
  {
    if (colorSet)
    {
      this._parentColorSet = colorSet;
    }

    for (const attributeModifier of this.attributeModifiers)
    {
      attributeModifier.SetInheritProperties(colorSet);
    }
  }

  /**
   * Fans a controller variable out to the attribute modifiers (Carbon base EveSmartLightBaseGroup.cpp:60-66).
   *
   * @adapted Carbon inherits EveSmartLightBaseGroup; JS single inheritance flattens the
   *   base-group surface.
   */
  SetControllerVariable(name, value)
  {
    for (const attributeModifier of this.attributeModifiers)
    {
      attributeModifier.SetControllerVariable(name, value);
    }
  }

  /**
   * Newly inserted attribute modifiers inherit the parent color set (Carbon
   * base EveSmartLightBaseGroup.cpp:16-28).
   *
   * @adapted The secondary base's list handling lives on this class and receives the Blue
   *   list event, inserted value and owning array explicitly.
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
   * softQuad edits swap the flare-quad effect path (EveSmartLightQuad.cpp:36-54).
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName)
  {
    if (IsMatch(propertyName, "softQuad")) this._ApplyEffectPath();
    return true;
  }

  /**
   * Creates the default flare-quad effect when none was authored (Carbon
   * constructor, EveSmartLightQuad.cpp:10-34) and caches the effect key
   * (EveSmartLightQuad.cpp:56-65).
   *
   * @adapted Caches the effect key here; registration with the supplied quad renderer occurs
   *   through RegisterWithQuadRenderer.
   * @carbon
   */

  Initialize()
  {
    if (!this.effect)
    {
      this.effect = new Tr2Effect();
      this._ApplyEffectPath();
    }
    this._effectKey = Number(this.effect.GetHashValue()) >>> 0;
    return true;
  }

  /**
   * Registers the effect bucket with a quad renderer (EveSmartLightQuad.cpp:68-71).
   *
   * @adapted Uses the supplied quad renderer rather than Carbon's singleton, with
   *   EveChildQuad's shared vertex definition.
   * @carbon
   */

  RegisterWithQuadRenderer(quadRenderer)
  {
    quadRenderer.RegisterEffect(
      this._effectKey,
      TriBatchType.TRIBATCHTYPE_ADDITIVE,
      EveSmartLightQuad.QUAD_INSTANCE_SIZE,
      1,
      EveChildQuad.GetQuadDefinition(),
      this.effect
    );
  }

  /**
   * Captures the activation strength, refreshes the effect key in edit mode,
   * and updates the attribute modifiers with full strength
   * (EveSmartLightQuad.cpp:73-98).
   *
   * Carbon re-registers through the shared Tr2QuadRenderer singleton when the
   * effect key changes in edit mode (cpp:77-90). EveUpdateContext has no
   * GetQuadRenderer contract.
   *
   * @implemented
   * @carbon
   */

  UpdateSyncronous__Distribution(updateContext, params, _distribution)
  {
    this._activationStrength = params.activationStrength;

    if (this.editMode)
    {
      if (this.effect)
      {
        const key = this.effect.GetHashValue();
        if (key !== this._effectKey)
        {
          this._effectKey = key;
          this.RegisterWithQuadRenderer(Tr2QuadRenderer.Instance());
        }
      }
      else
      {
        this._effectKey = 0;
      }
    }

    for (const attributeModifier of this.attributeModifiers)
    {
      attributeModifier.UpdateSyncronous(updateContext, params, 1);
    }
  }

  /**
   * Rebuilds the world transform against the nearest parent's local-to-world
   * matrix (EveSmartLightQuad.cpp:100-114); the child parent wins over the
   * space object parent.
   *
   * @implemented
   * @carbon
   */

  UpdateAsyncronous__Distribution(_updateContext, params, _distribution)
  {
    // Carbon cpp:100-114 copies the supplied matrix, then lets the parent fill it.
    // The parent's return value is not part of the native output-parameter contract.
    const localToWorld = mat4.copy(EveSmartLightQuad._parentTransform, params.localToWorldTransform);
    const parent = params.childParent ?? params.spaceObjectParent;
    if (parent)
    {
      parent.GetLocalToWorldTransform(localToWorld);
    }

    this.UpdateTransform(localToWorld);
  }

  /**
   * Builds one frustum-culled quad per placement and submits it to the quad
   * renderer (EveSmartLightQuad.cpp:116-170). The transforms are packed as
   * Carbon's Vector4 rows (_11,_21,_31,_41 / ...), which on the shared
   * D3D-row-major / GL-column-major byte layout is the column-stride pattern
   * (m[0],m[4],m[8],m[12]) etc. The mixed float32/float16 record is packed
   * into terminal bytes here before the quad renderer copies it.
   *
   * @adapted Packs each logical instance into the JavaScript byte buffer and submits it
   *   through the supplied quad renderer.
   * @carbon
   */

  AddQuadsToQuadRenderer(placements, size, frustum, quadRenderer)
  {
    if (!this.display || !this.effect)
    {
      return;
    }

    const statics = EveSmartLightQuad;
    const quad = statics._quad;
    const rotation = statics._rotation;
    const position = statics._position;
    const direction = statics._direction;
    const worldPosition = statics._worldPosition;
    const sphere = statics._sphere;
    const color = statics._color;
    const m = this.worldTransform;
    const groupColor = this.GetGroupColor();
    const count = Math.min(Number(size ?? placements?.length ?? 0), placements?.length ?? 0);

    for (let index = 0; index < count; index++)
    {
      const placement = placements[index];

      const scaleX = placement.initialScale[0] * placement.additionalScale[0] * this.staticQuadScale[0];
      const scaleY = placement.initialScale[1] * placement.additionalScale[1] * this.staticQuadScale[1];
      const scaleZ = placement.initialScale[2] * placement.additionalScale[2] * this.staticQuadScale[2];

      vec3.set(position, 0, 0, 0);
      // Carbon (row-vector): initialRotation * additionalRotation - initialRotation first.
      quat.multiply(rotation, placement.additionalRotation, placement.initialRotation);

      const offset = this.staticOffsetTranslation;
      if (offset[0] !== 0 || offset[1] !== 0 || offset[2] !== 0)
      {
        // TriVectorRotateQuaternion == vec3.transformQuat (q v q* on both sides).
        vec3.transformQuat(position, offset, rotation);
      }

      vec3.set(direction, 0, 1, 0);
      vec3.transformQuat(direction, direction, rotation);
      // TriVectorRotateMatrix: rotate by the world basis only (no translation).
      statics._TransformNormal(direction, direction, m);

      vec3.add(position, position, placement.initialTranslation);
      vec3.add(position, position, placement.additionalTranslation);
      const maxScale = Math.max(scaleX, scaleY, scaleZ);
      // TransformCoord == vec3.transformMat4 - identical on the shared layout.
      vec3.transformMat4(worldPosition, position, m);
      vec4.set(sphere, worldPosition[0], worldPosition[1], worldPosition[2], maxScale);

      if (!frustum || frustum.IsSphereVisible(sphere))
      {
        const strength = this._activationStrength;
        vec3.set(color, groupColor[0] * strength, groupColor[1] * strength, groupColor[2] * strength);

        for (const attributeModifier of this.attributeModifiers)
        {
          attributeModifier.ProcessAttributeModifier(color, placement, worldPosition, direction, strength);
        }

        vec4.set(quad.parentTransform0, m[0], m[4], m[8], m[12]);
        vec4.set(quad.parentTransform1, m[1], m[5], m[9], m[13]);
        vec4.set(quad.parentTransform2, m[2], m[6], m[10], m[14]);
        vec4.set(quad.localTransform0, scaleX, 0, 0, position[0]);
        vec4.set(quad.localTransform1, 0, scaleY, 0, position[1]);
        vec4.set(quad.localTransform2, 0, 0, scaleZ, position[2]);
        vec4.set(quad.color, color[0], color[1], color[2], this.customColor[3]);
        quad.brightness[0] = this.brightness;
        quad.brightness[1] = 0;

        quadRenderer.AddQuads(this._effectKey, packQuadInstanceData(quad, statics._quadBytes), 1);
      }
    }
  }

  /** Applies the softQuad-selected flare effect path (EveSmartLightQuad.cpp:25-33 and cpp:40-51). */
  _ApplyEffectPath()
  {
    if (this.effect)
    {
      this.effect.SetEffectPathName(
        this.softQuad
          ? "res:/Graphics/Effect/Managed/Space/SpecialFX/flarequadsoft.fx"
          : "res:/Graphics/Effect/Managed/Space/SpecialFX/FlareQuad.fx"
      );
    }
  }

  /** sizeof(EveSmartLightQuad::SimplifiedQuad): 6 * 16 + 4 * 2 + 2 * 2 bytes (EveSmartLightQuad.h:38-49). */
  static QUAD_INSTANCE_SIZE = QUAD_INSTANCE_SIZE;

  /** TriVectorRotateMatrix (TriMath.cpp:81-94): basis-rows multiply, no translation. */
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

  // m_quad-equivalent CPU record (SimplifiedQuad, EveSmartLightQuad.h:38-49) -
  // scratch reused across placements; the quad renderer copies on AddQuads.
  static _quad = {
    parentTransform0: vec4.create(),
    parentTransform1: vec4.create(),
    parentTransform2: vec4.create(),
    localTransform0: vec4.create(),
    localTransform1: vec4.create(),
    localTransform2: vec4.create(),
    color: vec4.create(),
    brightness: new Float32Array(2)
  };

  static _quadBytes = new Uint8Array(QUAD_INSTANCE_SIZE);

  static _parentTransform = mat4.create();

  static _rotation = quat.create();

  static _position = vec3.create();

  static _direction = vec3.create();

  static _worldPosition = vec3.create();

  static _sphere = vec4.create();

  /** @carbon */
  static _color = vec3.create();

}

// EveSmartLightQuad_Blue.cpp: native exposure.
