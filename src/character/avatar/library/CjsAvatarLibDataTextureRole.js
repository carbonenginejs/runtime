import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { TextureRolePlan } from "../compose/composeVocabulary.js";

/**
 * One texture role: what a map whose name ends in a suffix is. The generic holds these keyed by `name`
 * (`CjsAvatarLibDataGeneric.textureRoles`); the data manager decodes each part's maps against them once at install
 * (`CjsAvatarLibDataMgr`), into the roles compose reads.
 *
 * Ours: Carbon reads no role from a map's file name.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataTextureRole",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "families", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "property", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "channels", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "operation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "inputOf", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "plan", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "covered", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataTextureRole extends IRoot
{

    /** How a role's layer meets what is under it (`plan`): `replace`, drawn over it; `add`, added to it. */
    static Plan = TextureRolePlan;

    /** The suffix (`d`, `n`), or `<family>_<suffix>` for a role of that family alone (`comp_z`). */
    @type.string
    name = "";

    /** The name prefixes it is sourced for (`comp`, `colorize`). */
    @type.string.array()
    families = [];

    /** The effect texture parameter the composed map feeds (`DiffuseMap`). */
    @type.string
    property = "";

    /** What each of the file's channels holds, by channel `name` (`rgb`, `a`). */
    @type.list("CjsDataString")
    channels = new BlueList();

    /** The generic's operation that draws it; empty for an input of another role's. */
    @type.string
    operation = "";

    /** The role whose operation takes it as an input (`l`); empty for none. */
    @type.string
    inputOf = "";

    /** How its layer meets what is under it (`Plan`): `replace` or `add`. */
    @type.enum("Plan")
    @type.string
    plan = "";

    /** Whether it is drawn through the same part's diffuse coverage when the part has a diffuse. */
    @type.boolean
    covered = false;

}
