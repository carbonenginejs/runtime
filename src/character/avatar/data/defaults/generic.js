import { CjsCharacterPdpType } from "../../../formats/characterPdpType.js";

/** Raw accessory catalogues in creator order; their types may redirect into any destination location. */
const accessoryOptionSources = [ "accessories/glasses", "accessories/earslow", "accessories/earshigh", "accessories/nose",
    "accessories/lips", "accessories/chin", "accessories/brow", "accessories/masks", "accessories/ears", "accessories/piercings" ];

/**
 * The avatar catalogue's shipped generic, in `CjsCharacterGeneric`'s values shape: `CjsAvatarDataMgr.shippedData`
 * reads its rules and `CjsCharacterLibraryConfiguration` its indexing. Edit freely: the engine reads it as data.
 *
 * Ours (no Carbon counterpart), modelled on Carbon's one SOF data file (`EveSOFDataMgr::LoadData`,
 * EveSOFDataMgr.cpp:592-611): the client's paper doll is Python.
 */
export const genericDefaults = {
    // Existing private accessory target dimensions, independently overridable without changing atlas UVs.
    accessoryBodySize: [ 512, 1024 ],
    accessoryHeadSize: [ 1024, 512 ],
    accessoryHairSize: [ 512, 512 ],
    accessoryAccSize: [ 512, 512 ],
    // Existing hair material and scalp-only target dimensions, independent of accessory targets.
    hairTargetSize: [ 1024, 1024 ],
    hairScalpTargetSize: [ 2048, 1024 ],
    beardLengthTargetSize: [ 2048, 1024 ],
    // Ordinary garment bindings and optional-part failure policy, owned by the catalogue.
    garmentRegion: "body",
    garmentDiffuseMap: "DiffuseMap",
    garmentSurfaceMaps: [ "NormalMap", "SpecularMap" ],
    garmentSupportMaps: [ "CutMaskMap" ],
    // Creator light rigs. Other indexed rigs remain available through ListLightNames().
    lightSets: [ { name: "creator", value: "res:/graphics/character/global/paperdolllibrary/lights/" } ],

    // Foundation resource selection. Channel fallbacks are
    // the sex record's bodyFallbacks; these values describe source files, not composed output or GPU allocation.
    foundationMaps: [
        { name: "head.DiffuseMap", value: "head_d" }, { name: "head.NormalMap", value: "head_n" },
        { name: "head.SpecularMap", value: "head_s" }, { name: "head.CutMaskMap", value: "head_m" },
        { name: "body.DiffuseMap", value: "body_d" }, { name: "body.NormalMap", value: "body_n" },
        { name: "body.SpecularMap", value: "body_s" }, { name: "body.CutMaskMap", value: "body_m" }
    ],
    foundationRequiredMaps: [ { str: "head.DiffuseMap" }, { str: "body.DiffuseMap" } ],
    foundationHeadModel: "head_generic.black",
    browSupportPrefix: "accessories/browbase/",

    // Sculpt limits by the bloodline's head folder and sex; the creator uses the default when that file is absent.
    sculptingLimitsPattern: "res:/graphics/character/global/facesetup/scultpinglimits/{head}_{sex}_blendshape_limits.yaml",
    sculptingLimitsDefault: "res:/graphics/character/global/facesetup/scultpinglimits/default_blendshape_limits.yaml",

    // How the catalogue finds each paper doll category's options, maps and palettes, by its path below the sex's paper
    // doll root. Ours: the client's paper doll is Python. Derived: the content does not state these rules. Each was
    // found from the content (build 3670638) and from the sources that read it. options: type, one option per .type,
    // named by its file; folder, one option per first-level folder, whose .types name the bloodlines that wear it
    // (underwear: telling it from the content would mean reading every .type); self, the category folder is its one
    // option (skin tone). maps: name, a variation's map replaces the part folder's of the same name (map decals);
    // composed, the composed names in the option's folder; catalog, one map per stem directly in the part folder, with
    // no variation; garment, the garment name lists, the variation folder first; variation, the composed names of the
    // variation folder, else the part folder (hair; derived); accessory, by region and role across the item's folders:
    // its variation's, its part's, its metadata's alternativeTextureSourcePath and the one holding its types/
    // (accessories; derived, with an unqualified-name fallback behind the characterAccessoryMapFallback setting).
    // palettes: own, the .color files directly in the option's folder; shared, those and the category's colors/ (female
    // eye shadow ships a colors/ too, which is not offered: its options keep their own); variant, its own where its
    // .type's colour variant names one, else the category's colors/ (hair; derived); folders, the .color files of an
    // accessory's folders (derived); styles, every option's colour-variant (else default) palette, the option's own
    // first (beards; any style may wear any style's; derived). Every category that ships .type files is listed. An
    // empty rule is no rule: the content has not been surveyed for it (the mesh parts, and categories no paper doll
    // part reads), and the query for it throws. head has no option rule: a head is a folder whose options the archetype
    // decides. An archetype is one option per folder. accessories/piercings repeats type names across its folders
    // (stud02 in five) and its types name parts the index does not hold (accessories/earslow/stud02; build 3670638), so
    // its option ids are not unique. requiresModel: an option is offered only when its part ships a mesh;
    // skipPatternedPalettes: a patterned palette is not offered, since nothing composes its pattern yet (accessories;
    // both derived). defaultColors: the colours of areas 1 to 3 for an option that takes no palette; the lashes ship
    // none, and are black (derived). In the generic's own shape: `categories`, a CjsCharacterDataCategory each, keyed
    // by `name`, the category path. Which category each part type reads is partCategories.json. Edit freely: the
    // catalogue reads this as data.
    categories: [
        { name: "makeup/aging", options: "type", maps: "name", palettes: "own" },
        { name: "makeup/augmentations", options: "type", maps: "name", palettes: "own" },
        { name: "makeup/freckles", options: "type", maps: "name", palettes: "own" },
        { name: "makeup/scarring", options: "type", maps: "name", palettes: "own" },
        { name: "scars", options: "type", maps: "name", palettes: "own" },
        { name: "makeup/eyeshadow", options: "type", maps: "composed", palettes: "own" },
        { name: "makeup/eyeliner", options: "type", maps: "composed", palettes: "own" },
        { name: "makeup/lipstick", options: "type", maps: "composed", palettes: "own" },
        { name: "tattoo/head", options: "type", maps: "composed", palettes: "shared" },
        { name: "skintone/basic", options: "self", maps: "composed", palettes: "own" },
        { name: "makeup/blush", options: "type", maps: "catalog", palettes: "shared" },
        { name: "makeup/eyebrows", options: "type", maps: "catalog", palettes: "shared" },
        { name: "makeup/eyes", options: "type", maps: "catalog", palettes: "shared" },
        { name: "makeup/armleft", options: "type", maps: "garment", palettes: "own" },
        { name: "makeup/armright", options: "type", maps: "garment", palettes: "own" },
        {
            name: "makeup/bodyaugmentations",
            options: "type",
            maps: "garment",
            palettes: "own"
        },
        { name: "bottommiddle", options: "type", maps: "garment", palettes: "own" },
        { name: "bottomouter", options: "type", maps: "garment", palettes: "own", partFailure: "skip" },
        { name: "topmiddle", options: "type", maps: "garment", palettes: "own" },
        { name: "topouter", options: "type", maps: "garment", palettes: "own", partFailure: "skip" },
        { name: "outer", options: "type", maps: "garment", palettes: "own", partFailure: "skip" },
        { name: "feet", options: "type", maps: "garment", palettes: "own", partFailure: "skip" },
        { name: "bottomunderwear", options: "folder", maps: "garment", palettes: "own" },
        { name: "topunderwear", options: "folder", maps: "garment", palettes: "own" },
        { name: "hair", options: "type", maps: "variation", palettes: "variant" },
        { name: "beard", options: "type", maps: "variation", palettes: "styles" },
        { name: "bottominner", options: "type", maps: "", palettes: "" },
        { name: "skintype", options: "type", maps: "", palettes: "" },
        { name: "tattoo/armleft", options: "type", maps: "", palettes: "" },
        { name: "makeup/blemish", options: "type", maps: "", palettes: "" },
        {
            name: "makeup/eyelashes",
            options: "type",
            maps: "composed",
            palettes: "own",
            defaultColors: [ [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ] ]
        },
        { name: "makeup/implants", options: "type", maps: "", palettes: "" },
        { name: "makeup/teeth", options: "type", maps: "", palettes: "" },
        {
            name: "accessories/brow",
            options: "type",
            optionSources: accessoryOptionSources,
            selectionRoot: "accessories/",
            paletteOrder: [ "provided", "variant", "first" ],
            occlusionSource: "base",
            partFailure: "skip",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        {
            name: "accessories/chin",
            options: "type",
            optionSources: accessoryOptionSources,
            selectionRoot: "accessories/",
            paletteOrder: [ "provided", "variant", "first" ],
            occlusionSource: "base",
            partFailure: "skip",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        {
            name: "accessories/ears",
            options: "type",
            optionSources: accessoryOptionSources,
            selectionRoot: "accessories/",
            paletteOrder: [ "provided", "variant", "first" ],
            occlusionSource: "base",
            partFailure: "skip",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        {
            name: "accessories/earshigh",
            options: "type",
            optionSources: accessoryOptionSources,
            selectionRoot: "accessories/",
            paletteOrder: [ "provided", "variant", "first" ],
            occlusionSource: "base",
            partFailure: "skip",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        {
            name: "accessories/earslow",
            options: "type",
            optionSources: accessoryOptionSources,
            selectionRoot: "accessories/",
            paletteOrder: [ "provided", "variant", "first" ],
            occlusionSource: "base",
            partFailure: "skip",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        {
            name: "accessories/glasses",
            options: "type",
            // Opt-in location resolution retains the creator's source order and full relative type identities.
            optionSources: accessoryOptionSources,
            selectionRoot: "accessories/",
            paletteOrder: [ "provided", "variant", "first" ],
            occlusionSource: "base",
            partFailure: "skip",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        {
            name: "accessories/lips",
            options: "type",
            optionSources: accessoryOptionSources,
            selectionRoot: "accessories/",
            paletteOrder: [ "provided", "variant", "first" ],
            occlusionSource: "base",
            partFailure: "skip",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        {
            name: "accessories/masks",
            options: "type",
            optionSources: accessoryOptionSources,
            selectionRoot: "accessories/",
            paletteOrder: [ "provided", "variant", "first" ],
            occlusionSource: "base",
            partFailure: "skip",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        {
            name: "accessories/nose",
            options: "type",
            optionSources: accessoryOptionSources,
            selectionRoot: "accessories/",
            paletteOrder: [ "provided", "variant", "first" ],
            occlusionSource: "base",
            partFailure: "skip",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        {
            name: "accessories/piercings",
            options: "type",
            maps: "accessory",
            palettes: "folders",
            requiresModel: true,
            skipPatternedPalettes: true
        },
        { name: "head", options: "", maps: "", palettes: "" },
        { name: "archetypes", options: "folder", maps: "", palettes: "" }
    ],

    // Each character area shader's generic data, which only the catalogue loads and resolves
    // (CjsAvatarDataMgr.GetEffectSetup); the doll sets the result, in the shape of Carbon's EveSOFDataGenericShader.
    // Ours: the client's paper doll is Python, so no Carbon source states these. shader: the shader file name,
    // lowercase. parameters: kept for Carbon's shape and left empty (Carbon filters hull parameters by it; the paper
    // doll has none). Every shader a character area uses has an entry (the catalogue refuses a model with a shader that
    // has none, where Carbon stops building that batch type); the eye, hair and portrait shaders need nothing.
    // defaultTextures: a texture fills the slot of that name where the area leaves it empty or has none; an authored
    // binding is kept. List only textures the shader samples: the compiled glass and portrait shaders sample neither
    // lookup map. Every character model (483, build 3698585) leaves FresnelLookupMap empty and authors
    // ColorNdotLLookupMap as the NdotL library or leaves it empty; an empty NdotL slot gives no diffuse from any
    // light, only ambient. defaultParameters: values every area of the shader starts from (none yet). rules:
    // parameters set on the areas a rule picks by part category, batch (TriBatchType name) and atlas region; an empty
    // list picks any. DecalClip 1 makes the shader discard a pixel whose diffuse alpha is below 192/255 (the effect's
    // annotation: Decal clipping = 1.0, Opaque clipping = 0.0); the areas below author none, and the compiled 0 drew
    // their cut-away texels black: a hair style's BRDF areas in the hair or body region (the braided buns' band and
    // rear clip), and the decal and transparent DoubleLinear areas of the body carriers' categories (the torso's
    // shells; none of the 25 garment models in those categories has such an area in build 3698585, and one that did
    // would clip too). A hair style ships no accessory-region maps, so its accessory-region areas (hair_bun_hp_02
    // glass helmet, the only one) sample the hair maps whole at their own UVs: TransformUV0 the identity, over the
    // area placement. A glasses item draws its maps whole into its own private outputs (the accessories' acc outputs),
    // not into a region of an atlas, so its accessory-region frame (BRDF linear) and lens (glass) areas sample them
    // whole too: TransformUV0 the identity (goggles_01's frame UVs span 0.011-0.997; the area placement read only a
    // quarter of each map). The drape (a top's lower edge, `dependants/drape`, DoubleLinear decal areas in every model of build
    // 3698585) samples the body atlas whole (TransformUV0 the identity) and clips as a decal (DecalClip 1; it authors
    // none, and the compiled 0 drew the black below the hem). A value is four floats; a float parameter reads the first,
    // and a one-component shader constant (DecalClip) is written [ value, 0, 0, 0 ].
    // In the generic's own shape: `areaShaders`, a CjsCharacterDataShader each, keyed by `shader`; a library's generic
    // shader replaces the shipped one of its name. Edit freely: the catalogue reads this file as data.
    areaShaders: [
        {
            shader: "skinnedavatarfurshells.fx",
            parameters: [],
            defaultTextures: [],
            defaultParameters: [],
            // The beard compositor supplies a whole-head LengthTexture with its colour already applied:
            // full-canvas UVs and no second multiplication by the preview tint.
            rules: [
                {
                    categories: [ { str: "beard" } ],
                    batches: [ { str: "TRIBATCHTYPE_TRANSPARENT" } ],
                    regions: [],
                    parameters: [
                        { name: "TransformUV0", value: [ 0, 0, 1, 1 ] },
                        { name: "MaterialDiffuseColor", value: [ 1, 1, 1, 1 ] }
                    ]
                }
            ]
        },
        {
            shader: "skinnedavatarbrdf.fx",
            parameters: [],
            defaultTextures: [
                { _type: "CjsDataPath", name: "FresnelLookupMap", resFilePath: "res:/texture/global/brdflibrary.dds" },
                { _type: "CjsDataPath", name: "ColorNdotLLookupMap", resFilePath: "res:/texture/global/ndotllibrary.png" }
            ],
            defaultParameters: [],
            rules: [
                {
                    categories: [ { str: "hair" } ],
                    batches: [],
                    regions: [ { str: "hair" }, { str: "body" } ],
                    parameters: [ { name: "DecalClip", value: [ 1, 0, 0, 0 ] } ]
                }
            ]
        },
        {
            shader: "skinnedavatarbrdflinear.fx",
            parameters: [],
            defaultTextures: [
                { _type: "CjsDataPath", name: "FresnelLookupMap", resFilePath: "res:/texture/global/brdflibrary.dds" },
                { _type: "CjsDataPath", name: "ColorNdotLLookupMap", resFilePath: "res:/texture/global/ndotllibrary.png" }
            ],
            defaultParameters: [],
            rules: [
                {
                    categories: [ { str: "hair" } ],
                    batches: [],
                    regions: [ { str: "hair" }, { str: "body" } ],
                    parameters: [ { name: "DecalClip", value: [ 1, 0, 0, 0 ] } ]
                },
                {
                    categories: [ { str: "accessories/glasses" } ],
                    batches: [],
                    regions: [ { str: "acc" } ],
                    parameters: [ { name: "TransformUV0", value: [ 0, 0, 1, 1 ] } ]
                }
            ]
        },
        {
            shader: "skinnedavatarbrdfdoublelinear.fx",
            parameters: [],
            defaultTextures: [
                { _type: "CjsDataPath", name: "FresnelLookupMap", resFilePath: "res:/texture/global/brdflibrary.dds" },
                { _type: "CjsDataPath", name: "ColorNdotLLookupMap", resFilePath: "res:/texture/global/ndotllibrary.png" }
            ],
            defaultParameters: [],
            rules: [
                {
                    categories: [ { str: "hair" } ],
                    batches: [],
                    regions: [ { str: "hair" }, { str: "body" } ],
                    parameters: [ { name: "DecalClip", value: [ 1, 0, 0, 0 ] } ]
                },
                {
                    categories: [
                        { str: "topinner" },
                        { str: "bottominner" },
                        { str: "hands" },
                        { str: "feet" },
                        { str: "dependants/sleevesupper" },
                        { str: "dependants/sleeveslower" },
                        { str: "dependants/collar" },
                        { str: "dependants/hood" }
                    ],
                    batches: [ { str: "TRIBATCHTYPE_DECAL" }, { str: "TRIBATCHTYPE_TRANSPARENT" } ],
                    regions: [],
                    parameters: [ { name: "DecalClip", value: [ 1, 0, 0, 0 ] } ]
                },
                {
                    categories: [ { str: "dependants/drape" }, { str: "dependants/tuck" } ],
                    batches: [],
                    regions: [],
                    parameters: [ { name: "TransformUV0", value: [ 0, 0, 1, 1 ] }, { name: "DecalClip", value: [ 1, 0, 0, 0 ] } ]
                }
            ]
        },
        {
            shader: "portraitbasic.fx",
            parameters: [],
            defaultTextures: [],
            defaultParameters: [],
            rules: []
        },
        {
            shader: "glassshader.fx",
            parameters: [],
            defaultTextures: [],
            defaultParameters: [],
            rules: [
                {
                    categories: [ { str: "hair" }, { str: "accessories/glasses" } ],
                    batches: [],
                    regions: [ { str: "acc" } ],
                    parameters: [ { name: "TransformUV0", value: [ 0, 0, 1, 1 ] } ]
                }
            ]
        },
        {
            shader: "eyeshader.fx",
            parameters: [],
            defaultTextures: [],
            defaultParameters: [],
            rules: []
        },
        {
            shader: "skinnedavatarhair.fx",
            parameters: [],
            defaultTextures: [],
            defaultParameters: [],
            rules: []
        },
        {
            shader: "skinnedavatarhair_detailed.fx",
            parameters: [],
            defaultTextures: [],
            defaultParameters: [],
            rules: []
        }
    ],

    // Each character sex's resource facts, in the generic's own shape (CjsCharacterGeneric.sexes, a
    // CjsCharacterDataSex each), which only the catalogue loads (CjsAvatarDataMgr._GetSex): `name`, the
    // sex; `root`, the paper doll content root every category path is relative to; `skeleton`, the master skeleton the
    // character is skinned to; `defaultMorphs`, morph weights every character of the sex starts from, under any sculpt
    // (the eye-missing morphs at these weights seat the eyeball against the lids, which the shipped idle poses leave
    // proud of them; our setting: neither Carbon nor the client has default morph weights). Ours: the client's paper
    // doll is Python. Edit freely: the catalogue reads this as data. `genericHead`: the generic head's folder below
    // the root. `headSkinMeshes`: the generic head's face-skin meshes, carrying the composed head maps and sculpt-zone
    // UVs (both shipped generic heads: meshShape, geometry mesh 0).
    // `headEyeMeshes` and `headLashMeshes`: the meshes receiving the composed iris and lash materials.
    // Both generic heads use these names; their geometry
    // indices differ between sexes, so the builder resolves names to mesh references.
    // `body`: the nude body's folder below the root. `bodyFallbacks`: for each foundation texture
    // (`region.Channel`) an archetype does not ship, the folder below the root that supplies it. `eyeWetReference` and
    // `eyeWetMesh`, a workaround: the generic head's eye-wet mesh (`eyeWetMesh`) takes the effect of the matching area
    // of a baked character-select model (`eyeWetReference`; CjsAvatarDataMgr.GetEyeWetData).
    // Eyelash category, option and target dimensions move the creator's existing selection into data. These are
    // our defaults, not authored content rules: both sexes previously took eyelashes_01 and composed at 2048x1024.
    sexes: [
        {
            name: "female",
            root: "res:/graphics/character/female/paperdoll/",
            skeleton: "res:/graphics/character/female/skeleton/masterskeletonfemale.gr2",
            defaultMorphs: [ { _type: "CjsDataFloat", name: "BothEyeMissingShape", value: 0.2 } ],
            genericHead: "head/head_generic",
            headSkinMeshes: [ { str: "meshShape" } ],
            headEyeMeshes: [ { str: "Eyeball_Right_GeoShape" }, { str: "Eyeball_Left_GeoShape" } ],
            headLashMeshes: [ { str: "Eyelashes_GeoShape" } ],
            eyelashCategory: "makeup/eyelashes",
            eyelashOption: "eyelashes_01",
            eyelashWidth: 2048,
            eyelashHeight: 1024,
            body: "basenude",
            bodyFallbacks: [
                { name: "body.NormalMap", value: "head/head_generic" },
                { name: "body.SpecularMap", value: "head/head_generic" }
            ],
            eyeWetReference: "res:/graphics/character/unique/characterselect/deteisfemaleclothing/unique.black",
            eyeWetMesh: "EyeWet_GeoShape"
        },
        {
            name: "male",
            root: "res:/graphics/character/male/paperdoll/",
            skeleton: "res:/graphics/character/male/skeleton/masterskeletonmale.gr2",
            defaultMorphs: [ { _type: "CjsDataFloat", name: "LeftEyeMissingShape", value: 0.05 }, { _type: "CjsDataFloat", name: "RightEyeMissingShape", value: 0.05 } ],
            genericHead: "head/head_generic",
            headSkinMeshes: [ { str: "meshShape" } ],
            headEyeMeshes: [ { str: "Eyeball_Right_GeoShape" }, { str: "Eyeball_Left_GeoShape" } ],
            headLashMeshes: [ { str: "Eyelashes_GeoShape" } ],
            eyelashCategory: "makeup/eyelashes",
            eyelashOption: "eyelashes_01",
            eyelashWidth: 2048,
            eyelashHeight: 1024,
            body: "topinner/torso_nude",
            bodyFallbacks: [
                { name: "body.NormalMap", value: "head/head_generic" },
                { name: "body.SpecularMap", value: "head/head_generic" }
            ],
            eyeWetReference: "res:/graphics/character/unique/characterselect/deteismaleclothing/unique.black",
            eyeWetMesh: "EyeWet_GeoShape"
        }
    ],

    // Which name rules give an archetype its bloodline and morph target, in the generic's own
    // shape (CjsCharacterGeneric.bloodlineRule and bloodlineMorphTargetRule), which only the catalogue loads
    // (CjsAvatarDataMgr._GetBloodline). `bloodlineRule`: `headFolderLastWord`, the bloodline is the last
    // word of the folder of the head that depends on the archetype (`head/caldari_deteis` is `deteis`).
    // `bloodlineMorphTargetRule`: `archetypeCodeUpperShape`, the archetype's code in capitals then `Shape`
    // (`archetypes/cdshape` is `CDShape`). Derived: no content record names an archetype's head, bloodline or morph.
    // Ours: the client's paper doll is Python.
    bloodlineRule: "headFolderLastWord",

    bloodlineMorphTargetRule: "archetypeCodeUpperShape",

    // The paper doll texture tables the catalogue reads every map name by
    // (CjsCharacterTextureRoles, built in CjsAvatarDataMgr.SetData), in the generic's own shape.
    // `textureRoles`: the role of each suffix (a CjsCharacterDataTextureRole each: the property it draws into, what
    // its channels hold, the composition operation or the role it is an input of, an empty `operation` or `inputOf`
    // being none, replace or add, whether it is drawn through the option's diffuse coverage, its sources, and the
    // facts no source states, `derived`); a `name` `<family>_<suffix>` is a role for that family alone.
    // `textureRegions`: the regions a file name can carry. `textureAtlas`: where each region sits in the character
    // atlas (a TransformUV0 rect, [u0, v0, u1, v1]). `textureAtlasTolerance`: how far an authored TransformUV0 rect
    // may lie outside an atlas region and still be placed in it; rects are authored as floats.
    // `textureGarmentMaps`: the garment map names, searched folder first, then size tier, then name,
    // `<part>` the part folder's name and `*` any name. The five are one set: an installed library holding texture
    // roles replaces them whole, and must hold all five. Ours: Carbon ships no paper doll, and the client's is Python.
    textureRoles: [
        {
            name: "d",
            families: [ { str: "comp" } ],
            property: "DiffuseMap",
            channels: [ { name: "rgb", value: "colour" }, { name: "a", value: "coverage" } ],
            operation: "Simple",
            inputOf: "",
            plan: "replace",
            covered: false,
            source: "simpleblit (res:/graphics/effect/utility/compositing/simpleblit.fx): RGB = Texture.rgb, SRC_ALPHA/INV_SRC_ALPHA; DiffuseMap, the character effects' texture parameter",
            derived: "its alpha is coverage: matches the look Graphene's earlier character view drew"
        },
        {
            name: "l",
            families: [ { str: "colorize" }, { str: "comp" } ],
            property: "DiffuseMap",
            channels: [
                { name: "rgb", value: "detail, multiplied by the colour areas" },
                { name: "a", value: "coverage (UseMask 0 keeps the detail's alpha)" }
            ],
            operation: "Colorized",
            inputOf: "",
            plan: "replace",
            covered: false,
            source: "colorizedblit D (res:/graphics/effect/utility/compositing/colorizedblit.fx)",
            derived: "drawn as it is (Simple) without a zone map or palette; comp_body_l is a garment detail: matches the look Graphene's earlier character view drew"
        },
        {
            name: "z",
            families: [ { str: "colorize" } ],
            property: "DiffuseMap",
            channels: [
                { name: "r", value: "colour area 1 weight" },
                { name: "g", value: "colour area 2 weight" },
                { name: "b", value: "colour area 3 weight" },
                { name: "a", value: "where colourising applies" }
            ],
            operation: "",
            inputOf: "l",
            plan: "replace",
            covered: false,
            source: "colorizedblit Z, and its one-channel compact zone decode (res:/graphics/effect/utility/compositing/colorizedblit.fx)"
        },
        {
            name: "comp_z",
            families: [ { str: "comp" } ],
            property: "DiffuseMap",
            channels: [
                { name: "r", value: "colour area 1 weight" },
                { name: "g", value: "colour area 2 weight" },
                { name: "b", value: "colour area 3 weight" },
                { name: "a", value: "where colourising applies" }
            ],
            operation: "",
            inputOf: "",
            plan: "replace",
            covered: false,
            source: "the colorizedblit Z decode (res:/graphics/effect/utility/compositing/colorizedblit.fx); every head tattoo folder holds one `comp_head_z` beside its `projection.proj` (resource index)",
            derived: "provisional: the zone of the head tattoo's bake, which is its colourised detail (no source states it): matches the look Graphene's earlier character view drew; every head tattoo's is a 16x16 map of one texel selecting colour area 1 everywhere (all 115, both sexes)"
        },
        {
            name: "n",
            families: [ { str: "comp" } ],
            property: "NormalMap",
            channels: [ { name: "rgb", value: "normal (or two-channel: R = X, A = Y, Z rebuilt)" } ],
            operation: "Simple",
            inputOf: "",
            plan: "replace",
            covered: true,
            source: "covered SimpleBlit replacement (res:/graphics/effect/utility/compositing/simpleblit.fx); RGB at 4k, LA at base (the shipped PNGs' colour types)",
            derived: "the coverage is the option's own diffuse: matches the look Graphene's earlier character view drew"
        },
        {
            name: "s",
            families: [ { str: "comp" }, { str: "colorize" } ],
            property: "SpecularMap",
            channels: [ { name: "rgba", value: "specular (LA at base, RGBA in some variations)" } ],
            operation: "Simple",
            inputOf: "",
            plan: "replace",
            covered: true,
            source: "LA versus RGBA (the shipped PNGs: LA at base, RGBA in some variations); SpecularMap, the character effects' texture parameter",
            derived: "drawn by simpleblit, through the option's diffuse coverage as n; colorize_body_s is a boot's only specular: matches the look Graphene's earlier character view drew"
        },
        {
            name: "tn",
            families: [ { str: "comp" } ],
            property: "NormalMap",
            channels: [
                {
                    name: "rg",
                    value: "signed XY perturbation, (2 * value - 1) * strength / 2 (two-channel: A gives Y)"
                }
            ],
            operation: "Twist",
            inputOf: "",
            plan: "add",
            covered: false,
            source: "twistnormalblit (res:/graphics/effect/utility/compositing/twistnormalblit.fx), two passes ONE/ONE ADD then REV_SUBTRACT, destination alpha kept"
        },
        {
            name: "mn",
            families: [ { str: "comp" } ],
            property: "NormalMap",
            channels: [ { name: "rg", value: "normal XY, Z rebuilt" }, { name: "b", value: "coverage" } ],
            operation: "MaskedNormal",
            inputOf: "",
            plan: "replace",
            covered: false,
            source: "maskednormalblit (res:/graphics/effect/utility/compositing/maskednormalblit.fx): XY = 2 * rg - 1, alpha = b * strength; SRC_ALPHA/INV_SRC_ALPHA, destination alpha kept"
        },
        {
            name: "m",
            families: [ { str: "comp" } ],
            property: "CutMaskMap",
            channels: [ { name: "rgb", value: "black" }, { name: "a", value: "where the body is cut" } ],
            operation: "Simple",
            inputOf: "",
            plan: "replace",
            covered: false,
            source: "black RGB, variable alpha (the shipped comp_body_m.png files), drawn through alpha onto a white target; CutMaskMap, the character effects' texture parameter",
            derived: "the white target and a simpleblit: matches the look Graphene's earlier character view drew"
        }
    ],

    textureRegions: [ { str: "head" }, { str: "body" }, { str: "hair" }, { str: "acc" } ],

    textureAtlas: [
        { name: "body", value: [ 0, 0, 0.5, 1 ] },
        { name: "head", value: [ 0.5, 0, 1, 0.5 ] },
        { name: "hair", value: [ 0.5, 0.5, 0.75, 1 ] },
        { name: "acc", value: [ 0.75, 0.5, 1, 1 ] }
    ],

    textureAtlasTolerance: 0.001,

    textureGarmentMaps: [
        { name: "detail", value: "colorize_body_l" },
        { name: "detail", value: "comp_body_l" },
        { name: "detail", value: "comp_body_d" },
        { name: "detail", value: "_l" },
        { name: "detail", value: "colorize_body_d" },
        { name: "detail", value: "<part>_d" },
        { name: "zone", value: "colorize_body_z" },
        { name: "normal", value: "comp_body_n" },
        { name: "normal", value: "<part>_n" },
        { name: "normal", value: "_n" },
        { name: "normal", value: "colorize_body_n" },
        { name: "normal", value: "<part>_body_n" },
        { name: "normal", value: "comp_body_mn" },
        { name: "normal", value: "*_n" },
        { name: "twist", value: "comp_body_tn" },
        { name: "twist", value: "_tn" },
        { name: "specular", value: "comp_body_s" },
        { name: "specular", value: "<part>_s" },
        { name: "specular", value: "_s" },
        { name: "specular", value: "colorize_body_s" },
        { name: "specular", value: "comb_body_s" },
        { name: "specular", value: "<part>_body_s" },
        { name: "specular", value: "*_s" },
        { name: "cutMask", value: "comp_body_m" }
    ],

    // Corrections of shipped morph data, applied on top in memory: a correction is a setting with a default, and the
    // shipped files are never changed. Each entry: the model (resource path, compared without case), the morph target
    // (a name pattern), and per mesh either mirror (regions: a sphere center/inner/outer in metres, or right:
    // true, inner/outer from the midline, the character's right is -x) or carry (the mirrored mesh it rides). Evidence: the
    // male head_generic.gr2 fatShape is asymmetric: right nostril and left upper lid; the right half of the lower
    // teeth, tongue and upper teeth moves down up to 3.0, 2.9 and 1.7 mm against 0.3 to 0.5 mm on the left
    // (2026-11-13). Each correction's tuning: mirrorTolerance (metres a mirror partner may sit from the mirrored
    // position), seamPrecision (the position key that joins a vertex's UV-seam copies), cell (metres, the mirror search
    // grid), carrySmoothing (metres of skin a riding mesh averages over).

    morphCorrections: [
        {
            name: "male-head-weight-face",
            model: "res:/graphics/character/male/paperdoll/head/head_generic/head_generic.gr2",
            morph: "^fatShape",
            mirrorTolerance: 0.0005, seamPrecision: 1000000, cell: 0.0005, carrySmoothing: 0.005,
            meshes: [
                { name: "meshShape", mirror: [
                    { name: "right nostril", center: [ -0.016, 1.728, 0.13 ], inner: 0.012, outer: 0.022 },
                    { name: "left upper lid", center: [ 0.0375, 1.771, 0.12 ], inner: 0.006, outer: 0.014 } ] },
                { name: "Eyelashes_GeoShape", carry: "meshShape" },
                { name: "EyeWet_GeoShape", carry: "meshShape" },
                { name: "EyeShadow_GeoShape", carry: "meshShape" },
                { name: "Tearducts_GeoShape", carry: "meshShape" }
            ]
        },
        {
            name: "male-head-weight-mouth",
            model: "res:/graphics/character/male/paperdoll/head/head_generic/head_generic.gr2",
            morph: "^fatShape",
            mirrorTolerance: 0.0005, seamPrecision: 1000000, cell: 0.0005, carrySmoothing: 0.005,
            meshes: [
                { name: "TeethLower_GeoShape", mirror: [
                    { name: "right half of the mouth", right: true, inner: 0.004, outer: 0.0005 } ] },
                { name: "Tongue_GeoShape", mirror: [
                    { name: "right half of the mouth", right: true, inner: 0.004, outer: 0.0005 } ] },
                { name: "TeethUpper_GeoShape", mirror: [
                    { name: "right half of the mouth", right: true, inner: 0.004, outer: 0.0005 } ] }
            ]
        }
    ],

    // Corrections of shipped skin weights, applied in memory at the bake: a correction is a setting with a default, and
    // the shipped files are never changed. Each entry: the model (resource path, compared without case), the mesh, and
    // the vertices, by index in the mesh, that take their mirror partners' influences, each bone mirrored Left to Right.
    // Tuning: mirrorTolerance (metres a mirror partner may sit from the mirrored position), cell (metres, the mirror
    // search grid). Evidence: on the female basenude.gr2, five vertices on the left at the top of the cleft carry Hips
    // and a little RightUpLeg where their partners on the right carry 13 to 20% RightUpLeg; with the hips flexed they
    // stand out of the skin by up to 18 mm while their partners sink by up to 5 mm (2026-12-30).

    // The paper doll draws legs_nude. Its PlugShape and LegsShape share three affected positions, including
    // a duplicate on the plug. Three trousers keep the same fault on reshaped copies with different indices.
    // Their right partners lie up to 1.81 mm from the mirrored positions (client 3857798).
    weightCorrections: [
        {
            name: "female-body-weight-hip",
            model: "res:/graphics/character/female/paperdoll/basenude/basenude.gr2",
            mesh: "BasenudeShape",
            vertices: [ 194, 196, 197, 883, 884 ],
            mirrorTolerance: 0.0005, cell: 0.0005
        },
        {
            name: "female-legs-weight-hip",
            model: "res:/graphics/character/female/paperdoll/bottominner/legs_nude/legs_nude.gr2",
            mesh: "LegsShape",
            vertices: [ 194, 196, 197, 883, 884 ],
            mirrorTolerance: 0.0005, cell: 0.0005
        },
        {
            name: "female-plug-weight-hip",
            model: "res:/graphics/character/female/paperdoll/bottominner/legs_nude/legs_nude.gr2",
            mesh: "PlugShape",
            vertices: [ 1, 3, 4, 22, 23, 40 ],
            mirrorTolerance: 0.0005, cell: 0.0005
        },
        {
            name: "female-pantsalf_01-weight-hip",
            model: "res:/graphics/character/female/paperdoll/bottomouter/pantsalf_01/pantsalf_01.gr2",
            mesh: "LegsShape",
            vertices: [ 70, 178 ],
            mirrorTolerance: 0.002, cell: 0.002
        },
        {
            name: "female-pantscorpbusinessf01-weight-hip",
            model: "res:/graphics/character/female/paperdoll/bottomouter/pantscorpbusinessf01/pantscorpbusinessf01.gr2",
            mesh: "LegsShape",
            vertices: [ 162 ],
            mirrorTolerance: 0.002, cell: 0.002
        },
        {
            name: "female-pantsslf_01-weight-hip",
            model: "res:/graphics/character/female/paperdoll/bottomouter/pantsslf_01/pantsslf_01.gr2",
            mesh: "LegsShape",
            vertices: [ 70, 178 ],
            mirrorTolerance: 0.002, cell: 0.002
        }
    ],

    // The dependant meshes the paper doll draws with their owner's diffuse. Ours: no content states which dependant
    // meshes draw, with whose diffuse or with which overrides, and the client's paper doll is Python. Each entry: path,
    // the dependant's modifier path; owner, the definition member whose worn garment lists it; state, the owner's field
    // naming the version to draw (0 the folder's own model, n its vN); diffuseSize, the width and height of the target
    // the colourised detail is drawn into (2048). diffuseOwner optionally names a different
    // garment supplying that detail: the bottom requests the waist tuck mesh, but the top paints it. An empty state
    // selects the folder's own model. Its areas take the setup the
    // catalogue resolves for its category (GetModelAreaData over `areaShaders`, whose drape rule sets TransformUV0 and
    // DecalClip). Edit freely: the catalogue reads this as data.
    meshDependants: [
        {
            path: "dependants/drape/standard",
            owner: "topMiddle",
            state: "tuck",
            diffuseSize: [ 2048, 2048 ]
        },
        {
            // Ours, inferred from the isolated mesh: Tuck_BodyUvShape's DoubleLinear has empty maps. The composed
            // body diffuse paints skin at the waist; the top's diffuse fills the gap. No active top means no tuck
            // mesh; outer tops are not an implicit substitute. The trousers' metadata requests this mesh.
            path: "dependants/tuck/basic",
            owner: "bottomOuter",
            diffuseOwner: "topMiddle",
            state: "",
            diffuseSize: [ 2048, 2048 ]
        }
    ],

    // The paper doll parts that cannot be worn together: each group lists definition members of which at most one is
    // worn (on with an option). When two are, the one switched on last stays; a character restored wearing both keeps
    // the later part in its group. Ours: the client's paper doll is Python and no metadata states it. The top and the
    // over top: no shipped recipe wears both (63 recipes, build 3687575: 30 with a top, 6 with an over top, none with
    // both), and both list dependants/drape, so wearing both brought two drapes whose shapes conflict, so they are not
    // worn together. Edit freely: the catalogue reads this as data.
    exclusiveParts: [
        { members: [ { str: "topMiddle" }, { str: "topOuter" } ] }
    ],

    // The categories whose items' covers apply nothing (CjsAvatarRules.coveredParts); empty, every item's covers apply.
    // The body augmentations were seen to cover outer, but neither their metadata nor a jacket's occludes the other,
    // and a shipped NPC recipe (npc/lucastenzin.prs) wears an augmentation under a jacket. Ours: the client's paper
    // doll is Python. Edit freely: the catalogue reads this as data.
    coverExcept: [ "makeup/bodyaugmentations" ],

    // The body carriers: the nude parts every character wears under its garments, and the folders a garment's own body
    // pieces come from. Ours: the client's paper doll is Python, so no Carbon source states these. parts: each nude
    // part, drawn while nothing covers or replaces it, with the dependant categories whose dependants it names as its
    // own carriers (the torso's sleeves). garmentDependants: the dependant categories whose models are body pieces a
    // garment can ask for (sleeves, collar, hood); each model there is a carrier a worn garment shows. cutMaskClip:
    // which nude carrier areas the composed cut mask clips (the clip parameter set to 1): an area holding the mask
    // resource whose influence parameter is above the threshold. At 0 (legs_nude) the shader's alpha is the composed
    // bake's, which clipping would cut away; a garment's own body piece is never clipped. meshCopy: when a shown
    // garment model carries its own copy of a nude carrier's mesh (the same mesh name, and at least share of its
    // bind-pose vertices on the carrier mesh's, positions compared at 1/positionScale metres), the carrier is not worn:
    // not drawn and not counted in the fitting, as the client's bakes. Chosen from the measured female corpus: robeaf01's
    // cloth TorsoShape and the blank bottom's stub LegsShape 0.000; the reshaped LegsShape of the bottom families 0.209
    // (pantsprtf01) to 0.809 (pantsmf01); 0.1 sits between them. meshReplaceShare: a shown garment body piece with a
    // mesh of a nude carrier mesh's name and at least this share of its bind-pose vertices on it replaces that carrier
    // whole, which is then not worn, as a copied one: the female collar's Torso4Shape is torso_nude's, every vertex
    // (1.000), and the male collar's meshes are torso_nude's (1.000); the sleeves share their shoulder seam (0.045 to
    // 0.077), and the male tshirt_01 sleeve 0.716 of the standard sleeve, which still draws under it. shells: whether a
    // nude carrier's cut-mask shells draw (a mesh whose every area is transparent with the cutMaskClip influence above
    // its threshold: torso_nude's Torso5Shape, BridgeShape and Torso4Shape). Not drawn (nothing seen so far needs them): the neck shell's top sits 1.8 mm under the head, a visible seam; the nape patch
    // draws an unpainted atlas corner; the shells poke through tight tops. backingCutout: every carrier's opaque and
    // decal areas whose cutout colour parameter has a weight above alpha are set to alpha, so the backing areas draw
    // the composite instead of darkening towards their cutout colour (the male torso's backing has no separate shell).
    // Edit freely: the catalogue reads this as data.
    // In the generic: parts is bodyCarriers, garmentDependants is bodyCarrierGarmentDependants, and each group is plain
    // fields (cutMaskClip*, meshCopy*, meshReplaceShare, shellsDraw, backingCutout*). A library that holds body
    // carriers replaces them all, and must give every name and both shares and the position scale above 0.
    bodyCarriers: [
        { path: "topinner/torso_nude", dependants: [ { str: "dependants/sleevesupper" }, { str: "dependants/sleeveslower" } ] },
        { path: "bottominner/legs_nude", dependants: [] },
        { path: "hands/hands_nude", dependants: [] },
        { path: "feet/feet_nude", dependants: [] }
    ],
    bodyCarrierGarmentDependants: [ { str: "dependants/sleevesupper" }, { str: "dependants/sleeveslower" }, { str: "dependants/collar" }, { str: "dependants/hood" } ],
    cutMaskClipResource: "CutMaskMap", cutMaskClipInfluence: "CutMaskInfluence", cutMaskClipAbove: 0, cutMaskClipParameter: "DecalClip",
    meshCopyShare: 0.1, meshCopyPositionScale: 10000, meshReplaceShare: 1,
    shellsDraw: false,
    backingCutoutParameter: "MaterialCutoutColor", backingCutoutAlpha: 0,

    // The catalogue's indexing: which files it lists, what each is, and how its reader lays a file onto its record.
    // Ours: the client's paper doll is Python. sourceRoots: the res: folders it indexes; sourceExcludes: what below them
    // it never indexes. sourceTypes: each source type's record class, the file shape it stores (CjsCharacterPdpType),
    // and its layout: envelope (the file is the record's value, its name the path), generic (its records are the
    // generic's), slots (an envelope tuple's fields in order), pathOnly (indexed, never read), derived (made by the
    // catalogue: a part join). sourceRows: which res: pattern is which source type; plain .yaml files say nothing of
    // what they are, so their folder and name do. sourceBlackPatterns: the .black/.red resources indexed by path (a
    // pattern without its extension); sourceStaticNames: the res:/staticdata/<name>.fsdbinary files indexed by path.
    // sourceListForms (normalizeCharacterYamlValues): per record class and file key, a positional form (the key's list
    // fills these fields in order) or a records form (the key becomes a list of records: keyed, a mapping whose key
    // fills that field; value, the field a whole value fills; tuple / tupleByLength, the fields a tuple fills, rest the
    // trailing items). Incarna's interiors and shader descriptions are not the catalogue's.
    // In the generic's own shape. CjsCharacterLibraryConfiguration reads the shipped generic's; an installed library's
    // generic does not change the indexing yet. Edit freely: the catalogue reads this as data.
    sourceRoots: [ "res:/graphics/character/", "res:/animation/", "res:/animation_gstate/", "res:/dx9/model/character/", "res:/dx9/scene/postprocess/", "res:/ui/texture/charactercreation/backdrops/", "res:/staticdata/" ],
    sourceExcludes: [ "**/*.py", "**/*.pickle", "**/*.apb", "**/*.16", "**/*.64", "**/*.128", "**/*.256", "**/*.512", "**/*.1024" ],
    sourceTypes: [
        { name: "parts", className: "CjsCharacterPart", pdpType: CjsCharacterPdpType.PART, derived: true },
        { name: "avatarPartMetaData", className: "paperDoll.AvatarPartMetaData", pdpType: CjsCharacterPdpType.AVATAR_PART_META_DATA },
        { name: "colorVariations", className: "CjsCharacterColorVariation", pdpType: CjsCharacterPdpType.COLOR_VARIATION },
        { name: "baseColors", className: "CjsCharacterBaseColor", pdpType: CjsCharacterPdpType.BASE_COLOR, envelope: true },
        { name: "types", className: "CjsCharacterType", pdpType: CjsCharacterPdpType.TYPE, envelope: true, slots: [ "partPath", "variation", "colorVariant", "bloodlineIDs" ] },
        { name: "projectedDecals", className: "paperDoll.ProjectedDecal", pdpType: CjsCharacterPdpType.PROJECTED_DECAL },
        { name: "cameras", className: "CjsCharacterCamera", pdpType: CjsCharacterPdpType.CAMERA },
        { name: "cameraSequences", className: "CjsCharacterCamera", pdpType: CjsCharacterPdpType.CAMERA_SEQUENCE },
        { name: "positions", className: "CjsCharacterPosition", pdpType: CjsCharacterPdpType.POSITION },
        { name: "poses", className: "CjsCharacterPose", pdpType: CjsCharacterPdpType.POSE, envelope: true },
        { name: "lights", className: "CjsCharacterLightRig", pdpType: CjsCharacterPdpType.LIGHT_RIG },
        { name: "backgrounds", className: "CjsCharacterBackground", pdpType: CjsCharacterPdpType.BACKGROUND },
        { name: "posts", className: "CjsCharacterPost", pdpType: CjsCharacterPdpType.POST },
        { name: "scalarPosts", className: "CjsCharacterPost", pdpType: CjsCharacterPdpType.POST_SCALAR },
        { name: "characters", className: "CjsCharacterPreset", pdpType: CjsCharacterPdpType.PRESET },
        { name: "scenes", className: "CjsCharacterScene", pdpType: CjsCharacterPdpType.SCENE },
        { name: "curveSetMetadata", className: "CjsCharacterCurveSetMetadata", pdpType: CjsCharacterPdpType.CURVE_SET_METADATA },
        { name: "curveCacheLists", className: "CjsCharacterCurveCacheList", pdpType: CjsCharacterPdpType.CURVE_CACHE_LIST, envelope: true },
        { name: "materialSets", className: "CjsCharacterMaterialSet", pdpType: CjsCharacterPdpType.MATERIAL_SET },
        { name: "animationInfo", className: "CjsCharacterAnimationInfo", pdpType: CjsCharacterPdpType.ANIMATION_INFO, envelope: true, generic: true },
        { name: "movementStates", className: "CjsCharacterMovementStates", pdpType: CjsCharacterPdpType.MOVEMENT_STATES, envelope: true, generic: true },
        { name: "animationData", className: "CjsCharacterAnimationData", pdpType: CjsCharacterPdpType.ANIMATION_DATA, envelope: true, generic: true },
        { name: "animationOffsets", className: "CjsCharacterAnimationOffsets", pdpType: CjsCharacterPdpType.ANIMATION_OFFSETS, envelope: true, generic: true },
        { name: "bindPoses", className: "CjsCharacterBindPose", pdpType: CjsCharacterPdpType.BIND_POSE, envelope: true, generic: true },
        { name: "postBaseNames", className: "CjsCharacterPostBaseNames", pdpType: CjsCharacterPdpType.POST_BASE_NAMES, envelope: true, generic: true },
        { name: "blendShapes", className: "CjsCharacterBlendShapes", pdpType: CjsCharacterPdpType.BLEND_SHAPES, envelope: true, generic: true },
        { name: "faceMappings", className: "CjsCharacterFaceMapping", pdpType: CjsCharacterPdpType.FACE_MAPPING, envelope: true, generic: true },
        { name: "faceTweakSettings", className: "CjsCharacterFaceTweakSettings", pdpType: CjsCharacterPdpType.FACE_TWEAK_SETTINGS, generic: true },
        { name: "modifierNames", className: "CjsCharacterModifierNames", pdpType: CjsCharacterPdpType.MODIFIER_NAMES, envelope: true, generic: true },
        { name: "sculptingLimits", className: "CjsCharacterSculptingLimits", pdpType: CjsCharacterPdpType.SCULPTING_LIMITS, generic: true },
        { name: "fieldSets", className: "CjsCharacterFieldSet", pdpType: CjsCharacterPdpType.FIELD_SET, generic: true },
        { name: "clips", className: "CjsCharacterClip", pdpType: CjsCharacterPdpType.CLIP, pathOnly: true },
        { name: "rigs", className: "CjsCharacterRig", pdpType: CjsCharacterPdpType.RIG, pathOnly: true },
        { name: "gstates", className: "CjsCharacterGState", pdpType: CjsCharacterPdpType.GSTATE, pathOnly: true },
        { name: "textures", className: "CjsCharacterTexture", pdpType: CjsCharacterPdpType.TEXTURE, pathOnly: true },
        { name: "blackResources", className: "CjsCharacterNamedValue", pdpType: CjsCharacterPdpType.BLACK_RESOURCE, pathOnly: true },
        { name: "geometryResources", className: "CjsCharacterNamedValue", pdpType: CjsCharacterPdpType.GEOMETRY_RESOURCE, pathOnly: true },
        { name: "staticResources", className: "CjsCharacterNamedValue", pdpType: CjsCharacterPdpType.STATIC_RESOURCE, pathOnly: true },
    ],
    sourceRows: [
        { match: "res:/graphics/character/global/facesetup/animationdata.yaml", sourceType: "animationData" },
        { match: "res:/graphics/character/unique/characterselect/*/animationoffsets.yaml", sourceType: "animationOffsets" },
        { match: "res:/graphics/character/**/metadata.yaml", sourceType: "avatarPartMetaData" },
        { match: "res:/graphics/character/global/paperdolllibrary/backgrounds/*.yaml", sourceType: "backgrounds" },
        { match: "res:/graphics/character/**/*.base", sourceType: "baseColors" },
        { match: "res:/graphics/character/global/facesetup/basefemalebindpose.yaml", sourceType: "bindPoses" },
        { match: "res:/graphics/character/global/facesetup/basemalebindpose.yaml", sourceType: "bindPoses" },
        { match: "res:/graphics/character/global/paperdolllibrary/posts/basename", sourceType: "postBaseNames" },
        { match: "res:/graphics/character/unique/characterselect/*/blendshapes.yaml", sourceType: "blendShapes" },
        { match: "res:/graphics/character/global/paperdolllibrary/cameras/*.yaml", sourceType: "cameras" },
        { match: "res:/graphics/character/global/paperdolllibrary/characters/*.yaml", sourceType: "characters" },
        { match: "res:/graphics/character/**/*.color", sourceType: "colorVariations" },
        { match: "res:/graphics/character/global/facesetup/*.face", sourceType: "faceMappings" },
        { match: "res:/graphics/character/global/facesetup/facetweaksettings.yaml", sourceType: "faceTweakSettings" },
        { match: "res:/graphics/character/**/*.info", sourceType: "materialSets" },
        { match: "res:/graphics/character/**/modifiernames.yaml", sourceType: "modifierNames" },
        { match: "res:/graphics/character/**/*.pose", sourceType: "poses" },
        { match: "res:/graphics/character/global/paperdolllibrary/positions/*.yaml", sourceType: "positions" },
        { match: "res:/graphics/character/global/paperdolllibrary/posts/*.yaml", sourceType: "posts" },
        { match: "res:/graphics/character/**/*.proj", sourceType: "projectedDecals" },
        { match: "res:/graphics/character/global/facesetup/scultpinglimits/*.yaml", sourceType: "sculptingLimits" },
        { match: "res:/graphics/character/global/facesetup/*.trif", sourceType: "fieldSets" },
        { match: "res:/graphics/character/**/*.type", sourceType: "types" },
        { match: "res:/animation/animinfo.yaml", sourceType: "animationInfo" },
        { match: "res:/animation/movementstates.yaml", sourceType: "movementStates" },
        { match: "res:/animation_gstate/scenes/**/curvesets/*_metadata.yaml", sourceType: "curveSetMetadata" },
        { match: "res:/animation_gstate/scenes/**/background.yaml", sourceType: "backgrounds" },
        { match: "res:/animation_gstate/scenes/**/camera.yaml", sourceType: "cameras" },
        { match: "res:/animation_gstate/scenes/**/curve_cache_list.yaml", sourceType: "curveCacheLists" },
        { match: "res:/animation_gstate/scenes/**/*_curve_cache_list.yaml", sourceType: "curveCacheLists" },
        { match: "res:/animation_gstate/scenes/**/position_*.yaml", sourceType: "positions" },
        { match: "res:/animation_gstate/scenes/**/post.yaml", sourceType: "posts" },
        { match: "res:/animation_gstate/scenes/**/scene.yaml", sourceType: "scenes" },
        { match: "res:/animation_gstate/scenes/**/scene-new.yaml", sourceType: "scenes" },
        { match: "res:/graphics/character/global/paperdolllibrary/lights/*.yaml", sourceType: "lights" },
        { match: "res:/animation_gstate/scenes/**/lights.yaml", sourceType: "lights" },
        { match: "res:/animation/charactercreatorv2/gstate/*.gsf", sourceType: "gstates" },
        { match: "res:/animation_gstate/gstate/*.gsf", sourceType: "gstates" },
        { match: "res:/animation/charactercreatorv2/female/**/*.gr2", sourceType: "clips" },
        { match: "res:/animation/charactercreatorv2/male/**/*.gr2", sourceType: "clips" },
        { match: "res:/animation/portraitcreator/female/**/*.gr2", sourceType: "clips" },
        { match: "res:/animation/portraitcreator/male/**/*.gr2", sourceType: "clips" },
        { match: "res:/animation_gstate/female/granny/**/*.gr2", sourceType: "clips" },
        { match: "res:/animation_gstate/male/granny/**/*.gr2", sourceType: "clips" },
        { match: "res:/animation/charactercreatorv2/master_rigs/**/*.gr2", sourceType: "rigs" },
        { match: "res:/animation_gstate/master_rigs/granny/**/*.gr2", sourceType: "rigs" },
        { match: "res:/graphics/character/**/*.gr2", sourceType: "geometryResources" },
        { match: "res:/graphics/character/**/*.png", sourceType: "textures" },
        { match: "res:/graphics/character/**/*.dds", sourceType: "textures" },
        { match: "res:/graphics/character/**/*.tga", sourceType: "textures" },
        { match: "res:/ui/texture/charactercreation/backdrops/*.dds", sourceType: "textures" },
        { match: "res:/ui/texture/charactercreation/backdrops/*.png", sourceType: "textures" },
        // The portrait post-process's textures (character_postprocess.black, portraitlut.black name them).
        { match: "res:/dx9/scene/postprocess/lutdefault.dds", sourceType: "textures" },
        { match: "res:/dx9/scene/postprocess/ncc_normal.dds", sourceType: "textures" },
    ],
    sourceBlackPatterns: [ "res:/graphics/character/**/*", "res:/animation_gstate/scenes/**/curvesets/*", "res:/animation_gstate/scenes/**/lights_client", "res:/dx9/model/character/corpse/corpse_rotation", "res:/dx9/scene/postprocess/character_postprocess", "res:/dx9/scene/postprocess/portraitlut" ],
    // sourceTagNames: a Python class tag the content writes for a class registered under another name (name, the
    // tag's class; value, the registered name). Older .proj files name the decal class by its former module path.
    sourceTagNames: [ { name: "eve.client.script.paperDoll.projectedDecals.ProjectedDecal", value: "paperDoll.ProjectedDecal" } ],
    sourceStaticNames: [ "ancestries", "archetypes", "bloodlines", "character_avatarbehaviors", "character_colorlocations", "character_colornames", "character_modifierlocations", "character_portraitresources", "character_resources", "character_sculptinglocations", "npccharacters", "paperdolls", "races" ],
    sourceListForms: [
        { _type: "CjsCharacterDataListFormPositional", className: "CjsCharacterColorVariation", key: "colors", fields: [ "color1", "color2", "color3" ] },
        { _type: "CjsCharacterDataListFormPositional", className: "CjsCharacterColorVariation", key: "specularColors", fields: [ "specularColor1", "specularColor2", "specularColor3" ] },
        { _type: "CjsCharacterDataListFormPositional", className: "CjsCharacterColorVariation", key: "patternColors", fields: [ "patternColor1", "patternColor2", "patternColor3", "patternAreaColor2", "patternAreaColor3", "patternTransform", "patternRotation" ] },
        { _type: "CjsCharacterDataListFormPositional", className: "CjsCharacterAttributes", key: "ambientColor", fields: [ "ambientColor" ] },
        { _type: "CjsCharacterDataListFormPositional", className: "CjsCharacterAttributes", key: "color", fields: [ "color" ] },
        { _type: "CjsCharacterDataListFormPositional", className: "CjsCharacterAttributes", key: "incandescence", fields: [ "incandescence" ] },
        { _type: "CjsCharacterDataListFormPositional", className: "CjsCharacterAttributes", key: "transparency", fields: [ "transparency" ] },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterPose", key: "value", keyed: "name" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterBindPose", key: "value", keyed: "name" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterAnimationData", key: "value", keyed: "name" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterAnimationInfo", key: "value", keyed: "name" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterFieldSet", key: "Fields", keyed: "name" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterMaterialSet", key: "Materials", keyed: "name" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterMaterial", key: "Textures", keyed: "name", value: "value" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterAnimationInfoEntry", key: "ControlParameters", keyed: "name", value: "value" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterBlendShapes", key: "value", keyed: "name", value: "value" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterFaceTweakSettings", key: "gammaCurves", keyed: "name", value: "value" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterAnimationOffsets", key: "value", keyed: "name", value: "value" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterSculptingLimits", key: "limits", keyed: "name", tuple: [ "min", "max" ] },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterFaceMapping", key: "value", keyed: "name", tupleByLength: [ { length: 4, fields: [ "joint", "index", "axis" ] }, { length: 7, fields: [ "joint", "pairedJoint", "index" ] } ], rest: "values" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterField", key: "Triangles", keyed: "index", value: "vertices" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterField", key: "Tris", value: "corners" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterField", key: "VertData", keyed: "index", value: "parameters" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterField", key: "VertPositions", keyed: "index", value: "position" },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterFieldTri", key: "corners", tuple: [ "vertex", "position" ] },
        { _type: "CjsCharacterDataListFormRecords", className: "CjsCharacterFieldVertexData", key: "parameters", tuple: [ "name", "value" ] },
    ]

};
