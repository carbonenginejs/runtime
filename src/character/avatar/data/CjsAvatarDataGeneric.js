import { meta, type } from "#schema";
import "../../model/source/CjsCharacterDataSex.js";
import "../../model/source/CjsCharacterDataPartGroup.js";
import "../../model/source/CjsCharacterDataMeshDependant.js";
import "../../model/source/CjsCharacterDataBodyCarrier.js";
import "../../model/source/CjsCharacterDataString.js";
import "../../model/source/CjsCharacterDataTextureRole.js";
import "../../model/source/CjsCharacterDataNamedValue.js";
import "../../model/source/CjsCharacterDataParameter.js";
import "./CjsAvatarDataTarget.js";
import "./CjsAvatarDataOperation.js";

/**
 * @typedef {import("../../model/source/CjsCharacterDataSex.js").CjsCharacterDataSex} CjsCharacterDataSex
 * @typedef {import("./CjsAvatarDataTarget.js").CjsAvatarDataTarget} CjsAvatarDataTarget
 * @typedef {import("./CjsAvatarDataOperation.js").CjsAvatarDataOperation} CjsAvatarDataOperation
 * @typedef {import("../../model/source/CjsCharacterDataPartGroup.js").CjsCharacterDataPartGroup} CjsCharacterDataPartGroup
 * @typedef {import("../../model/source/CjsCharacterDataMeshDependant.js").CjsCharacterDataMeshDependant} CjsCharacterDataMeshDependant
 * @typedef {import("../../model/source/CjsCharacterDataBodyCarrier.js").CjsCharacterDataBodyCarrier} CjsCharacterDataBodyCarrier
 * @typedef {import("../../model/source/CjsCharacterDataString.js").CjsCharacterDataString} CjsCharacterDataString
 * @typedef {import("../../model/source/CjsCharacterDataTextureRole.js").CjsCharacterDataTextureRole} CjsCharacterDataTextureRole
 * @typedef {import("../../model/source/CjsCharacterDataNamedValue.js").CjsCharacterDataNamedValue} CjsCharacterDataNamedValue
 * @typedef {import("../../model/source/CjsCharacterDataParameter.js").CjsCharacterDataParameter} CjsCharacterDataParameter
 */

/**
 * A character DNA: a sex's default paper doll, in today's form (`factory/defaults/default*PaperDoll.json`). Each part
 * named starts in the values given; every other part starts switched off.
 * @typedef {{ sex: string, description?: string, parts: Object<string, object> }} CjsAvatarDataDNA
 */


/**
 * Catalogue facts that span part types. The engine reads these and trusts them; changing an order means editing
 * this data.
 *
 * Modelled on: `EveSOFDataGeneric` (`EveSOFData.h:2392`).
 */
