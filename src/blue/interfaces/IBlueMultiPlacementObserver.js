import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/IBluePlacementObserver.h:46-51
// Source: blue/src/IBluePlacementObserver_Blue.cpp:7
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/**
 * Receives multiple forward vectors and positions from another subsystem.
 * Carbon derives this interface from IRoot; JavaScript uses a plain class.
 */
export class IBlueMultiPlacementObserver extends IRoot
{
  /**
   * Receives the caller's ordered placement records.
   * Native signature: void UpdatePlacements(const PositionDescriptionVector& positions) = 0.
   *
   * @abstract
   * @param {Array<import("./PositionDescription.js").PositionDescription>} _positions The caller's records, adapting std::vector<PositionDescription>.
   * @returns {void}
   * @carbon
   */
  UpdatePlacements(_positions)
  {
  }
}

CjsSchema.decorateMethod(IBlueMultiPlacementObserver, "UpdatePlacements", meta.abstract);
// Carbon defines an IID, not a class factory. JavaScript registers the interface
// constructor so named declarations and nominal composition resolve one identity.
be.interface("IBlueMultiPlacementObserver")(IBlueMultiPlacementObserver);
