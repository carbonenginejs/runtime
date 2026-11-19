import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/SplineTunnelGroup.h
// Promoted to hand-maintained source 2026-07-23 (Carbon-verified property shell; schema eve/child/behaviors/SplineTunnel.json.).
import { type } from "#schema";

/**
 * SplineTunnel (eve/child/behaviors) - generated from schema shapeHash d53f1701....
 *
 * @carbon
 */
@meta.define("SplineTunnel")
export class SplineTunnel
{

  /**
   * tunnelID (int)
   *
   * @carbon
   */
  @type.int32
  tunnelID = -1;

  /**
   * tunnelGroupType (int)
   *
   * @carbon
   */
  @type.int32
  tunnelGroupType = 0;

  /**
   * splinePoints (std::vector<SplineTunnelPoint>)
   *
   * @carbon
   */
  @type.object.embed.array("SplineTunnelPoint")
  splinePoints = [];

  /**
   * cylWidth (float)
   *
   * @carbon
   */
  @type.float32
  cylWidth = 20;

  /**
   * accelerationMultiplier (float). Carbon leaves it unset.
   *
   * @carbon
   */
  @type.float32
  accelerationMultiplier = 0;

  /**
   * pullSize (float)
   *
   * @carbon
   */
  @type.float32
  pullSize = 50;

  /**
   * pointOfNoReturnSize (float)
   *
   * @carbon
   */
  @type.float32
  pointOfNoReturnSize = 20;

}
