// Source: trinity/trinity/RenderJob/TriStepRenderTexture.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { vec2 } from "#math/vec2";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";

/** A render step that draws a provided texture into the current target. */
@be.define({
  name: "TriStepRenderTexture",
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
  @type.object.ref.weak("ITr2TextureProvider")
  texture = null;

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD): a render target, a depth stencil or any texture provider each
   * becomes m_texture through SetTexture (TriStepRenderTexture_Blue.cpp:12-54, TriStepRenderTexture.cpp:31-35).
   *
   * @adapted the Tr2AtlasTexture branch is not ported (no atlas type), so any value is taken as the provider.
   */
  __init__(source = null)
  {
    this.texture = source;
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
   * @adapted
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
