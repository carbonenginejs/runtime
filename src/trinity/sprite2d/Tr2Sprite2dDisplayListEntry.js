// Source: trinity/trinity/Sprite2d/Tr2Sprite2dDisplayList.h:23-43
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dDisplayList.cpp:121-139
// Carbon's nested struct Tr2Sprite2dDisplayList::Entry; split out of
// Tr2Sprite2dDisplayList.js so the class is findable by its own name.
import { vec4 } from "#math/vec4";
import { meta } from "#schema";
import { mat4 } from "#math/mat4";
import { ShaderType, Topology, Tr2ColorSpace } from "#consts/render-context";
import { Tr2RenderUtils } from "../core/Tr2RenderUtils.js";
import { PER_OBJECT_VS_GUI } from "../core/Tr2Renderer.js";

/** Carbon's nested Tr2Sprite2dDisplayList::Entry render callback. */
@meta.define({"name":"Tr2Sprite2dDisplayList::Entry","carbon":"Tr2Sprite2dDisplayList::Entry"})
export class Tr2Sprite2dDisplayListEntry
{
  /** job (TriRenderJobPtr): a render job to run in place of a draw call */
  job = null;
  /** numVertices (uint32_t) */
  numVertices = 0;
  /** startIndex (uint32_t) */
  startIndex = 0;
  /** primitiveCount (uint32_t) */
  primitiveCount = 0;
  /** texelSize0 (Vector4) */
  texelSize0 = vec4.create();
  /** texelSize1 (Vector4) */
  texelSize1 = vec4.create();
  /** texture0 (Tr2AtlasTexturePtr) */
  texture0 = null;
  /** texture1 (Tr2AtlasTexturePtr) */
  texture1 = null;
  /** textureRegisters (uint32_t[2]) */
  textureRegisters = [ 0, 1 ];
  /** bindTextures (bool): whether to bind texture0 and texture1; false only for an override effect. */
  bindTextures = true;
  /** colorSpace (Tr2RenderContextEnum::ColorSpace) */
  colorSpace = Tr2ColorSpace.COLOR_SPACE_LINEAR;
  /** effect (Tr2EffectPtr) */
  effect = null;
  /** transformArray (Matrix[TR2_SS_MAX_TRANSFORM_COUNT]) */
  transformArray = Array.from({ length: 32 }, () => mat4.create()); // alloc: per-instance transform palette, retained for subsequent draws
  /** Carbon's public Entry::m_uiTransformsCb (Tr2Sprite2dDisplayList.h:38): the scene's transform constant buffer. @type {object|null} */
  uiTransformsCb = null;
  /** transformArray packed and transposed for the constant buffer */
  _transposedTransforms = new Float32Array(32 * 16); // alloc: per-instance packed matrix palette, not a vector

  /**
   * Binds replay textures after the effect, then uploads transforms and draws.
   * Carbon: Entry::SubmitGeometry (trinity/Sprite2d/Tr2Sprite2dDisplayList.cpp:61-85; 1bcd480b).
   * @adapted Typed arrays replace the native stack matrix array.
   * @param {Tr2RenderContext} context The render context the textures, constants and draw go to.
   */
  SubmitGeometry(context)
  {
    for (let i = 0; i < 32; i++) mat4.transpose(this._transposedTransforms.subarray(i * 16, (i + 1) * 16), this.transformArray[i]);
    if (this.bindTextures)
    {
      context.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, this.textureRegisters[0], this.texture0 ? this.texture0.GetTexture() : null, this.colorSpace);
      context.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, this.textureRegisters[1], this.texture1 ? this.texture1.GetTexture() : null, this.colorSpace);
    }
    Tr2RenderUtils.fillAndSetConstants(this.uiTransformsCb, this._transposedTransforms, this._transposedTransforms.byteLength, 1 << ShaderType.VERTEX_SHADER, PER_OBJECT_VS_GUI, context);
    context.SetTopology(Topology.TOP_TRIANGLES);
    context.DrawIndexedPrimitive(this.numVertices, this.startIndex, this.primitiveCount);
  }
}
