
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2RenderNodeSprite2dScene.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { ITr2RenderNode } from "./ITr2RenderNode.js";

/** A render-graph node that draws a sprite scene into a destination texture, over an optional background node. */
@be.define({
  name: "Tr2RenderNodeSprite2dScene",
  // Tr2RenderNodeSprite2dScene.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ ITr2RenderNode ],
  // Tr2RenderNodeSprite2dScene_Blue.cpp:12-21, in Carbon's order.
  interfaces: [ ITr2RenderNode ],
  members: [
    [ be.ATTR, "background", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scene", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2RenderNodeSprite2dScene extends ITr2RenderNode
{

  /** m_scene (Tr2Sprite2dScenePtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Sprite2dScene")
  scene = null;

  /** m_background (ITr2RenderNodePtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2RenderNode")
  background = null;

  // Carbon Tr2RenderNodeSprite2dScene.cpp:8-26. The node refuses to run
  // without somewhere to draw and something to draw, and a background node
  // must validate against the same destinations before this one does - a
  // background that cannot render would otherwise be discovered mid-frame.
  //
  // Carbon asserts on an empty destination list and then returns false; an
  // assert is a debug-build stop, so this port returns false in both builds
  // and the caller decides how loudly to fail.
  //
  // Execute is not here: it draws the scene through the backend context.

  /**
   * Whether this node can run against the given destinations, requiring at
   * least one destination, a scene, and a background that validates first.
   *
   * @adapted Carbon asserts before returning false on an empty destination list; the port
   *   returns false without asserting and lets the caller decide.
   * @param {object[]} destinationDimensions The dimensions of each destination texture.
   * @param {string[]} outputs The names of the outputs asked for; unused.
   * @param {number} realTime Real time in Blue ticks, passed to the background.
   * @param {number} simTime Simulation time in Blue ticks, passed to the background.
   * @returns {boolean} False without a destination or a scene; with a background, its Validate result; otherwise true.
   * @carbon
   */
  Validate(destinationDimensions, outputs, realTime, simTime)
  {
    if (!destinationDimensions.length) return false;
    if (!this.scene) return false;

    if (this.background)
    {
      return this.background.Validate(destinationDimensions, [], realTime, simTime);
    }

    return true;
  }

  /**
   * Carbon: Tr2RenderNodeSprite2dScene::Execute (trinity/trinity/Tr2RenderNodeSprite2dScene.h:17), `void Execute( const Span<const Tr2TextureAL>& destinations, const Span<TempOutput>& outputs, Be::Time realTime, Be::Time simTime, const Tr2ProfileTimer& rootTimer, Tr2RenderContext& renderContext ) override`.
   *
   * @notImplemented not yet ported: executes the background with no outputs, binds the first destination as render
   *   target 0, unbinds the depth-stencil buffer, sets the full-screen viewport, then updates and renders the scene
   * @param {Tr2TextureAL[]} destinations Destination textures.
   * @param {object[]} outputs Temporary outputs (TempOutput).
   * @param {number} realTime Real time (Be::Time).
   * @param {number} simTime Simulation time (Be::Time).
   * @param {import("../../core/Tr2ProfileTimer.js").Tr2ProfileTimer} rootTimer The root profile timer, handed to the background.
   * @param {Tr2RenderContext} renderContext Render context.
   * @throws {Error} Always.
   * @carbon
   */
  Execute(destinations, outputs, realTime, simTime, rootTimer, renderContext)
  {
    throw new Error("Tr2RenderNodeSprite2dScene.Execute is not implemented in CarbonEngineJS.");
  }
}
