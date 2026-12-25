import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { vec2 } from "#math/vec2";

/**
 * One dependant mesh the paper doll draws with a garment's diffuse (`CjsAvatarRules.meshDependantStates`).
 * The generic holds these in a list keyed by `path` (`CjsCharacterGeneric.meshDependants`); the shipped defaults are
 * `avatar/data/defaults/generic.js`. Its areas take the setup the catalogue resolves for its category
 * (`CjsAvatarDataMgr.GetModelAreaData`).
 *
 * Ours (no Carbon counterpart): the client's paper doll is Python.
 */
@meta.define({
  name: "CjsCharacterDataMeshDependant",
  members: [
    [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "owner", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "diffuseOwner", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "state", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "diffuseSize", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataMeshDependant extends ICjsGraphRoot
{

    /** The dependant's modifier path below the sex's paper doll root (`dependants/drape/standard`). */
    @type.string
    path = "";

    /** The definition member whose worn garment lists it (`topMiddle`). */
    @type.string
    owner = "";

    /**
     * The member supplying the diffuse; empty uses the requesting owner. Ours: content leaves the tuck mesh's maps
     * empty. Isolation showed that the top's diffuse fills its waist coverage, while the body diffuse paints skin.
     * Without a worn, unsuppressed supplier the dependant is hidden; no substitute texture is selected.
     */
    @type.string
    diffuseOwner = "";

    /** The owner's version field (`tuck`); empty uses version 0. Version n selects the `vN/` folder. */
    @type.string
    state = "";

    /** The size of the owner's diffuse it draws with, in pixels. */
    @type.vec2
    diffuseSize = vec2.create();

}
