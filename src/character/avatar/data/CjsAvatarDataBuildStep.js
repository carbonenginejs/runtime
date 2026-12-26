import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsDataString } from "../../../global/data/CjsDataString.js";

/**
 * @typedef {import("../../../global/data/CjsDataString.js").CjsDataString} CjsDataString
 */

/**
 * One step of the avatar build, as data: the build class that runs it, the part types whose parts it builds, and the
 * generic members it reads besides them (the body's foundation, head and carriers, the drape's dependants, the morph
 * corrections). The generic holds the steps in the order the avatar factory runs them
 * (`CjsAvatarDataGeneric.buildOrder`).
 *
 * Modelled on: EveSOF::BuildFromDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:179-308)
 *
 * Carbon runs its `Setup*` sections in an order written in code (`EveSOF.cpp:198-307`), and a hull's data picks its
 * object's class (`buildClass`, `EveSOFData.h:1544-1550`). Ours: the order and each step's class
 * are data, so a step with no part type (drape, morph) still has its row.
 */
@meta.define({
    name: "CjsAvatarDataBuildStep",
    members: [
        [ meta.ATTR, "buildClass", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partTypes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sources", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partModels", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partModelRequired", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partEffects", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "meshesFirst", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "reads", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataBuildStep extends ICjsGraphRoot
{

    /** The registered build class that runs the step (`CjsAvatarBuildBody`). */
    @type.string
    buildClass = "";

    /** The part types whose parts the step builds, in the catalogue's part type names; empty for none. */
    @type.string.array()
    partTypes = [];

    /** The generic members the step reads besides its part types' records (`meshDependants`); empty for none. */
    @type.string.array()
    sources = [];

    /** Whether the step draws its parts' models (`CjsAvatarDataMgr.GetPartModelData`), which the factory loads first. */
    @type.boolean
    partModels = false;

    /** Whether a part of the step whose item ships no model fails (with `partModels`). */
    @type.boolean
    partModelRequired = false;

    /** Whether the step draws a part's effect (`CjsAvatarDataMgr.GetBeardEffectData`), which the factory loads first. */
    @type.boolean
    partEffects = false;

    /**
     * Whether the step's slots hold the model's first meshes, ahead of the steps before it (`CjsAvatarFactory.meshOrder`):
     * the interior draws a character's transparent areas in the reverse of mesh order, so these draw after the head's
     * lashes, brows, eye shadow and eye wetness (Carbon known defect CE-501).
     */
    @type.boolean
    meshesFirst = false;

    /**
     * What else the step's slots are built from, besides their own records (a part's item, a body carrier's or a mesh
     * dependant's rule entry): each row's `value` a path into the read record the avatar factory keeps with a doll
     * (`CjsAvatarFactory._GetReads`: `rules.fitting`, `foundation.<member>`, `morphTarget`, `archetype`,
     * `parts.<part type>`), and its `name` the slots it applies to: "" for the step's own slots, or a slot role its build
     * class names (the body's `head` and `brow`, the drape's `dependants`). An update rebuilds a slot whose reads differ
     * from those the doll was built with (`CjsAvatarFactory.UpdateSlots`); empty for none.
     * @type {CjsDataString[]}
     */
    @type.list("CjsDataString")
    reads = new BlueList();

}
