import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionAttributeModifiers/IEveDistributionModifier.h
// Promoted to hand-maintained source 2026-07-23 (Carbon-verified property shell; schema eve/distribution/attributeModifiers/InitialPlacement.json.).
import { type } from "#schema";
import { PlacementDataWithIdentifier } from "../../PlacementDataWithIdentifier.js";

/**
 * Pairs one pooled distribution placement with the timeout that controls when its location may be triggered again.
 *
 * @carbon
 */
@meta.define("InitialPlacement")
export class InitialPlacement
{

  /**
   * placement (PlacementDataWithIdentifier), embedded by value (IEveDistributionModifier.h:48).
   *
   * @carbon
   */
  @type.object.embed("PlacementDataWithIdentifier")
  placement = new PlacementDataWithIdentifier();

  /**
   * timeOutDuration (float)
   *
   * @carbon
   */
  @type.float32
  timeOutDuration = 0;

}
