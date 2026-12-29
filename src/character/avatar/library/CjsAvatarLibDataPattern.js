import { meta, type } from "#schema";
import { IRoot } from "#blue";
import { vec4 } from "#math/vec4";

/**
 * One pattern a part may take, by name (`CjsAvatarPartDataEntry.pattern`): the pattern texture, whose R, G and B
 * select its three colours, the colours of areas 2 and 3 under it, its placement (offset x, y; repeat x, y) and its
 * rotation in degrees. Compose draws it as a patterned layer (`CjsAvatarSources`, the pattern operation). The library
 * holds these at the root, shared by both sexes (`CjsAvatarLibData.patterns`).
 *
 * Modelled on: EveSOFDataPattern (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:541-561)
 * A named pattern at the root of the data, its texture and the materials it targets.
 */
@meta.define({
  name: "CjsAvatarLibDataPattern",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "resFilePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "areaColors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "transform", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rotation", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataPattern extends IRoot
{

    /** The pattern's name, as a part names it. */
    @type.string
    name = "";

    /** The pattern texture's res path. */
    @type.path
    resFilePath = "";

    /** The three colours the texture's R, G and B select, linear. */
    @type.array("vec4")
    colors = [];

    /** The colours of areas 2 and 3 under the pattern, linear. */
    @type.array("vec4")
    areaColors = [];

    /** Its placement: offset x, y; repeat x, y. */
    @type.vec4
    transform = vec4.fromValues(0, 0, 1, 1);

    /** Its rotation, in degrees. */
    @type.float32
    rotation = 0;

}
