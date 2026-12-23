// Source: trinity/trinity/RenderJob/TriStepRenderEffect.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { vec2 } from "#math/vec2";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";

/** A render step that draws a full-screen effect with an optional shader buffer. */
@be.define({
  notOwned: [
    "shaderBuffer",
    "effect"
  ],
  name: "TriStepRenderEffect",
  // TriStepRenderEffect.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "effect", be.READWRITE ],
    [ be.ATTR, "shaderBuffer", be.READWRITE ],
    [ be.ATTR, "tlTexCoord", be.READWRITE ],
    [ be.ATTR, "brTexCoord", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 2 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderEffect extends TriRenderStep
{

  /** m_shaderBuffer (Tr2ShaderBufferPtr) [READWRITE] */
  @type.object.ref("Tr2ShaderBuffer")
  shaderBuffer = null;

  /** m_brTexCoord (Vector2) [READWRITE] */
  @type.vec2
  brTexCoord = vec2.fromValues(1, 1);

  /** m_effect (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_tlTexCoord (Vector2) [READWRITE] */
  @type.vec2
  tlTexCoord = vec2.create();

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {Tr2Effect|null} [effect] The effect drawn over the screen quad.
   * @param {Tr2ShaderBuffer|null} [shaderBuffer] The shader buffer applied before the draw.
   */
  __init__(effect = null, shaderBuffer = null)
  {
    this.effect = effect;
    this.shaderBuffer = shaderBuffer;
  }

  /**
   * Applies the shader buffer, then draws the effect over a screen quad.
   *
   * Carbon `Execute` (`TriStepRenderEffect.cpp:27-40`): apply the buffer if
   * there is one, then `Tr2Renderer::DrawTexture( renderContext, m_effect,
   * m_tlTexCoord, m_brTexCoord )`. That overload adjusts the texture
   * coordinates to the viewport and hands them to `Tr2Blitter::Draw`
   * (`Tr2Renderer.cpp:806-817`); nothing is drawn until the renderer has prepared its blitter.
   *
   * THE ORDER IS CARBON'S AND IT MATTERS: the buffer is applied BEFORE the
   * draw, because the draw runs every pass of the effect and each pass reads
   * whatever the buffer bound.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the buffer applies and the effect draws through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    if (!this.effect) return TriRenderStep.Result.RS_OK;

    if (this.shaderBuffer) this.shaderBuffer.ApplyBuffer(renderContext);

    Tr2Renderer.DrawTexture__EffectTexCoords(renderContext, this.effect, this.tlTexCoord, this.brTexCoord);

    return TriRenderStep.Result.RS_OK;
  }

}
