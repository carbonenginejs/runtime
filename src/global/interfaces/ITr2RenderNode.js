import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/ITr2RenderNode.h
import { CjsSchema, meta } from "../../blue/schema/index.js";
import { exposure as be } from "#be";


/** Dependency-free contract for one node in a Trinity render graph. */
export class ITr2RenderNode extends IRoot
{

  /**
   * Validates the node against its requested destinations and named outputs.
   *
   * @abstract
   * @carbon
   */
  Validate(_destinationDimensions, _outputs, _realTime, _simTime) {}

  /**
   * Executes the node into its requested destinations.
   *
   * @abstract
   * @carbon
   */
  Execute(_destinations, _outputs, _realTime, _simTime, _rootTimer, _renderContext) {}
}

CjsSchema.decorateMethod(ITr2RenderNode, "Validate", meta.abstract);
CjsSchema.decorateMethod(ITr2RenderNode, "Execute", meta.abstract);
be.interface("ITr2RenderNode")(ITr2RenderNode);
