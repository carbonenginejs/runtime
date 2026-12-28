import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsDataString } from "../../../global/data/CjsDataString.js";

/** One step of the avatar build, as data: the build class that runs it, the part types it builds, and what else it reads. */
@meta.define({
    name: "CjsAvatarNextDataBuildStep",
    members: [
        [ meta.ATTR, "buildClass", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partTypes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partModels", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partModelRequired", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partEffects", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "meshesFirst", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "reads", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextDataBuildStep
{
    /** The registered build class that runs a step with no part types (`CjsAvatarBuildDrape`); "" for a step with part types, whose Sets name it (`buildClass`). */
    @type.string
    buildClass = "";

    /** The part types whose parts the step builds, by the library's member names; empty for none. */
    @type.string.array()
    partTypes = [];

    /** Whether the step draws its parts' models, which the factory loads first. */
    @type.boolean
    partModels = false;

    /** Whether a part of the step whose item ships no model fails (with `partModels`). */
    @type.boolean
    partModelRequired = false;

    /** Whether the step draws a part's effect, which the factory loads first. */
    @type.boolean
    partEffects = false;

    /**
     * Whether the step's slots hold the model's first meshes, ahead of the steps before it (`CjsAvatarFactory.meshOrder`):
     * the interior draws a character's transparent areas in the reverse of mesh order, so these draw after the head's
     * lashes, brows, eye shadow and eye wetness (Carbon known defect CE-501).
     */
    @type.boolean
    meshesFirst = false;

    /** What else the step's slots are built from, as { name: slot role, value: path into the read record }. */
    @type.list("CjsDataString")
    reads = new BlueList();
}
