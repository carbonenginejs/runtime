import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/ITr2RenderNode.h
import { be } from "#schema";


/** Dependency-free contract for one node in a Trinity render graph. */
@be.interface("ITr2RenderNode")
export class ITr2RenderNode extends IRoot
{

  /**
   * Validates the node against its requested destinations and named outputs.
   *
   * @abstract
   * @param {object[]} _destinationDimensions The dimensions of each destination texture.
   * @param {string[]} _outputs The names of the outputs the caller asks for.
   * @param {number} _realTime Real time in Blue ticks.
   * @param {number} _simTime Simulation time in Blue ticks.
   * @returns {boolean} Whether the node can execute, from the concrete node.
   * @carbon
   */
  @be.abstract
  Validate(_destinationDimensions, _outputs, _realTime, _simTime)
  {
  }

  /**
   * Executes the node into its requested destinations.
   *
   * @abstract
   * @param {object[]} _destinations The destination textures.
   * @param {object[]} _outputs The temporary outputs the node fills.
   * @param {number} _realTime Real time in Blue ticks.
   * @param {number} _simTime Simulation time in Blue ticks.
   * @param {object} _rootTimer The profile timer of the step that runs the node.
   * @param {object} _renderContext The render context the node executes through.
   * @carbon
   */
  @be.abstract
  Execute(_destinations, _outputs, _realTime, _simTime, _rootTimer, _renderContext)
  {
  }
}
