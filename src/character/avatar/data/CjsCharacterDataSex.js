import { meta, type } from "#schema";
import "../../model/source/CjsCharacterDataNamedValue.js";
import "./CjsCharacterDataParameterFloat.js";
import "./CjsCharacterDataString.js";

/**
 * One character sex's resource facts. The generic holds these in a list keyed by `name` (`CjsCharacterGeneric.sexes`),
 * as Carbon's generic holds its named items in vectors; the shipped defaults are `avatar/data/defaults/generic.js`, which
 * also says what each value means.
 *
 * Ours (no Carbon counterpart): Carbon's generic has no per-sex section, and the client's paper doll is Python.
 */
@meta.define({
  name: "CjsCharacterDataSex",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "root", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "skeleton", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "genericHead", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "headSkinMeshes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "headEyeMeshes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "headLashMeshes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyelashCategory", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyelashOption", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyelashWidth", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyelashHeight", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "body", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bodyFallbacks", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "defaultMorphs", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyeWetReference", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "eyeWetMesh", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "coverSex", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataSex
{

    /** The sex this record describes, as the library's queries name it. */
    @type.string
    name = "";

    /** The paper doll content root every category path is relative to, with its trailing slash. */
    @type.string
    root = "";

    /** The master skeleton the character is skinned to. */
    @type.string
    skeleton = "";

    /** The generic head's folder below the root. */
    @type.string
    genericHead = "";

    /** The generic head's meshes carrying the composed face maps and sculpt-zone UVs. */
    @type.list("CjsCharacterDataString")
    headSkinMeshes = [];

    /** The generic head's meshes receiving the composed iris material. */
    @type.list("CjsCharacterDataString")
    headEyeMeshes = [];

    /** The generic head's meshes receiving the composed lash material. */
    @type.list("CjsCharacterDataString")
    headLashMeshes = [];

    /** The category supplying the generic head's eyelash material. */
    @type.string
    eyelashCategory = "";

    /** The option id in that category; independent of its position in the catalogue. */
    @type.string
    eyelashOption = "";

    /** The composed eyelash material's width in pixels. */
    @type.uint32
    eyelashWidth = 0;

    /** The composed eyelash material's height in pixels. */
    @type.uint32
    eyelashHeight = 0;

    /** The nude body's folder below the root. */
    @type.string
    body = "";

    /** By foundation texture `name` (`region.Channel`), the folder below the root that supplies it when an archetype ships none. */
    @type.list("CjsCharacterDataNamedValue")
    bodyFallbacks = [];

    /** The morph weights every character of the sex starts from, by morph `name`, under any sculpt. */
    @type.list("CjsCharacterDataParameterFloat")
    defaultMorphs = [];

    /**
     * A workaround (`CjsAvatarDataMgr.GetEyeWetData`): the baked character-select model whose matching area's
     * effect the generic head's eye-wet mesh borrows.
     */
    @type.string
    eyeWetReference = "";

    /** The generic head's eye-wet mesh, which borrows the effect (`eyeWetReference`). */
    @type.string
    eyeWetMesh = "";

    /**
     * The value the cover items file's `sex` column holds for this sex's items (`CjsAvatarDataGeneric.coverItemsFile`),
     * whose `.type` paths are below this sex's root (`CjsAvatarDataMgr.LoadCoverData`).
     */
    @type.uint8
    coverSex = 0;

}
