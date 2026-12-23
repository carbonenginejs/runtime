import { meta } from "#schema";
import { mat4 } from "#math/mat4";
// Source: trinity/trinity/Tr2ConstantBufferFormats.h
//   trinity/trinity/Tr2ConstantBufferFormats.cpp:40-66
//
// Carbon binds the per-frame blocks through two process-wide constant buffers
// and `FillAndSetConstants`: the vertex block to the vertex stage at
// `GetPerFrameVSStartRegister()`, the pixel block to the pixel stage at
// `GetPerFramePSStartRegister()` (`Tr2ConstantBufferFormats.cpp:54-66`). The
// layouts themselves are `CjsPerFrameLayouts`. Binding the records here makes
// the per-frame constants available to draws submitted through the abstraction layer.
//
// THE PER-FRAME BLOCKS NEED BUFFERS OF THEIR OWN, and taking them from
// `GetConstantBuffer` was a defect that cost a hull. Carbon holds two file
// statics here, `s_perFrameVSData` and `s_perFramePSData`
// (`Tr2ConstantBufferFormats.cpp:54-66`), while `GetConstantBuffer` reaches into
// `m_perObjectConstantBuffers` - a DIFFERENT array, for per-object data only.
// Borrowing it indexed the per-object array by REGISTER, so the per-frame vertex
// block (register 1) took the buffer the per-object PIXEL payload uses (shader
// type 1). One buffer, two registers, one frame: the second bind reused the
// first's arena region, and b4 handed the shader the frame's matrices where it
// expected `shipData`. The hull rendered blown-out white.
//
// Kept per CONTEXT rather than per module, which is the one deliberate
// difference from Carbon's statics: the handles are backend-neutral, but the
// implementation each one is created with is of its context's backend, and two
// contexts on different backends must not share one.
import { ShaderType } from "#consts/render-context";
import { Tr2RenderUtils } from "../Tr2RenderUtils.js";
import { PER_FRAME_PS, PER_FRAME_VS, Tr2Renderer } from "../Tr2Renderer.js";
import { Tr2ConstantBufferAL } from "../../../trinityal/Tr2ConstantBufferAL/index.js";


/** Carbon's `s_perFrameVSData` / `s_perFramePSData`, one pair per context. */
const perFrameBuffers = new WeakMap();


/** Static per-frame binding helpers from Carbon's constant-buffer formats. */
export class Tr2ConstantBufferFormats
{
  /**
   * Carbon Tr2PopulatePerFrameVSDataTransformations (cpp:14-30).
   *
   * @adapted gl-matrix reverses Carbon's view * projection operands.
   * @param {RawData} data Native per-frame vertex block to fill.
   * @returns {void}
   */
  static tr2PopulatePerFrameVSDataTransformations(data)
  {
    const { mat4_0 } = Tr2ConstantBufferFormats.scratch;
    data.Zero();
    data.SetAndTranspose("ViewMat", Tr2Renderer.GetViewTransform());
    data.SetAndTranspose("ProjectionMat", Tr2Renderer.GetProjectionTransform());
    mat4.multiply(mat4_0, Tr2Renderer.GetProjectionTransform(), Tr2Renderer.GetViewTransform());
    data.SetAndTranspose("ViewProjectionMat", mat4_0);
    data.SetWithoutTransposing("ViewInverseTransposeMat", Tr2Renderer.GetInverseViewTransform());
  }

  static scratch = { mat4_0: mat4.create() };

  /**
   * Carbon's `Tr2BindPerFrameVSData`.
   *
   * @param {object} data The scene's per-frame vertex `RawData`.
   * @param {object} renderContext The `Tr2RenderContext` to bind on.
   * @returns {boolean} Whether the block was bound.
   */
  static tr2BindPerFrameVSData(data, renderContext)
  {
    return Tr2ConstantBufferFormats._bindPerFrame(data, renderContext, ShaderType.VERTEX_SHADER, PER_FRAME_VS);
  }


  /**
   * Carbon's `Tr2BindPerFramePSData`.
   *
   * @param {object} data The scene's per-frame pixel `RawData`.
   * @param {object} renderContext The `Tr2RenderContext` to bind on.
   * @returns {boolean} Whether the block was bound.
   */
  static tr2BindPerFramePSData(data, renderContext)
  {
    return Tr2ConstantBufferFormats._bindPerFrame(data, renderContext, ShaderType.PIXEL_SHADER, PER_FRAME_PS);
  }


  /**
   * Uploads and binds one per-frame stage using its context-owned buffer.
   *
   * @param {RawData|null} data The per-frame record to upload.
   * @param {object} renderContext The context to upload and bind against.
   * @param {number} stage The `ShaderType` stage; its bit selects the binding.
   * @param {number} register The constant-buffer register.
   * @returns {boolean} False with no bytes or no buffer, otherwise whether the data was uploaded and bound.
   */
  static _bindPerFrame(data, renderContext, stage, register)
  {
    const bytes = data ? data.GetData() : null;

    if (!bytes || !bytes.byteLength) return false;

    const buffer = Tr2ConstantBufferFormats._perFrameBuffer(renderContext, stage);

    if (!buffer) return false;

    return Tr2RenderUtils.fillAndSetConstants(buffer, bytes, bytes.byteLength, 1 << stage, register, renderContext);
  }


  /**
   * The per-frame constant buffer for one stage, made once per context.
   *
   * @param {object} renderContext The `Tr2RenderContext` to create through.
   * @param {number} stage A `ShaderType`; only the two per-frame stages are used.
   * @returns {Tr2ConstantBufferAL} The stage's buffer, invalid until the first fill.
   */
  static _perFrameBuffer(renderContext, stage)
  {
    const held = perFrameBuffers.get(renderContext) ?? {};

    held[stage] ??= new Tr2ConstantBufferAL();
    perFrameBuffers.set(renderContext, held);

    return held[stage];
  }
}

meta.define("Tr2ConstantBufferFormats")(Tr2ConstantBufferFormats);
