import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/ITr2VisualizationModeRenderer.h:16-27
import { meta } from "#schema";
import { exposure as be } from "#be";

/** Native visualization-mode contract; IRoot has no JavaScript base class. */
export class ITr2VisualizationModeRenderer extends IRoot
{
  /**
   * Selects the renderer-specific visualization mode
   * (ITr2VisualizationModeRenderer.h:27).
   *
   * @abstract
   * @param {number} _visualizationMode Renderer-specific mode value.
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  SetVisualizationMode(_visualizationMode)
  {
  }
}

be.interface("ITr2VisualizationModeRenderer")(ITr2VisualizationModeRenderer);
