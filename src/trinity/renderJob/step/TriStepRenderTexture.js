import { CjsGraph } from "../../../global/graph/CjsGraph.js";
// Source: trinity/trinity/RenderJob/TriStepRenderTexture.h
import { exposure as be } from "#be";
import { Tr2RenderTarget } from "../../core/device/Tr2RenderTarget.js";
import { Tr2DepthStencil } from "../../core/device/Tr2DepthStencil.js";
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
    [ be.ATTR, "brTexCoord", be.READWRITE ],
    [ be.ATTR, "failClearColor", be.READWRITE ],
    [ be.ATTR, "textureSize", be.READ ],
    [ be.ATTR, "tlTexCoord", be.READWRITE ],
    [ be.ATTR, "depthStencil", be.READWRITE ],
    [ be.ATTR, "renderTarget", be.READWRITE ],
    [ be.ATTR, "texture", be.READWRITE ],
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

  /** m_texture (ITr2TextureProviderPtr) [READWRITE] */
  @type.object.ref.weak("ITr2TextureProvider")
  depthStencil = null;

  /** m_texture (ITr2TextureProviderPtr) [READWRITE] */
  @type.object.ref.weak("ITr2TextureProvider")
  renderTarget = null;

  /** m_texture (ITr2TextureProviderPtr) [READWRITE] */
  @type.object.ref.weak("ITr2TextureProvider")
  texture = null;

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD).
   *
   * @adapted
   */
  __init__(source = null)
  {
    this.texture = null;
    this.renderTarget = null;
    this.depthStencil = null;
    if (CjsGraph.cast(source, Tr2RenderTarget)) this.renderTarget = source;
    else if (CjsGraph.cast(source, Tr2DepthStencil)) this.depthStencil = source;
    else this.texture = source;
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
    const source = this.renderTarget ?? this.depthStencil ?? this.texture;

    if (!source || !source.GetTexture()) return TriRenderStep.Result.RS_OK;

    const drawn = Tr2Renderer.drawTexture(renderContext, source.GetTexture(), { tlTexCoord: this.tlTexCoord, brTexCoord: this.brTexCoord });

    return this.ClearIfFail(drawn, renderContext);
  }

}
