// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/EveSmartLightQuad.h
import { exposure as be } from "#be";
import { IsMatch } from "#blue";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { EveSmartLightBaseGroup } from "./EveSmartLightBaseGroup.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { EveChildTransform } from "../child/EveChildTransform.js";
import { EveChildQuad } from "../../eve/child/EveChildQuad.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2QuadRenderer } from "../../core/Tr2QuadRenderer/index.js";
import { color } from "#math/color";
import { quat } from "#math/quat";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { TriBatchType } from "#consts/graphics";
import { packQuadInstanceData, QUAD_INSTANCE_FLOATS, QUAD_INSTANCE_HALF_OFFSET, QUAD_INSTANCE_HALVES, QUAD_INSTANCE_SIZE } from "../child/packQuadInstanceData.js";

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
    [ be.ATTR, "staticQuadScale", be.READWRITE | be.PERSIST ]
  ],
  chainTo: EveSmartLightBaseGroup
})
@meta.ui({
  icon: "diamond"
})
export class EveSmartLightQuad extends EveSmartLightBaseGroup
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

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  @meta.ui({
    hidden: true
  })
  effect = null;

  /** m_brightness (float) [READWRITE, PERSIST] */
  @type.float32
  brightness = 1;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_staticQuadScale (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "StaticOffsetFromDistribution"
  })
  staticQuadScale = vec3.fromValues(1, 1, 1);

  /** m_staticOffsetTranslation (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "StaticOffsetFromDistribution"
  })
  staticOffsetTranslation = vec3.create();

  /** m_editMode (bool) [READWRITE] */
  @type.boolean
  editMode = false;

  /** m_softQuad (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  softQuad = false;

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

  /**
   * m_color (Color) - Quad's own member, which hides EveSmartLightBaseGroup's m_color (customColor here).
   * Bug (EveSmartLightQuad.h:62; EveSmartLightQuad.cpp:16, 140, 162; Carbon known defect CE-282): constructed
   * (0, 0, 0, 1) and never written, so AddQuadsToQuadRenderer takes RGB from GetGroupColor but alpha from this,
   * always 1.
   *
   * @carbon
   */
  _color = color.fromValues(0, 0, 0, 1);

  /**
   * Carbon EveSmartLightQuad constructor body (EveSmartLightQuad.cpp:21-33): creates the effect and sets its path by
   * softQuad. EveSmartLightBaseGroup's constructor runs first, through `super()`.
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.effect = new Tr2Effect();
    this._ApplyEffectPath();
  }

  /**
   * softQuad edits swap the flare-quad effect path (EveSmartLightQuad.cpp:36-54).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} propertyName The changed member's name; only "softQuad" is handled.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "softQuad")) this._ApplyEffectPath();
    return true;
  }

  /**
   * Carbon EveSmartLightQuad::Initialize (EveSmartLightQuad.cpp:56-65): caches the effect key and registers the effect
   * with the shared quad renderer.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    if (this.effect)
    {
      this._effectKey = this.effect.GetHashValue();
      Tr2QuadRenderer.Instance().RegisterEffect(
        this._effectKey,
        TriBatchType.TRIBATCHTYPE_ADDITIVE,
        EveSmartLightQuad.QUAD_INSTANCE_SIZE,
        1,
        EveChildQuad.GetQuadDefinition(),
        this.effect
      );
    }

    return true;
  }

  /**
   * Registers the effect bucket with the quad renderer it is given, with
   * EveChildQuad's shared vertex definition (EveSmartLightQuad.cpp:68-71).
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer the effect bucket is registered with.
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
   * @param {EveUpdateContext} updateContext Passed to the attribute modifiers.
   * @param {EveChildUpdateParams} params Supplies the activation strength and is passed to the attribute modifiers.
   * @param {IEveDistributionMethod} _distribution The distribution; unused.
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

    for (let i = 0; i < this.attributeModifiers.length; i++)
    {
      const attributeModifier = this.attributeModifiers[i];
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
   * @param {EveUpdateContext} _updateContext The update context; unused.
   * @param {EveChildUpdateParams} params Supplies the local-to-world transform and the parents.
   * @param {IEveDistributionMethod} _distribution The distribution; unused.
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
   * @param {Array<PlacementDataWithIdentifier>} placements The distribution placements, one quad each.
   * @param {number} size The number of placements to draw.
   * @param {TriFrustum} frustum The frustum each quad's sphere is tested against.
   * @param {Tr2QuadRenderer} quadRenderer Receives the quads.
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
    const color = statics._rgb;
    const m = this.worldTransform;
    const groupColor = this.GetGroupColor();

    for (let index = 0; index < size; index++)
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

      if (frustum.IsSphereVisible(sphere))
      {
        const strength = this._activationStrength;
        vec3.set(color, groupColor[0] * strength, groupColor[1] * strength, groupColor[2] * strength);

        for (let i = 0; i < this.attributeModifiers.length; i++)
        {
          const attributeModifier = this.attributeModifiers[i];
          attributeModifier.ProcessAttributeModifier(color, placement, worldPosition, direction, strength);
        }

        vec4.set(quad.parentTransform0, m[0], m[4], m[8], m[12]);
        vec4.set(quad.parentTransform1, m[1], m[5], m[9], m[13]);
        vec4.set(quad.parentTransform2, m[2], m[6], m[10], m[14]);
        vec4.set(quad.localTransform0, scaleX, 0, 0, position[0]);
        vec4.set(quad.localTransform1, 0, scaleY, 0, position[1]);
        vec4.set(quad.localTransform2, 0, 0, scaleZ, position[2]);
        // CE-282: alpha is Quad's own m_color.a (EveSmartLightQuad.cpp:162), not the group colour's.
        vec4.set(quad.color, color[0], color[1], color[2], this._color[3]);
        quad.brightness[0] = this.brightness;
        quad.brightness[1] = 0;

        packQuadInstanceData(quad, statics._quadFloats, statics._quadHalves);
        quadRenderer.AddQuads(this._effectKey, statics._quadBytes, 1);
      }
    }
  }

  /**
   * Applies the softQuad-selected flare effect path (EveSmartLightQuad.cpp:25-33 and cpp:40-51).
   * Does nothing when there is no effect.
   */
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

  /** The transform floats of _quadBytes, a view made once. */
  static _quadFloats = new Float32Array(EveSmartLightQuad._quadBytes.buffer, 0, QUAD_INSTANCE_FLOATS);

  /** The color and brightness halves of _quadBytes, a view made once. */
  static _quadHalves = new Uint16Array(EveSmartLightQuad._quadBytes.buffer, QUAD_INSTANCE_HALF_OFFSET, QUAD_INSTANCE_HALVES);

  static _parentTransform = mat4.create();

  static _rotation = quat.create();

  static _position = vec3.create();

  static _direction = vec3.create();

  static _worldPosition = vec3.create();

  static _sphere = vec4.create();

  /** AddQuadsToQuadRenderer's per-placement RGB (Carbon's local `color`, cpp:121). */
  static _rgb = vec3.create();


  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveSmartLightQuad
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
   * the SRT values when useSRT is set. EveSmartLightQuad inherits it unchanged.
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
   * Carbon EveChildTransform::Setup (EveChildTransform.cpp:27-45): applies the SRT values when useSRT is set.
   * EveSmartLightQuad inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#Setup
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, then
   * sets up. EveSmartLightQuad inherits it unchanged.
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
   * sets up. EveSmartLightQuad inherits it unchanged.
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
   * parent's for this frame. EveSmartLightQuad inherits it unchanged.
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
}

// EveSmartLightQuad_Blue.cpp: native exposure.
