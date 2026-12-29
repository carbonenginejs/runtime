import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsCharacterDataString } from "./CjsCharacterDataString.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { TextureRolePlan } from "../compose/composeVocabulary.js";

/**
 * One paper doll texture role: what a map whose name ends in a suffix is (`CjsCharacterTextureRoles.lookup`). The
 * generic holds these in a list keyed by `name` (`CjsCharacterGeneric.textureRoles`); the shipped defaults are
 * `avatar/data/defaults/generic.js`, which says what each value means and cites each entry's sources.
 *
 * Ours (no Carbon counterpart): Carbon ships no paper doll, and the client's is Python.
 */
@meta.define({
  name: "CjsCharacterDataTextureRole",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "families", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "property", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "channels", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "operation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "inputOf", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "plan", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "covered", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "source", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "derived", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataTextureRole extends ICjsGraphRoot
{

    /**
     * How a role's layer meets what is under it (`plan`; `CjsAvatarSources.getLayers` orders a region's layers by it):
     * `replace`, drawn over it; `add`, added to it, after the region's replacements.
     */
    static Plan = TextureRolePlan;

    /** The suffix (`d`, `n`), or `<family>_<suffix>` for a role of that family alone (`comp_z`). */
    @type.string
    name = "";

    /** The name prefixes it is sourced for (`comp`, `colorize`). */
    @type.list("CjsCharacterDataString")
    families = new BlueList();

    /** The effect texture parameter the composed map feeds (`DiffuseMap`). */
    @type.string
    property = "";

    /** What each of the file's channels holds, by channel `name` (`rgb`, `a`). */
    @type.list("CjsDataString")
    channels = new BlueList();

    /** The generic's operation (`CjsAvatarDataOperation`) that draws it; empty for an input of another role's. */
    @type.string
    operation = "";

    /** The role whose operation takes it as an input (`l`); empty for none. */
    @type.string
    inputOf = "";

    /** How its layer meets what is under it (`Plan`): `replace` (drawn over it) or `add` (added to it). */
    @type.enum("Plan")
    @type.string
    plan = "";

    /** Whether it is drawn through the same option's diffuse coverage when the option has a diffuse. */
    @type.boolean
    covered = false;

    /** Where each fact is read. */
    @type.string
    source = "";

    /** The facts no source states; empty for none. */
    @type.string
    derived = "";

}
