// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildPartData.h
//   struct PartData, nested in EveChildPartData; flattened for JS.
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";


/**
 * One modular-object part's logical transform and local-space bounds.
 *
 * Carbon declares this as EveChildPartData::PartData. The JavaScript class is
 * exported under a legal identifier while retaining that nested schema name.
 */
@meta.define({
  "name":"EveChildPartData::PartData",
  "carbon":"EveChildPartData::PartData",
  members: [
    [ meta.ATTR, "partId", meta.PERSIST ],
    [ meta.ATTR, "position", meta.PERSIST ],
    [ meta.ATTR, "rotation", meta.PERSIST ],
    [ meta.ATTR, "scale", meta.PERSIST ],
    [ meta.ATTR, "boundingSphere", meta.PERSIST ]
  ]
})
export class EveChildPartDataPartData
{
  @type.uint32
  partId = 0;

  @type.vec3
  position = vec3.create();

  @type.quat
  rotation = quat.create();

  @type.vec3
  scale = vec3.fromValues(1, 1, 1);

  /** Packed CcpMath::Sphere: xyz center and w radius. */
  @type.vec4
  boundingSphere = vec4.create();
}
