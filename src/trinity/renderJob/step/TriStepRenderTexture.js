// Source: trinity/trinity/RenderJob/TriStepRenderTexture.h
import { exposure as be } from "#be";
import { Tr2AtlasTexture } from "../../core/Tr2AtlasTexture.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";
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
    [ be.ATTR, "failClearColor", be.READWRITE ]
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
   * Without a provider texture, an atlas texture draws its sub-window of the
   * coordinates (cpp:59-71), from `m_texture` as Carbon has it: see the mark.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the texture draws through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    const source = this.texture;
    if (source && source.GetTexture())
    {
      const drawn = Tr2Renderer.drawTexture(renderContext, source.GetTexture(), { tlTexCoord: this.tlTexCoord, brTexCoord: this.brTexCoord });
      return this.ClearIfFail(drawn, renderContext);
    }

    const atlas = this._atlasTexture;
    if (atlas && atlas.GetTexture())
    {
      const width = atlas.GetWidth(), height = atlas.GetHeight(), tl = this.tlTexCoord, br = this.brTexCoord;
      const { vec4_0, vec2_0, vec2_1 } = TriStepRenderTexture.scratch;
      atlas.CalcSubTextureWindow(vec4_0, tl[0] * width, tl[1] * height, (br[0] - tl[0]) * width, (br[1] - tl[1]) * height);
      vec2.set(vec2_0, vec4_0[0], vec4_0[1]);
      vec2.set(vec2_1, vec4_0[0] + vec4_0[2], vec4_0[1] + vec4_0[3]);
      // Bug (TriStepRenderTexture.cpp:69; Carbon known defect CE-395): the atlas branch draws from m_texture, which
      // SetTexture( Tr2AtlasTexture* ) has just cleared (cpp:37-41), so it dereferences null; here it throws.
      const drawn = Tr2Renderer.drawTexture(renderContext, this.texture.GetTexture(), { tlTexCoord: vec2_0, brTexCoord: vec2_1 });
      return this.ClearIfFail(drawn, renderContext);
    }

    return TriRenderStep.Result.RS_OK;
  }

  /** Execute's atlas sub-window and its corners. */
  static scratch = { vec4_0: vec4.create(), vec2_0: vec2.create(), vec2_1: vec2.create() };

}
