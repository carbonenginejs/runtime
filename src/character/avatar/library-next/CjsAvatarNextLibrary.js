import { meta, type } from "#schema";
import { IRoot } from "#blue";
import { CjsAvatarNextLibrarySex } from "./CjsAvatarNextLibrarySex.js";
import { CjsAvatarNextLibraryGeneric } from "./CjsAvatarNextLibraryGeneric.js";
import { CjsAvatarNextPartDataFoundationSex } from "./CjsAvatarNextPartDataFoundationSex.js";
import { CjsAvatarNextPartDataPaletteList } from "./CjsAvatarNextPartDataPaletteList.js";
import { CjsAvatarNextPartDataPatternList } from "./CjsAvatarNextPartDataPatternList.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";
import defaultFemalePaperDoll from "../data/defaults/defaultFemalePaperDoll.json" with { type: "json" };
import defaultMalePaperDoll from "../data/defaults/defaultMalePaperDoll.json" with { type: "json" };

/** The sex-owned character catalogues and their shared palettes, patterns and rules. */
@meta.define({
    name: "CjsAvatarNextLibrary",
    inherit: [ IRoot ],
    members: [
        [ meta.ATTR, "female", meta.READ | meta.PERSIST ],
        [ meta.ATTR, "male", meta.READ | meta.PERSIST ],
        [ meta.ATTR, "palettes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patterns", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "generic", meta.READ ]
    ]
})
export class CjsAvatarNextLibrary extends IRoot
{
    /** The female paper doll catalogue. */
    @type.object.embed("CjsAvatarNextLibrarySex")
    female = Object.assign(new CjsAvatarNextLibrarySex(), { foundation: Object.assign(new CjsAvatarNextPartDataFoundationSex(), {
        defaultPaperDoll: structuredClone(defaultFemalePaperDoll),
        root: "res:/graphics/character/female/paperdoll/",
        skeleton: "res:/graphics/character/female/skeleton/masterskeletonfemale.gr2",
        genericHead: "head/head_generic",
        headSkinMeshes: [ Object.assign(new CjsAvatarNextDataString(), { str: "meshShape" }) ],
        headEyeMeshes: [
            Object.assign(new CjsAvatarNextDataString(), { str: "Eyeball_Right_GeoShape" }),
            Object.assign(new CjsAvatarNextDataString(), { str: "Eyeball_Left_GeoShape" })
        ],
        headLashMeshes: [ Object.assign(new CjsAvatarNextDataString(), { str: "Eyelashes_GeoShape" }) ],
        body: "basenude",
        bodyFallbacks: [
            Object.assign(new CjsDataString(), { name: "body.NormalMap", value: "head/head_generic" }),
            Object.assign(new CjsDataString(), { name: "body.SpecularMap", value: "head/head_generic" })
        ],
        defaultMorphs: [ Object.assign(new CjsDataFloat(), { name: "BothEyeMissingShape", value: 0.2 }) ],
        eyeWetReference: "res:/graphics/character/unique/characterselect/deteisfemaleclothing/unique.black",
        eyeWetMesh: "EyeWet_GeoShape",
        coverSex: 0
    }) });

    /** The male paper doll catalogue. */
    @type.object.embed("CjsAvatarNextLibrarySex")
    male = Object.assign(new CjsAvatarNextLibrarySex(), { foundation: Object.assign(new CjsAvatarNextPartDataFoundationSex(), {
        defaultPaperDoll: structuredClone(defaultMalePaperDoll),
        root: "res:/graphics/character/male/paperdoll/",
        skeleton: "res:/graphics/character/male/skeleton/masterskeletonmale.gr2",
        genericHead: "head/head_generic",
        headSkinMeshes: [ Object.assign(new CjsAvatarNextDataString(), { str: "meshShape" }) ],
        headEyeMeshes: [
            Object.assign(new CjsAvatarNextDataString(), { str: "Eyeball_Right_GeoShape" }),
            Object.assign(new CjsAvatarNextDataString(), { str: "Eyeball_Left_GeoShape" })
        ],
        headLashMeshes: [ Object.assign(new CjsAvatarNextDataString(), { str: "Eyelashes_GeoShape" }) ],
        body: "topinner/torso_nude",
        bodyFallbacks: [
            Object.assign(new CjsDataString(), { name: "body.NormalMap", value: "head/head_generic" }),
            Object.assign(new CjsDataString(), { name: "body.SpecularMap", value: "head/head_generic" })
        ],
        defaultMorphs: [
            Object.assign(new CjsDataFloat(), { name: "LeftEyeMissingShape", value: 0.05 }),
            Object.assign(new CjsDataFloat(), { name: "RightEyeMissingShape", value: 0.05 })
        ],
        eyeWetReference: "res:/graphics/character/unique/characterselect/deteismaleclothing/unique.black",
        eyeWetMesh: "EyeWet_GeoShape",
        coverSex: 1
    }) });

    /** The shared palettes, by name. */
    @type.object.embed("CjsAvatarNextPartDataPaletteList")
    palettes = new CjsAvatarNextPartDataPaletteList();

    /** The patterns a palette may be drawn through, by name. */
    @type.object.embed("CjsAvatarNextPartDataPatternList")
    patterns = new CjsAvatarNextPartDataPatternList();

    /** What is about no one part type. */
    @type.object.embed("CjsAvatarNextLibraryGeneric")
    generic = new CjsAvatarNextLibraryGeneric();
}
