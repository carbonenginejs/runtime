import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import "./CjsAvatarNextPartDataArchetypeItem.js";

/** The archetype Set: what is true of every archetype option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataArchetype",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "bloodlineRule", meta.READ ],
        [ meta.ATTR, "bloodlineMorphTargetRule", meta.READ ],
        [ meta.ATTR, "bloodlineHeadFolder", meta.READ ],
        [ meta.ATTR, "bloodlinePattern", meta.READ ],
        [ meta.ATTR, "archetypeMorphPattern", meta.READ ],
        [ meta.ATTR, "morphTargetPattern", meta.READ ],
        [ meta.ATTR, "morphTargetUpperCase", meta.READ ],
        [ meta.ATTR, "morphTargetSuffix", meta.READ ],
        [ meta.ATTR, "defaultScale", meta.READ ],
        [ meta.ATTR, "sculptingLimitsPattern", meta.READ ],
        [ meta.ATTR, "sculptingLimitsDefault", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataArchetype extends CjsAvatarNextPartData
{
    /**
     * How an archetype's bloodline is named. Used by `bloodlineRule`.
     * - `HEAD_FOLDER_LAST_WORD` ("headFolderLastWord"): the last word of the folder of the head that depends on it.
     */
    static BloodlineRule = Object.freeze({ HEAD_FOLDER_LAST_WORD: "headFolderLastWord" });

    /**
     * How an archetype's morph target is named. Used by `bloodlineMorphTargetRule`.
     * - `ARCHETYPE_CODE_UPPER_SHAPE` ("archetypeCodeUpperShape"): the archetype's code in capitals, then `Shape`.
     */
    static BloodlineMorphTargetRule = Object.freeze({ ARCHETYPE_CODE_UPPER_SHAPE: "archetypeCodeUpperShape" });

    /** The stable part identifier assigned by this catalogue. */
    part = Part.ARCHETYPE;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "archetypes";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataArchetypeItem";
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildBody";
    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    targets = 0;
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.FOLDER;

    /** How an archetype's bloodline is named. */
    @type.enum("CjsAvatarNextPartDataArchetype.BloodlineRule")
    @type.string
    bloodlineRule = CjsAvatarNextPartDataArchetype.BloodlineRule.HEAD_FOLDER_LAST_WORD;

    /** How an archetype's morph target is named. */
    @type.enum("CjsAvatarNextPartDataArchetype.BloodlineMorphTargetRule")
    @type.string
    bloodlineMorphTargetRule = CjsAvatarNextPartDataArchetype.BloodlineMorphTargetRule.ARCHETYPE_CODE_UPPER_SHAPE;

    /** The folder below the root its heads are in. */
    @type.string
    bloodlineHeadFolder = "head";

    /** The pattern that cuts the bloodline from a head folder's name. */
    @type.string
    bloodlinePattern = "[^_]*$";

    /** The pattern an archetype's morph names match. */
    @type.string
    archetypeMorphPattern = "^{name}\\d*$";

    /** The pattern that cuts an archetype's code from its folder's name. */
    @type.string
    morphTargetPattern = "^(.*)shape$";

    /** Whether that code is written in capitals in its morph target's name. */
    @type.boolean
    morphTargetUpperCase = true;

    /** The ending of an archetype's morph target's name. */
    @type.string
    morphTargetSuffix = "Shape";

    /** The height scale a character starts at. */
    @type.float32
    defaultScale = 1;

    /** The sculpt limits file per bloodline head and sex. */
    @type.string
    sculptingLimitsPattern = "res:/graphics/character/global/facesetup/scultpinglimits/{head}_{sex}_blendshape_limits.yaml";

    /** The sculpt limits used where that file is absent. */
    @type.path(".yaml")
    sculptingLimitsDefault = "res:/graphics/character/global/facesetup/scultpinglimits/default_blendshape_limits.yaml";
}
