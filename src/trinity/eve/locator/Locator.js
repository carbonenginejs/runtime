// Source: trinity/trinity/Eve/SpaceObject/Utils/EveLocatorSets.h
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";


/**
 * Attachment point held as decomposed position, orientation, scale and bone
 * index, as stored inside a locator set.
 * Native 64-bit size 48; offsets and storage types: trinity/trinity/
 * Eve/SpaceObject/Utils/EveLocatorSets.h:10-17; Eve/SpaceObject/Utils/EveLocatorSets.cpp:32-39.
 *
 * @carbon
 */
@meta.define({
  name: "Locator",
  members: [
    [ meta.ATTR, "position", meta.PERSIST ],
    [ meta.ATTR, "direction", meta.PERSIST ],
    [ meta.ATTR, "scale", meta.PERSIST ],
    [ meta.ATTR, "boneIndex", meta.PERSIST ],
    [ meta.ATTR, "partTag", meta.PERSIST ]
  ]
})
@meta.struct.define({ size: 48 })
export class Locator
{
  /** @carbon */
  @meta.struct.FLOAT32_3(0)
  position = vec3.create();

  /** @carbon */
  @meta.struct.FLOAT32_4(12)
  @type.quat
  direction = quat.create();

  /** @carbon */
  @meta.struct.FLOAT32_3(28)
  scale = vec3.fromValues(1, 1, 1);

  /** @carbon */
  @meta.struct.INT32_1(40)
  boneIndex = -1;

  /**
   * Carbon modular-object ownership tag for this locator record.
   *
   * @carbon
   */
  @meta.struct.UINT32_1(44)
  partTag = 0;
}
