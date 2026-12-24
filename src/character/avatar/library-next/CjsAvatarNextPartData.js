import { meta, type } from "#schema";
import { CjsAvatarNextPartDataList } from "./CjsAvatarNextPartDataList.js";
import { blueEnums } from "#enums/CjsBlueEnumRegistry";

/**
 * One part type's Set: the fields every type has, and, as a list, its options (`listing`, looked up by sex and name).
 * A type's class adds its own fields and names its Item class in `itemClass`.

 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartData",
    chainTo: CjsAvatarNextPartDataList,
    members: [
        [ meta.ATTR, "part", meta.READ ],
        [ meta.ATTR, "folder", meta.READ ],
        [ meta.ATTR, "buildClass", meta.READ ],
        [ meta.ATTR, "targets", meta.READ ],
        [ meta.ATTR, "numColorAreas", meta.READ ],
        [ meta.ATTR, "options", meta.READ ],
        [ meta.ATTR, "maps", meta.READ ],
        [ meta.ATTR, "palettes", meta.READ ]
    ]
})
export class CjsAvatarNextPartData extends CjsAvatarNextPartDataList
{

    /**
     * How a type's options are listed. Used by `options`.
     * - `TYPE` ("type"): each `.type` its folders hold.
     * - `FOLDER` ("folder"): each first-level folder of its category.
     * - `SELF` ("self"): the category folder alone.
     */
    static Options = Object.freeze({ TYPE: "type", FOLDER: "folder", SELF: "self" });

    /**
     * How an option's maps are found. Used by `maps`.
     * - `NAME` ("name"): a variation's map replaces the folder's of the same name (map decals).
     * - `COMPOSED` ("composed"): the composed names in the option's folder.
     * - `VARIATION` ("variation"): the composed names of the variation folder, else the part folder (hair).
     * - `ACCESSORY` ("accessory"): by region and role across the item's folders (accessories).
     * - `CATALOG` ("catalog"): one map per stem directly in the part folder, no variation.
     * - `GARMENT` ("garment"): the garment name lists, the variation folder first.
     */
    static Maps = Object.freeze({ NAME: "name", COMPOSED: "composed", VARIATION: "variation", ACCESSORY: "accessory", CATALOG: "catalog", GARMENT: "garment" });

    /**
     * Where an option's palettes are. Used by `palettes`.
     * - `OWN` ("own"): the `.color` files directly in the option's folder.
     * - `SHARED` ("shared"): those and the category's shared palette folder.
     * - `VARIANT` ("variant"): its own where its `.type` names one, else the category's shared palette folder (hair).
     * - `FOLDERS` ("folders"): the `.color` files of an accessory's folders.
     * - `STYLES` ("styles"): every option's palette, its own first (beards).
     */
    static Palettes = Object.freeze({ OWN: "own", SHARED: "shared", VARIANT: "variant", FOLDERS: "folders", STYLES: "styles" });

    /**
     * How a type's look is composed. Used by `blend`.
     * - `DECAL` ("DECAL"): its maps drawn as decals.
     * - `COLORIZE` ("COLORIZE"): its maps colourised through its palette.
     * - `MATERIAL` ("MATERIAL"): its maps baked as a material.
     * - `PROJECTION` ("PROJECTION"): a projection's layer.
     * - `MESH` ("MESH"): its model's own maps.
     */
    static Blend = Object.freeze({ DECAL: "DECAL", COLORIZE: "COLORIZE", MATERIAL: "MATERIAL", PROJECTION: "PROJECTION", MESH: "MESH" });

    /**
     * The palette an item takes when none is chosen and no default palette is its own. Used by `paletteFallback`.
     * - `FIRST` ("first"): its first palette.
     * - `FIRST_AREA1` ("firstArea1"): its first palette that sets area 1 alone.
     */
    static PaletteFallback = Object.freeze({ FIRST: "first", FIRST_AREA1: "firstArea1" });

    /**
     * What a part's chosen palettes do when its option changes. Used by `optionPalette`.
     * - `KEEP` ("keep"): they stay.
     * - `LISTED` ("listed"): each stays while the new option lists it.
     * - `RESET` ("reset"): they give way.
     */
    static OptionPalette = Object.freeze({ KEEP: "keep", LISTED: "listed", RESET: "reset" });

    /**
     * Where a part's palette is looked for, in order. Used by `paletteOrder`.
     * - `PROVIDED` ("provided"): the palette the part names.
     * - `VARIANT` ("variant"): the one its `.type`'s colour variant names.
     * - `FIRST` ("first"): the item's first palette.
     */
    static PaletteOrder = Object.freeze({ PROVIDED: "provided", VARIANT: "variant", FIRST: "first" });

    /**
     * Where a colourised type's palette files live. Used by `paperDollPalettes`.
     * - `OWN` ("OWN"): each option's own.
     * - `CATALOG` ("CATALOG"): the catalogue's palettes for the type.
     */
    static PaperDollPalettes = Object.freeze({ OWN: "OWN", CATALOG: "CATALOG" });

    /**
     * What a part that fails to prepare does. Used by `partFailure`.
     * - `SKIP` ("skip"): it is left out.
     * - `ERROR` ("error"): the build fails.
     */
    static PartFailure = Object.freeze({ SKIP: "skip", ERROR: "error" });

    /**
     * Which metadata a part's occludes come from ("" is the variation's first). Used by `occlusionSource`.
     * - `BASE` ("base"): the base folder's metadata.
     */
    static OcclusionSource = Object.freeze({ BASE: "base" });

    /**
     * The composed targets a type's bake layers draw into, combined into one mask. Used by `targets`.
     * - `SKIN` (1): the skin diffuse (head, body).
     * - `SURFACE` (2): the normal and specular (head, body).
     * - `EYES` (4): the iris maps.
     * - `HEAD` (8): the head-region outputs (head, brow, lashes, hair, beard, accessories).
     * - `BODY` (16): the body diffuse, cut mask, drape and tuck.
     */
    static Target = Object.freeze({ SKIN: 1, SURFACE: 2, EYES: 4, HEAD: 8, BODY: 16 });

    /** The stable part identifier assigned by this catalogue. */
    @type.enum("CjsAvatarNextPartData.Part")
    @type.int32
    part = 0;

    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    @type.string
    folder = "";

    /** How a part of this type is built (a build class's registered name). */
    @type.string
    buildClass = "";

    /** The composed targets its bake layers draw into, a mask of `Target` flags; 0 for none. */
    @type.flags("CjsAvatarNextPartData.Target")
    targets = 0;

    /** The colour areas an option paints where its metadata states none: areas 1 to this count, 0 for none. */
    @type.int32
    numColorAreas = 3;

    /** How its options are listed. */
    @type.enum("CjsAvatarNextPartData.Options")
    @type.string
    options = "";

    /** How an option's maps are found, or "" for none. */
    @type.enum("CjsAvatarNextPartData.Maps")
    @type.string
    maps = "";

    /** Where an option's palettes are, or "" for none. */
    @type.enum("CjsAvatarNextPartData.Palettes")
    @type.string
    palettes = "";
}


blueEnums.Create("CjsAvatarNextPartData.Target", CjsAvatarNextPartData.Target, {
    members: [
        {
            name: "SKIN",
            value: CjsAvatarNextPartData.Target.SKIN,
            description: "The skin diffuse (head, body)."
        },
        {
            name: "SURFACE",
            value: CjsAvatarNextPartData.Target.SURFACE,
            description: "The normal and specular (head, body)."
        },
        {
            name: "EYES",
            value: CjsAvatarNextPartData.Target.EYES,
            description: "The iris maps."
        },
        {
            name: "HEAD",
            value: CjsAvatarNextPartData.Target.HEAD,
            description: "The head-region outputs (head, brow, lashes, hair, beard, accessories)."
        },
        {
            name: "BODY",
            value: CjsAvatarNextPartData.Target.BODY,
            description: "The body diffuse, cut mask, drape and tuck."
        }
    ]
});
