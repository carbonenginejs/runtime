import { meta, type } from "#schema";
import "./CjsCharacterDataNamedValue.js";
import "./CjsCharacterDataParameterFloat.js";
import "./CjsCharacterDataString.js";

/**
 * One character sex's resource facts. The generic holds these in a list keyed by `name` (`CjsCharacterGeneric.sexes`),
 * as Carbon's generic holds its named items in vectors; the shipped defaults are `factory/defaults/generic.js`, which
 * also says what each value means.
 *
 * Ours (no Carbon counterpart): Carbon's generic has no per-sex section, and the client's paper doll is Python.
 */
@meta.define("CjsCharacterDataSex")
export class CjsCharacterDataSex
{

    /** The sex this record describes, as the library's queries name it. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.string
    name = "";

    /** The paper doll content root every category path is relative to, with its trailing slash. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.string
    root = "";

    /** The master skeleton the character is skinned to. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.string
    skeleton = "";

    /** The generic head's folder below the root. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.string
    genericHead = "";

    /** The generic head's meshes carrying the composed face maps and sculpt-zone UVs. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.list("CjsCharacterDataString")
    headSkinMeshes = [];

    /** The generic head's meshes receiving the composed iris material. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.list("CjsCharacterDataString")
    headEyeMeshes = [];

    /** The generic head's meshes receiving the composed lash material. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.list("CjsCharacterDataString")
    headLashMeshes = [];

    /** The category supplying the generic head's eyelash material. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.string
    eyelashCategory = "";

    /** The option id in that category; independent of its position in the catalogue. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.string
    eyelashOption = "";

    /** The composed eyelash material's width in pixels. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.uint32
    eyelashWidth = 0;

    /** The composed eyelash material's height in pixels. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.uint32
    eyelashHeight = 0;

    /** The nude body's folder below the root. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.string
    body = "";

    /** By foundation texture `name` (`region.Channel`), the folder below the root that supplies it when an archetype ships none. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.list("CjsCharacterDataNamedValue")
    bodyFallbacks = [];

    /** The morph weights every character of the sex starts from, by morph `name`, under any sculpt. */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.list("CjsCharacterDataParameterFloat")
    defaultMorphs = [];

    /**
     * A workaround (`CjsCharacterLibraryManager.FetchEyeWet`): the baked character-select model whose matching area's
     * effect the generic head's eye-wet mesh borrows.
     */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.string
    eyeWetReference = "";

    /** The generic head's eye-wet mesh, which borrows the effect (`eyeWetReference`). */
    @meta.mapAttribute(meta.READWRITE | meta.PERSIST)
    @type.string
    eyeWetMesh = "";

}
