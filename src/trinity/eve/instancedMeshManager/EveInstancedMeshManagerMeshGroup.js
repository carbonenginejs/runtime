// Source: trinity/trinity/Eve/EveInstancedMeshManager.h:193-207
import { type, meta } from "#schema";


/**
 * Carbon EveInstancedMeshManager::MeshGroup (private, h:193-207): one
 * provider registration inside a MeshData - the provider's instance array
 * and count, the sphere group and per-object data slot those instances use,
 * the provider's handle (so a swap-with-back removal can patch the moved
 * group's index), the retained material, and the picking owner.
 *
 * Carbon overlays `staticInstances` and `dynamicInstances` in an anonymous
 * union (h:196-200): one pointer, read as whichever element type the owning
 * MeshKey's `isDynamic` says. JavaScript has no unions, so `staticInstances`
 * is the one stored field and `dynamicInstances` is an accessor over it;
 * writing either name writes both, as in Carbon.
 */
@meta.define({
  notOwned: [
    "handle",
    "owner"
  ],"name":"EveInstancedMeshManager::MeshGroup","carbon":"EveInstancedMeshManager::MeshGroup"})
export class EveInstancedMeshManagerMeshGroup
{

  /** handle (MeshGroupHandle*). Carbon initializes it to nullptr. */
  @type.object.ref("EveInstancedMeshManager::DataHandle")
  handle = null;

  /**
   * staticInstances (const StaticPerInstanceData*): the provider's instance
   * array, read in place. Carbon initializes the union to nullptr.
   */
  @type.array("EveInstancedMeshManager::StaticPerInstanceData")
  staticInstances = null;

  /** Carbon: material (trinity/trinity/Eve/EveInstancedMeshManager.h:201), retained by Tr2EffectPtr. */
  @type.object.ref("Tr2Effect")
  material = null;

  /** count (uint32_t). */
  @type.uint32
  count = 0;

  /** sphereGroupIndex (uint32_t). */
  @type.uint32
  sphereGroupIndex = 0;

  /** perObjectDataIndex (uint32_t). */
  @type.uint32
  perObjectDataIndex = 0;

  /** ownerIndex (uint32_t): the picking owner's own index for this group. */
  @type.uint32
  ownerIndex = 0;

  /** owner (IRootPtr): the picking owner. */
  /** Carbon: owner (trinity/trinity/Eve/EveInstancedMeshManager.h:206).
   */
  @type.object.ref("IRoot")
  owner = null;

  /**
   * dynamicInstances (const DynamicPerInstanceData*): the union's other
   * member, the same storage as `staticInstances`.
   * @returns {Array|null}
   */
  get dynamicInstances()
  {
    return this.staticInstances;
  }

  /**
   * Writes the union's shared storage, which `staticInstances` also reads.
   *
   * @param {Array|null} value The instance data, or null.
   */
  set dynamicInstances(value)
  {
    this.staticInstances = value;
  }

}
