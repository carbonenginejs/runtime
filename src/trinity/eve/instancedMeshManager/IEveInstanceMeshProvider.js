import { meta } from "#schema";
// Source: trinity/trinity/Eve/EveInstancedMeshManager.h:297-302


/**
 * Carbon IEveInstanceMeshProvider (EveInstancedMeshManager.h:297-300): the
 * component interface registered as "InstancedMeshProvider" (h:302). Every
 * frame EveInstancedMeshManager.CollectMeshes asks each registered provider
 * to register what it has not yet registered.
 *
 * @carbon
 */
@meta.define("IEveInstanceMeshProvider")
export class IEveInstanceMeshProvider
{

  /**
   * Carbon's `virtual void AddMeshesToManager( EveInstancedMeshManager& manager ) = 0`.
   *
   * @abstract
   * @param {EveInstancedMeshManager} _manager The manager collecting this frame.
   * @carbon
   */
  @meta.abstract
  AddMeshesToManager(_manager)
  {
  }

}
