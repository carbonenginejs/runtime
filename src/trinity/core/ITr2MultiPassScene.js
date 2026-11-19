import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Include/ITr2MultiPassScene.h:16-44
import { meta } from "#schema";
import { PassType, RenderPassResult } from "../generated/include/enums.js";
import { exposure as be } from "#be";

/** Native multi-pass scene contract; IRoot has no JavaScript base class. */
export class ITr2MultiPassScene extends IRoot
{
  /**
   * Renders one pass (ITr2MultiPassScene.h:43-44).
   *
   * @abstract
   * @param {number} _pass Native PassType value.
   * @param {Tr2RenderContext} _renderContext Active render context.
   * @returns {number} Native RenderPassResult value.
   * @carbon
   */
  @meta.abstract
  RenderPass(_pass, _renderContext)
  {
  }

  /** @carbon */
  static PassType = PassType;
  /** @carbon */
  static RenderPassResult = RenderPassResult;
}

be.interface("ITr2MultiPassScene")(ITr2MultiPassScene);
