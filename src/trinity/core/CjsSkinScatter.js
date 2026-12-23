import { IRoot } from "#exposure/IRoot";
import { meta, type } from "#schema";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";
import { PixelFormat, Tr2GpuUsage } from "#consts/render-context";
import { RenderingMode } from "#consts/graphics";
import { Tr2Renderer } from "./Tr2Renderer.js";
import { Tr2RenderContextBase } from "./context/Tr2RenderContextBase.js";
import { Tr2Effect } from "../shader/Tr2Effect.js";

/** The technique a material draws its separable specular with, and that marks it for the pass (Tr2SSSSS.cpp:76). */
const SSSSS = "SSSSS";

/** The blur: our skin scatter filter (shaders/custom/postprocess/skinscatter.fx). */
const SKIN_SCATTER_EFFECT_PATH = "res:/graphics/effect/cjs/postprocess/skinscatter.fx";

/** Tr2SSSSS's recombine, which this pass shares (Tr2SSSSS.cpp:176). */
const RECOMBINE_EFFECT_PATH = "res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSRecombine.fx";

/**
 * Screen-space skin scattering with a filter of our own: the main view's second option beside Tr2SSSSS, which it
 * follows in all but the blur. Each frame the materials with an SSSSS technique draw their separable specular into a
 * target of its own; the opaque colour is blurred horizontally into the scene colour and vertically back into the
 * opaque copy; the specular is recombined on top. The blur spreads Tr2SSSSS's skin profile over `width` metres at
 * each pixel's view depth and keeps it on skin of about the same depth. With `filter` off it is skipped, so the
 * specular is drawn and recombined alone and skin keeps its highlights when the main view scatters none.
 *
 * Modelled on: Tr2SSSSS (trinity/trinity/Tr2SSSSS.cpp:66-185)
 */
@meta.define({ name: "CjsSkinScatter", inherit: [ IRoot ], interfaces: [ IRoot ] })
export class CjsSkinScatter extends IRoot
{

  /** Whether the skin is blurred; off, the pass draws the separable specular and recombines it alone. */
  @type.boolean
  filter = true;

  /**
   * The blur's width in metres: how far from a pixel the profile's widest taps reach in the world. A different unit
   * from Tr2SSSSS's `subSurfaceScatteringWidth`, which scales the step of its own blur.
   */
  @type.float32
  width = 0.003;

  /** The profile's strength per channel, the scene Tr2SSSSS's `subSurfaceFrontScatterColor`, which the driver copies here. */
  @type.color
  subSurfaceFrontScatterColor = vec4.fromValues(1, 1, 1, 1);

  /** Whether this frame's batches hold an SSSSS technique. */
  @type.boolean
  hasSSSSSInScene = false;

  /** The blur, made on first use. */
  @type.object.ref("Tr2Effect")
  _blurEffect = null;

  /** Tr2SSSSS's recombine, made on first use. */
  @type.object.ref("Tr2Effect")
  _recombineEffect = null;

  /**
   * Runs the pass when an SSSSS technique is in the batches: the separable specular into a pooled R16G16B16A16_FLOAT
   * target; with `filter` on, the blur in x from the opaque copy into the scene colour and in y back into the opaque
   * copy; then the specular recombined over the opaque copy into the scene colour. Tr2SSSSS's signature, so the
   * driver calls either at one place.
   *
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {object} batches The scene's primary opaque accumulator.
   * @param {object} colorMap The scene colour.
   * @param {object} opaqueColorMap The opaque colour copy.
   * @param {object} depthMap The scene depth.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @returns {void}
   */
  SetupScreenSpaceSubSurfaceScattering(renderContext, batches, colorMap, opaqueColorMap, depthMap, gpuResourcePool)
  {
    this.hasSSSSSInScene = Tr2RenderContextBase.TechniqueInBatch(batches.GetGdprBatches(), SSSSS) || Tr2RenderContextBase.TechniqueInBatch(batches.GetBatches(), SSSSS);
    if (!this.hasSSSSSInScene)
    {
      return;
    }

    const esm = renderContext.GetEffectStateManager();
    const seprableSpecularColorMap = gpuResourcePool.GetTempTexture__WidthHeight("SeprableSpecularColorMap", colorMap.GetWidth(), colorMap.GetHeight(),
      PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE);
    const specular = seprableSpecularColorMap.Get();

    // The separable specular (Tr2SSSSS.cpp:84-108).
    esm.PushViewport();
    esm.PushRenderTarget__TextureAL(specular);
    esm.UpdateRenderTargetViewport(specular.GetWidth(), specular.GetHeight());
    renderContext.Clear({ clearColor: true, color: 0 });

    esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
    renderContext.RenderBatches(batches, SSSSS);

    esm.PopRenderTarget();
    esm.PopViewport();

    if (this.filter)
    {
      if (this._blurEffect === null)
      {
        this._blurEffect = new Tr2Effect();
        this._blurEffect.SetEffectPathName(SKIN_SCATTER_EFFECT_PATH);
      }

      const blur = this._blurEffect;
      blur.SetParameter("ScatterWidth", this.width);
      blur.SetParameter__Vector4("ScatterStrength", this.subSurfaceFrontScatterColor);
      blur.SetParameter__TextureAL("DepthMap", depthMap);
      blur.SetParameter__TextureAL("SeprableSpecularMap", specular);

      // Blur x, from the opaque copy into the scene colour (Tr2SSSSS.cpp:131-139).
      blur.SetParameter__Vector2("ScatterDirection", CjsSkinScatter._directionX);
      blur.SetParameter__TextureAL("BlitCurrent", opaqueColorMap);
      Tr2Renderer.drawScreenQuad(renderContext, blur);

      // Blur y, from the scene colour back into the opaque copy (Tr2SSSSS.cpp:142-164).
      esm.PushViewport();
      esm.PushRenderTarget__TextureAL(opaqueColorMap);
      esm.UpdateRenderTargetViewport(opaqueColorMap.GetWidth(), opaqueColorMap.GetHeight());

      blur.SetParameter__Vector2("ScatterDirection", CjsSkinScatter._directionY);
      blur.SetParameter__TextureAL("BlitCurrent", colorMap);
      Tr2Renderer.drawScreenQuad(renderContext, blur);

      esm.PopRenderTarget();
      esm.PopViewport();

      blur.SetParameter__TextureAL("BlitCurrent", null);
      blur.SetParameter__TextureAL("DepthMap", null);
      blur.SetParameter__TextureAL("SeprableSpecularMap", null);
    }

    // The specular recombined over the opaque copy into the scene colour (Tr2SSSSS.cpp:170-184).
    if (this._recombineEffect === null)
    {
      this._recombineEffect = new Tr2Effect();
      this._recombineEffect.StartUpdate();
      this._recombineEffect.SetEffectPathName(RECOMBINE_EFFECT_PATH);
      this._recombineEffect.EndUpdate();
    }

    this._recombineEffect.SetParameter__TextureAL("BlitCurrent", opaqueColorMap);
    this._recombineEffect.SetParameter__TextureAL("SeprableSpecularMap", specular);
    Tr2Renderer.drawScreenQuad(renderContext, this._recombineEffect);
    this._recombineEffect.SetParameter__TextureAL("SeprableSpecularMap", null);

    gpuResourcePool.Free(seprableSpecularColorMap);
  }

  /** The horizontal pass's direction. */
  static _directionX = vec2.fromValues(1, 0);

  /** The vertical pass's direction. */
  static _directionY = vec2.fromValues(0, 1);

}
