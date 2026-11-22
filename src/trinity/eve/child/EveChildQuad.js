// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildQuad.h
import { exposure as be } from "#be";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { vec3 } from "#math/vec3";
import { quat } from "#math/quat";
import { EveChildTransform } from "./EveChildTransform.js";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec4 } from "#math/vec4";
import { TriBatchType } from "#consts/graphics";
import { packQuadInstanceData, QUAD_INSTANCE_SIZE } from "./packQuadInstanceData.js";
import { ITr2Renderable } from "../../core/ITr2Renderable.js";
import { Tr2QuadRenderer } from "../../core/Tr2QuadRenderer/index.js";
import { Tr2VertexDefinition } from "../../core/vertex/Tr2VertexDefinition/index.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";

/** A billboard quad child that renders through the shared quad renderer's additive instance batch rather than the normal render-batch path. */
@be.define({
  name: "EveChildQuad",
  // EveChildQuad.h:14-18: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2Renderable, IInitialize ],
  // EveChildQuad_Blue.cpp:10-40, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "editMode", be.READWRITE ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "brightness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "viewRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minScreenSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "currentScreenSize", be.READ ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildQuad extends EveChildTransform
{

  /** m_rotation (Quaternion) [READWRITE, PERSIST] - EveChildQuad_Blue.cpp:23 */

  @type.quat
  rotation = quat.create();

  /** m_translation (Vector3) [READWRITE, PERSIST] - EveChildQuad_Blue.cpp:24 */

  @type.vec3
  translation = vec3.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] - EveChildQuad_Blue.cpp:25 */

  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_localTransform (Matrix) [READWRITE, PERSIST] (EveChildQuad_Blue.cpp:27) */

  @type.mat4
  localTransform = mat4.create();

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */

  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_minScreenSize (float) [READWRITE, PERSIST] */

  @type.float32
  minScreenSize = 0;

  /** m_brightness (float) [READWRITE, PERSIST] */

  @type.float32
  brightness = 1;

  /** m_color (Color) [READWRITE, PERSIST] */

  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  /** m_viewRotation (float) [READWRITE, PERSIST] */

  @type.float32
  viewRotation = 0;

  /** m_currentScreenSize (mutable float) [READ] */
  @type.float32
  currentScreenSize = -1;

  /** m_display (bool) [READWRITE, PERSIST] */

  @type.boolean
  display = true;

  /** m_editMode (bool) [READWRITE] */
  @type.boolean
  editMode = false;

  /**
   * m_effectKey (unsigned) - cached Tr2Effect hash used as the quad-renderer bucket key.
   *
   * @carbon
   */
  _effectKey = 0;

  /**
   * m_isVisible (bool) - result of the last UpdateVisibility pass.
   *
   * @carbon
   */
  _isVisible = false;

  /**
   * m_hasUpdated (bool) - until an update ran, the quad cannot be rendered.
   *
   * @carbon
   */
  _hasUpdated = false;

  // m_quad (EveChildQuad::Quad, EveChildQuad.h:55-67) - the per-instance
  // record handed to the quad renderer. Carbon stores the color/brightness
  // fields as Float_16. The logical record keeps ordinary numeric values and
  // is packed into terminal bytes immediately before AddQuads.
  /** @carbon */
  _quad = {
    parentTransform0: vec4.create(),
    parentTransform1: vec4.create(),
    parentTransform2: vec4.create(),
    localTransform0: vec4.create(),
    localTransform1: vec4.create(),
    localTransform2: vec4.create(),
    color: vec4.create(),
    brightness: new Float32Array(2)
  };

  /** Reusable terminal byte record; Tr2QuadRenderer copies it on AddQuads. */
  _quadBytes = new Uint8Array(QUAD_INSTANCE_SIZE);

  /**
   * Caches the effect key and rebuilds static local transforms
   * (EveChildQuad.cpp:53-65).
   *
   * @implemented
   * @carbon
   */

  Initialize()
  {
    if (this.effect)
    {
      this._effectKey = this.effect.GetHashValue();
      // Carbon calls Tr2QuadRenderer::Instance()->RegisterEffect with the same
      // arguments RegisterWithQuadRenderer passes.
      this.RegisterWithQuadRenderer(Tr2QuadRenderer.Instance());
    }
    if (this.staticTransform)
    {
      this.RebuildLocalTransform();
    }
    return true;
  }

  /**
   * The quad's name.
   *
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the quad's name, coercing the value to a string.
   *
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Forwards to the base transform setup (EveChildQuad.cpp:82-85).
   *
   * @implemented
   * @carbon
   */

  Setup(scale = null, rotation = null, translation = null, lowestLodVisible = null)
  {
    return super.Setup(scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Registers the effect bucket with a quad renderer (EveChildQuad.cpp:87-93).
   *
   * @implemented
   * @carbon
   */

  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this.effect)
    {
      quadRenderer.RegisterEffect(
        this._effectKey,
        TriBatchType.TRIBATCHTYPE_ADDITIVE,
        EveChildQuad.QUAD_INSTANCE_SIZE,
        1,
        EveChildQuad.GetQuadDefinition(),
        this.effect
      );
    }
  }

  /**
   * Submits the current instance record when visible (EveChildQuad.cpp:95-101).
   *
   * @adapted Trinity packs Carbon's mixed float32/float16 record into terminal
   *   bytes before direct submission to the injected renderer.
   * @carbon
   */

  AddQuadsToQuadRenderer(_frustum, quadRenderer)
  {
    if (this.display && this.effect && this._isVisible)
    {
      quadRenderer.AddQuads(this._effectKey, packQuadInstanceData(this._quad, this._quadBytes), 1);
    }
  }

  /**
   * Quads render through the quad renderer, never as renderables (EveChildQuad.cpp:103-105).
   *
   * @adapted
   */
  GetRenderables(renderables)
  {
    return renderables;
  }

  /**
   * Unit quad bound: sphere (0,0,0,sqrt(2)) transformed by the world transform
   * (EveChildQuad.cpp:107-112).
   *
   * @implemented
   * @carbon
   */

  GetBoundingSphere(out, _query = 0)
  {
    vec4.set(out, 0, 0, 0, Math.SQRT2);
    sph3.transformMat4(out, out, this.worldTransform);
    return true;
  }

  /**
   * Always false: a quad renders only through the quad renderer, never as a transparent batch.
   *
   * @implemented
   * @carbon
   */

  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Carbon's batch hook is empty - quads only draw through the quad renderer (EveChildQuad.cpp:119-121).
   *
   * @adapted
   * @carbon
   */

  GetBatches(_batches, _batchType, _perObjectData, _reason)
  {
    return false;
  }

  /**
   * Distance from the view position to the world translation (EveChildQuad.cpp:123-128).
   *
   * @implemented
   * @carbon
   */

  GetSortValue()
  {
    const viewPosition = Tr2Renderer.GetViewPosition();
    const x = viewPosition[0] - this.worldTransform[12];
    const y = viewPosition[1] - this.worldTransform[13];
    const z = viewPosition[2] - this.worldTransform[14];
    return Math.hypot(x, y, z);
  }

  /**
   * Edit-mode effect-key refresh (EveChildQuad.cpp:131-149): when the effect
   * hash changes the quad re-registers its renderer bucket.
   *
   * @implemented
   * @carbon
   */

  UpdateSyncronous(_updateContext, _params)
  {
    if (!this.editMode)
    {
      return;
    }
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

  /**
   * Rebuilds the world transform and packs the CPU-side instance record
   * (EveChildQuad.cpp:151-171). Each transform is stored as three Vector4 rows
   * (_11,_21,_31,_41 / _12,_22,_32,_42 / _13,_23,_33,_43), which on the shared
   * D3D-row-major / GL-column-major byte layout is the column-stride pattern
   * (m[0],m[4],m[8],m[12]) etc. - matching the Carbon Float4x3 packing rule.
   *
   * @implemented
   * @carbon
   */

  UpdateAsyncronous(_updateContext, params)
  {
    const parentTransform = params?.localToWorldTransform ?? EveChildQuad._identity;
    this.UpdateTransform(parentTransform);
    const quad = this._quad;
    vec4.set(quad.parentTransform0, parentTransform[0], parentTransform[4], parentTransform[8], parentTransform[12]);
    vec4.set(quad.parentTransform1, parentTransform[1], parentTransform[5], parentTransform[9], parentTransform[13]);
    vec4.set(quad.parentTransform2, parentTransform[2], parentTransform[6], parentTransform[10], parentTransform[14]);
    vec4.set(quad.localTransform0, this.localTransform[0], this.localTransform[4], this.localTransform[8], this.localTransform[12]);
    vec4.set(quad.localTransform1, this.localTransform[1], this.localTransform[5], this.localTransform[9], this.localTransform[13]);
    vec4.set(quad.localTransform2, this.localTransform[2], this.localTransform[6], this.localTransform[10], this.localTransform[14]);
    vec4.copy(quad.color, this.color);
    quad.brightness[0] = this.brightness;
    quad.brightness[1] = 0;
    this._hasUpdated = true;
  }

  /**
   * Frustum/screen-size visibility for the unit quad bound
   * (EveChildQuad.cpp:173-196).
   *
   * @implemented
   * @carbon
   */

  UpdateVisibility(updateContext, _parentTransform, _parentLod)
  {
    if (!this._hasUpdated || !this.display)
    {
      this._isVisible = false;
      this.currentScreenSize = -1;
      return;
    }
    const sphere = EveChildQuad._sphere;
    vec4.set(sphere, 0, 0, 0, Math.SQRT2);
    sph3.transformMat4(sphere, sphere, this.worldTransform);
    const frustum = updateContext.GetFrustum();
    if (frustum.IsSphereVisible(sphere))
    {
      this.currentScreenSize = frustum.GetPixelSizeAccross(sphere);
      this._isVisible = this.currentScreenSize >= this.minScreenSize * updateContext.GetLodFactor();
    }
    else
    {
      this.currentScreenSize = -1;
      this._isVisible = false;
    }
  }

  /**
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildQuad.cpp:198-201): copies the world transform into out, and returns out.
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
   * Carbon declares ChangeLOD inline empty (EveChildQuad.h:40).
   *
   * @adapted
   */
  ChangeLOD(_lod)
  {
  }

  /**
   * Quads carry no per-object data (EveChildQuad.cpp:203-206).
   *
   * @implemented
   * @carbon
   */

  GetPerObjectData(_accumulator)
  {
    return null;
  }

  /**
   * The shared quad vertex definition (EveChildQuad.cpp:33-51): one per-vertex
   * corner index plus a per-instance record of six float4 transform rows, a
   * half4 color and a half2 brightness. Element records mirror the Carbon
   * Tr2VertexDefinition::Add(type, usage, usageIndex, stream, stepRate) calls.
   *
   * @adapted Tr2VertexDefinition is a native layout builder; the same elements
   *   are published as a frozen descriptor list though the draw itself is not
   *   ported yet.
   * @carbon
   */

  static GetQuadDefinition()
  {
    return EveChildQuad._quadDefinition;
  }

  /** sizeof(EveChildQuad::Quad): 6 * 16 + 4 * 2 + 2 * 2 bytes. */
  static QUAD_INSTANCE_SIZE = QUAD_INSTANCE_SIZE;

  // Carbon GetQuadDefinition (EveChildQuad.cpp:33-51): the corner index in
  // stream 0, then the instance record in stream 1 at step rate 1. Built with
  // Add so each item carries its per-stream offset and instanceStepRate.
  static _quadDefinition = (() =>
  {
    const def = new Tr2VertexDefinition();
    def.Add("FLOAT32_1", "TEXCOORD", 5);
    for (let index = 0; index < 6; index++) def.Add("FLOAT32_4", "POSITION", index, 1, 1);
    def.Add("FLOAT16_4", "TEXCOORD", 0, 1, 1);
    def.Add("FLOAT16_2", "TEXCOORD", 1, 1, 1);
    return def;
  })();

  static _identity = mat4.create();

  static _sphere = vec4.create();

}

// EveChildQuad_Blue.cpp: native exposure.
