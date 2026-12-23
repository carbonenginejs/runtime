// Source: trinity/trinity/RenderJob/TriStepRenderTexture.h
import { exposure as be } from "#be";
import { BeClasses } from "#exposure/registry";
import { ITr2TextureProvider } from "../../core/ITr2TextureProvider.js";
import { Tr2AtlasTexture } from "../../core/Tr2AtlasTexture.js";
import { Tr2DepthStencil } from "../../core/device/Tr2DepthStencil.js";
import { Tr2RenderTarget } from "../../core/device/Tr2RenderTarget.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { vec2 } from "#math/vec2";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";

/** A render step that draws a provided texture into the current target. */
@be.define({
  notOwned: [
    "texture"
  ],
  name: "TriStepRenderTexture",
  // TriStepRenderTexture.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    // Carbon's order (TriStepRenderTexture_Blue.cpp:68-76): one m_texture under three names.
    [ be.ATTR, "texture", be.READWRITE ],
    [ be.ATTR, "renderTarget", be.READWRITE, "texture" ],
    [ be.ATTR, "depthStencil", be.READWRITE, "texture" ],
    [ be.ATTR, "tlTexCoord", be.READWRITE ],
    [ be.ATTR, "brTexCoord", be.READWRITE ],
    [ be.ATTR, "textureSize", be.READ ],
    [ be.ATTR, "failClearColor", be.READWRITE ],
    [ be.METHOD, "__init__" ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderTexture extends TriRenderStep
{

  /** m_brTexCoord (Vector2) [READWRITE] */
  @type.vec2
  brTexCoord = vec2.fromValues(1, 1);

  /** m_failClearColor (unsigned) [READWRITE] */
  @type.uint32
  failClearColor = 0;

  /** m_textureSize (Vector2) [READ] */
  @type.vec2
  textureSize = vec2.create();

  /** m_tlTexCoord (Vector2) [READWRITE] */
  @type.vec2
  tlTexCoord = vec2.create();

  /** m_texture (ITr2TextureProviderPtr) [READWRITE]; also the "renderTarget" and "depthStencil" rows (TriStepRenderTexture_Blue.cpp:68-70). */
  @type.object.ref("ITr2TextureProvider")
  texture = null;

  /**
   * m_atlasTexture (Tr2AtlasTexturePtr), private (TriStepRenderTexture.h:35): the atlas texture SetTexture took, or null.
   * @carbon
   */
  _atlasTexture = null;

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD, TriStepRenderTexture_Blue.cpp:12-54): with no value, or None, it
   * leaves the step as it is; a render target, a depth stencil or any texture provider goes to SetTexture's provider
   * overload, an atlas texture to its atlas overload.
   *
   * @adapted any other value throws the TypeError Python raises, as a JS TypeError.
   * @param {object|null} [source=null] What the step draws.
   * @returns {void}
   * @throws {TypeError} When the value is none of those.
   */
  __init__(source = null)
  {
    if (source === null) return;

    if (BeClasses.DynamicCast(source, Tr2RenderTarget) || BeClasses.DynamicCast(source, Tr2DepthStencil) || BeClasses.DynamicCast(source, ITr2TextureProvider))
    {
      this.SetTexture__TextureProvider(source);
      return;
    }
    if (BeClasses.DynamicCast(source, Tr2AtlasTexture))
    {
      this.SetTexture__AtlasTexture(source);
      return;
    }
    throw new TypeError("Expected a Tr2RenderTarget, Tr2AtlasTexture, or TriTextureRes");
  }

  /**
   * Carbon: TriStepRenderTexture::SetTexture( ITr2TextureProvider* ) (TriStepRenderTexture.cpp:31-35).
   *
   * @param {object|null} tex The texture provider.
   * @returns {void}
   */
  SetTexture__TextureProvider(tex)
  {
    this._BlankOut();
    this.texture = tex;
  }

  /**
   * Carbon: TriStepRenderTexture::SetTexture( Tr2AtlasTexture* ) (TriStepRenderTexture.cpp:37-41).
   *
   * @param {Tr2AtlasTexture|null} tex The atlas texture.
   * @returns {void}
   */
  SetTexture__AtlasTexture(tex)
  {
    this._BlankOut();
    this._atlasTexture = tex;
  }

  /**
   * Carbon: TriStepRenderTexture::BlankOut (TriStepRenderTexture.cpp:25-29): drops both textures.
   *
   * @returns {void}
   * @carbon
   */
  _BlankOut()
  {
    this.texture = null;
    this._atlasTexture = null;
  }

  /**
   * Clears the target when the blit failed, so a missing texture shows as the
   * configured colour rather than as whatever was underneath.
   *
   * Carbon `ClearIfFail` (`TriStepRenderTexture.cpp:41-48`).
   *
   * @param {boolean} result Whether the blit drew.
   * @param {object} renderContext The context to clear through.
   * @returns {number} Always `RS_OK`; a failed blit is not a failed step.
   * @carbon
   */
  ClearIfFail(result, renderContext)
  {
    if (!result) renderContext.Clear({ clearColor: true, color: this.failClearColor });

    return TriRenderStep.Result.RS_OK;
  }

  /**
   * Blits the bound texture into the current target.
   *
   * Carbon `Execute` (`TriStepRenderTexture.cpp:50-71`) calls
   * `Tr2Renderer::DrawTexture` (`Tr2Renderer.cpp:780-791`), which adjusts the
   * coordinates to the viewport and draws through the renderer's one blitter;
   * nothing is drawn, and the step clears, until the renderer has prepared it. The provider must
   * supply GetTexture; the blitter receives its borrowed AL texture. As in the
   * native non-atlas branch, textureSize remains unchanged.
   *
   * NOT PORTED: the `m_atlasTexture` branch (`cpp:57-69`), which needs
   * `Tr2AtlasTexture.CalcSubTextureWindow`. Carbon's own version of that branch
   * dereferences `m_texture` rather than `m_atlasTexture` on `cpp:67` - a null
   * dereference on the only path that reaches it - so there is nothing here
   * worth transcribing until the atlas type exists.
   *
   * @adapted the m_atlasTexture branch (cpp:57-69) is not ported.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the texture draws through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    const source = this.texture;

    if (!source || !source.GetTexture()) return TriRenderStep.Result.RS_OK;

    const drawn = Tr2Renderer.drawTexture(renderContext, source.GetTexture(), { tlTexCoord: this.tlTexCoord, brTexCoord: this.brTexCoord });

    return this.ClearIfFail(drawn, renderContext);
  }

}
