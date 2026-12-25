// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildQuad.h
import { exposure as be } from "#be";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { quat } from "#math/quat";
import { EveChildTransform } from "./EveChildTransform.js";
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec4 } from "#math/vec4";
import { TriBatchType } from "#consts/graphics";
import { packQuadInstanceData, QUAD_INSTANCE_FLOATS, QUAD_INSTANCE_HALF_OFFSET, QUAD_INSTANCE_HALVES, QUAD_INSTANCE_SIZE } from "./packQuadInstanceData.js";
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
export class EveChildQuad extends EveSpaceObjectChild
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

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_minScreenSize (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "LOD"
  })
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
  @meta.ui({
    group: "LOD"
  })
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

  // m_quad (EveChildQuad::Quad, EveChildQuad.h:51-63) - the per-instance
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

  /** The transform floats of _quadBytes, a view made once. */
  _quadFloats = new Float32Array(this._quadBytes.buffer, 0, QUAD_INSTANCE_FLOATS);

  /** The color and brightness halves of _quadBytes, a view made once. */
  _quadHalves = new Uint16Array(this._quadBytes.buffer, QUAD_INSTANCE_HALF_OFFSET, QUAD_INSTANCE_HALVES);

  /**
   * Caches the effect key and rebuilds static local transforms
   * (EveChildQuad.cpp:53-65).
   *
   * @returns {boolean} Always true.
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
   * @returns {string} The quad name.
   * @implemented
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the quad's name, coercing the value to a string.
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @implemented
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Carbon EveChildQuad::Setup (EveChildQuad.cpp:72-75): applies the SRT values through EveChildTransform's Setup,
   * qualified.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Registers the effect bucket with a quad renderer (EveChildQuad.cpp:77-83).
   *
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer the effect is registered with.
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
   * Submits the current instance record when visible (EveChildQuad.cpp:85-91).
   *
   * @param {object} _frustum The TriFrustum; unused.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer that receives the packed instance record.
   * @adapted Trinity packs Carbon's mixed float32/float16 record into terminal
   *   bytes before direct submission to the injected renderer.
   * @carbon
   */
  AddQuadsToQuadRenderer(_frustum, quadRenderer)
  {
    if (this.display && this.effect && this._isVisible)
    {
      packQuadInstanceData(this._quad, this._quadFloats, this._quadHalves);
      quadRenderer.AddQuads(this._effectKey, this._quadBytes, 1);
    }
  }

  /**
   * Quads render through the quad renderer, never as renderables (EveSpaceObjectChild.cpp:26-28).
   *
   * @param {Array} renderables The renderables array, left unchanged.
   * @returns {Array} The same renderables array.
   * @adapted
   */
  GetRenderables(renderables)
  {
    return renderables;
  }

  /**
   * Unit quad bound: sphere (0,0,0,sqrt(2)) transformed by the world transform
   * (EveChildQuad.cpp:93-98).
   *
   * @param {vec4} out Receives the world centre in xyz and radius in w.
   * @param {number} [_query] The bounding-sphere query type; unused.
   * @returns {boolean} Always true.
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
   * @returns {boolean} Always false.
   * @implemented
   * @carbon
   */
  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Carbon's batch hook is empty - quads only draw through the quad renderer (EveChildQuad.cpp:105-107).
   *
   * @param {object} _batches The batch accumulator; unused.
   * @param {number} _batchType The TriBatchType; unused.
   * @param {object} _perObjectData Per-object data; unused.
   * @param {number} _reason Render reason; unused.
   * @returns {boolean} Always false.
   * @adapted
   * @carbon
   */
  GetBatches(_batches, _batchType, _perObjectData, _reason)
  {
    return false;
  }

  /**
   * Distance from the view position to the world translation (EveChildQuad.cpp:109-114).
   *
   * @returns {number} Distance from the view position to the world translation.
   * @implemented
   * @carbon
   */
  GetSortValue()
  {
    const viewPosition = Tr2Renderer.GetViewPosition();
    const x = viewPosition[0] - this.worldTransform[12];
    const y = viewPosition[1] - this.worldTransform[13];
    const z = viewPosition[2] - this.worldTransform[14];
    return Math.sqrt(x * x + y * y + z * z);
  }

  /**
   * Edit-mode effect-key refresh (EveChildQuad.cpp:117-135): when the effect
   * hash changes the quad re-registers its renderer bucket.
   *
   * @param {EveUpdateContext} _updateContext Scene-wide update context; unused.
   * @param {object} _params EveChildUpdateParams; unused.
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
   * (EveChildQuad.cpp:137-157). Each transform is stored as three Vector4 rows
   * (_11,_21,_31,_41 / _12,_22,_32,_42 / _13,_23,_33,_43), which on the shared
   * D3D-row-major / GL-column-major byte layout is the column-stride pattern
   * (m[0],m[4],m[8],m[12]) etc. - matching the Carbon Float4x3 packing rule.
   *
   * @param {EveUpdateContext} _updateContext Scene-wide update context; unused.
   * @param {object} params EveChildUpdateParams; supplies localToWorldTransform.
   * @implemented
   * @carbon
   */
  UpdateAsyncronous(_updateContext, params)
  {
    const parentTransform = params.localToWorldTransform;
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
   * (EveChildQuad.cpp:159-182).
   *
   * @param {EveUpdateContext} updateContext Scene-wide update context; supplies the frustum and LOD factor.
   * @param {mat4} _parentTransform Parent-to-world transform; unused.
   * @param {number} _parentLod LOD of the owner space object; unused.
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
   * Carbon GetLocalToWorldTransform( Matrix& ) (EveChildQuad.cpp:184-187): copies the world transform into out, and returns out.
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
   * Carbon's quad keeps EveSpaceObjectChild's empty ChangeLOD (EveSpaceObjectChild.cpp:64-66).
   *
   * @param {number} _lod The owner's new LOD; unused.
   * @implemented
   */
  ChangeLOD(_lod)
  {
  }

  /**
   * Quads carry no per-object data (EveChildQuad.cpp:189-192).
   *
   * @param {object} _accumulator The batch accumulator; unused.
   * @returns {null} Always null.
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
   * @returns {Tr2VertexDefinition} The shared quad vertex definition.
   * @adapted the definition is built once when the class is defined, not on the
   *   first call as Carbon's function-local static is.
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

  static _sphere = vec4.create();


  /**
   * Carbon's default visibility answer for a renderable.
   *
   * @carbon
   * @implemented
   * @param {EveUpdateContext} _updateContext Frame update context.
   * @returns {boolean} True for the base implementation.
   * @delegates ITr2Renderable#IsVisible
   */
  IsVisible(_updateContext)
  {
    return ITr2Renderable.prototype.IsVisible.call(this, _updateContext);
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildQuad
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
   * the SRT values when useSRT is set. EveChildQuad inherits it unchanged.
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
   * sets up. EveChildQuad inherits it unchanged.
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
   * sets up. EveChildQuad inherits it unchanged.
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
   * parent's for this frame. EveChildQuad inherits it unchanged.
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

// EveChildQuad_Blue.cpp: native exposure.
