import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/ProcessLifetime.h
import { type } from "#schema";


/**
 * Per-agent scratch record for the ProcessLifetime behavior: which tunnel the
 * agent is assigned, how far along that tunnel it is, and whether it has spawned
 * or already used its entry and exit tunnels.
 *
 * @carbon
 */
@meta.define("ProcessLifetimeData")
export class ProcessLifetimeData
{
  /** @carbon */
  @type.boolean
  hasUsedEntryTunnel = false;

  /** @carbon */
  @type.boolean
  hasUsedExitTunnel = false;

  /** @carbon */
  @type.int32
  assignedLifeTimeTunnel = 0;

  /** @carbon */
  @type.int32
  tunnelPoint = 0;

  /** @carbon */
  @type.boolean
  hasSpawned = false;
}