@meta.define({
    name: "CjsAvatarDataGeneric",
    members: [
        [ meta.ATTR, "buildOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "targetOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sexes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaults", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultVariation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "exclusiveParts", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "meshDependants", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyCarriers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyCarrierGarmentDependants", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureRoles", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureRegions", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureAtlas", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureAtlasTolerance", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureGarmentMaps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureGarmentRoles", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "paletteAreas", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultPalettes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sharedPaletteFolder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "coverageClears", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "operations", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textureEncodings", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "medianAlphaStride", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternFolder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternSuffix", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataGeneric
{

    /** Part type names in the order the avatar factory runs their build classes. */
    @type.string.array()
    buildOrder = [];

    /** Part type names in the order their layers bake, first drawn first. */
    @type.string.array()
    bakeOrder = [];

    /**
     * The composed targets after the foundation, in binding order, each with its rules.
     * @type {CjsAvatarDataTarget[]}
     */
    @type.list("CjsAvatarDataTarget")
    targetOrder = [];

    /**
     * Each sex's resource facts, keyed by `name`: its paper doll root, below which every part type's category sits,
     * and the rest of today's generic sex record (`CjsCharacterDataSex`).
     * @type {CjsCharacterDataSex[]}
     */
    @type.list("CjsCharacterDataSex")
    sexes = [];

    /**
     * Each sex's default DNA, keyed by sex: the sexes a recipe may name are its keys. No record class holds a DNA, so
     * each is the plain object today's files state, held as a script object (Carbon's PYOBJECTPTR, as the client's
     * Python holds a dict) and copied out whole with the generic. No file reader reads it: `shippedData` supplies it.
     * @type {Object<string, CjsAvatarDataDNA>}
     */
    @type.pyObject
    defaults = {};

    /**
     * The variation a recipe entry or a `.type` means when it names none: the two match when their variations, this
     * one standing for an empty one, are equal without case (`CjsCharacterLibraryManager.js:1741`).
     */
    @type.string
    defaultVariation = "";

    /**
     * The part types that cannot be worn together: each group's members are part type names, of which the paper doll
     * rules let one be worn (`CjsAvatarRules.exclusiveParts`). Today's generic's (`CjsCharacterGeneric.exclusiveParts`).
     * @type {CjsCharacterDataPartGroup[]}
     */
    @type.list("CjsCharacterDataPartGroup")
    exclusiveParts = [];

    /**
     * The dependant meshes drawn with an owner's diffuse, each its owner and the owner's state member by part type
     * (`CjsAvatarRules.meshDependantStates`). Today's generic's (`CjsCharacterGeneric.meshDependants`).
     * @type {CjsCharacterDataMeshDependant[]}
     */
    @type.list("CjsCharacterDataMeshDependant")
    meshDependants = [];

    /**
     * The nude body carriers, each its folder below the sex's root and the dependant categories its metadata names as
     * its own carriers (`CjsAvatarRules.bodyCarriers`). Today's generic's (`CjsCharacterGeneric.bodyCarriers`).
     * @type {CjsCharacterDataBodyCarrier[]}
     */
    @type.list("CjsCharacterDataBodyCarrier")
    bodyCarriers = [];

    /**
     * The dependant categories whose model folders are body pieces a garment can ask for (sleeves, collar, hood).
     * Today's generic's (`CjsCharacterGeneric.bodyCarrierGarmentDependants`).
     * @type {CjsCharacterDataString[]}
     */
    @type.list("CjsCharacterDataString")
    bodyCarrierGarmentDependants = [];

    /**
     * The paper doll texture roles: what a map whose name ends in a suffix is (its property, operation, the role it is
     * an input of, replace or add, whether it draws through its option's diffuse coverage). Today's generic's
     * (`CjsCharacterGeneric.textureRoles`), read in place from the shipped generic; with the four members below it is
     * the set the catalogue reads every map name by (`CjsAvatarDataMgr.GetTextureRoleSet`).
     * @type {CjsCharacterDataTextureRole[]}
     */
    @type.list("CjsCharacterDataTextureRole")
    textureRoles = [];

    /**
     * The regions a texture file name can carry (`head`, `body`, `hair`, `acc`). Today's generic's.
     * @type {CjsCharacterDataString[]}
     */
    @type.list("CjsCharacterDataString")
    textureRegions = [];

    /**
     * Where each region sits in the character atlas, as an area's `TransformUV0` places it: [u0, v0, u1, v1] by region.
     * Today's generic's.
     * @type {CjsCharacterDataParameter[]}
     */
    @type.list("CjsCharacterDataParameter")
    textureAtlas = [];

    /** How far an authored rect may lie outside an atlas region and still be placed in it. Today's generic's. */
    @type.float64
    textureAtlasTolerance = 0;

    /**
     * The garment map names, by the map they give (`detail`, `zone`, `normal`, `twist`, `specular`, `cutMask`), one name
     * per entry, searched in order. Today's generic's.
     * @type {CjsCharacterDataNamedValue[]}
     */
    @type.list("CjsCharacterDataNamedValue")
    textureGarmentMaps = [];

    /**
     * The texture role each garment map draws as, by the map it gives (`name`): a role's suffix (`value`). A map draws
     * as the entry for its map whose suffix ends its name (`comp_body_mn`, a masked normal), else as that map's first
     * (`detail` is `l`, colourised through `zone`, `z`; `normal`, `specular` and `cutMask` are `n`, `s` and `m`;
     * `twist` is `tn`).
     * @type {CjsCharacterDataNamedValue[]}
     */
    @type.list("CjsCharacterDataNamedValue")
    textureGarmentRoles = [];

    /**
     * The colour areas a palette file sets, by the ending of its name: the first entry whose `name` ends the file's
     * name, its `value` a mask of areas 1 to 3 in x, y and z. An entry named "" is the rest.
     * @type {CjsCharacterDataParameter[]}
     */
    @type.list("CjsCharacterDataParameter")
    paletteAreas = [];

    /** The palette names an option takes, in order, when none is chosen and its colour variants name none. */
    @type.string.array()
    defaultPalettes = [];

    /** The folder of a part type's category that holds its shared palettes (the `shared` and `variant` rules). */
    @type.string
    sharedPaletteFolder = "";

    /**
     * What a part type that clears under its coverage (`CjsAvatarDataPartType.coverageClear`) draws first into each
     * channel: the texture by channel name.
     * @type {CjsCharacterDataNamedValue[]}
     */
    @type.list("CjsCharacterDataNamedValue")
    coverageClears = [];

    /**
     * The compositing operations a layer names, each its effect and how a layer binds to it, keyed by `name`
     * (`CjsAvatarCompositor`).
     * @type {CjsAvatarDataOperation[]}
     */
    @type.list("CjsAvatarDataOperation")
    operations = [];

    /**
     * The encoding flag suffixes a compositing effect reads (`name`, as `_L8`) and the pixel formats, by
     * `PixelFormat` name (`value`), that set each: a flag is 1 for a texture of a listed format, else 0. A suffix
     * repeats for each of its formats.
     * @type {CjsCharacterDataNamedValue[]}
     */
    @type.list("CjsCharacterDataNamedValue")
    textureEncodings = [];

    /** The grid step, in texels, over which an output's base takes the median alpha of a layer's texture. */
    @type.uint32
    medianAlphaStride = 0;

    /** The folder a palette's named pattern texture lies in. */
    @type.string
    patternFolder = "";

    /** What follows a pattern's name, lower-cased, in its texture's file name. */
    @type.string
    patternSuffix = "";

}
