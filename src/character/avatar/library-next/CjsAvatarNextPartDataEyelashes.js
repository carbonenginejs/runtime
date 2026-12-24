import { meta, type } from "#schema";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { Part } from "./part.js";
import { CjsAvatarNextDataBinding } from "./CjsAvatarNextDataBinding.js";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import "./CjsAvatarNextPartDataEyelashesItem.js";

/** The eyelashes Set: what is true of every eyelashes option, and its options.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 */
@meta.define({
    name: "CjsAvatarNextPartDataEyelashes",
    chainTo: CjsAvatarNextPartData,
    members: [
        [ meta.ATTR, "defaultColors", meta.READ ],
        [ meta.ATTR, "eyelashMaps", meta.READ ],
        [ meta.ATTR, "lashMaps", meta.READ ],
        [ meta.ATTR, "output", meta.READ ],
        [ meta.ATTR, "colors", meta.READ ],
        [ meta.ATTR, "width", meta.READ ],
        [ meta.ATTR, "height", meta.READ ],
        [ meta.ATTR, "outputBindings", meta.READ ]
    ]
})
export class CjsAvatarNextPartDataEyelashes extends CjsAvatarNextPartData
{
    /** The stable part identifier assigned by this catalogue. */
    part = Part.EYELASHES;
    /** The type's folder below a sex's paper doll root (`bottomouter`, `accessories/glasses`). */
    folder = "makeup/eyelashes";
    /** The registered item class built by Create. */
    itemClass = "CjsAvatarNextPartDataEyelashesItem";
    /** How its options are listed. */
    options = CjsAvatarNextPartData.Options.TYPE;
    /** How an option's maps are found, or "" for none. */
    maps = CjsAvatarNextPartData.Maps.COMPOSED;
    /** Where an option's palettes are, or "" for none. */
    palettes = CjsAvatarNextPartData.Palettes.OWN;
    /** How a part of this type is built (a build class's registered name). */
    buildClass = "CjsAvatarBuildBody";
    /** The colour areas an option paints where its metadata states none: areas 1 to this count, 0 for none. */
    numColorAreas = 1;

    /** The colours of areas 1 to 3 for an option that takes no palette. */
    @type.array("vec4")
    defaultColors = [ [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ] ];

    /** The maps its option composes from, by role. */
    @type.list("CjsDataString")
    eyelashMaps = [
        Object.assign(new CjsDataString(), { name: "detail", value: "colorize_head_l" }),
        Object.assign(new CjsDataString(), { name: "zones", value: "colorize_head_z" }),
        Object.assign(new CjsDataString(), { name: "specular", value: "comp_head_s" })
    ];

    /** The head's lash meshes' maps taken from those roles. */
    @type.list("CjsDataString")
    lashMaps = [ Object.assign(new CjsDataString(), { name: "SpecularMap", value: "specular" }) ];

    /** The output its maps compose into. */
    @type.string
    output = "lashesDiffuse";

    /** The colours of areas 1 to 3 it composes with. */
    @type.array("vec4")
    colors = [ [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ], [ 0, 0, 0, 1 ] ];

    /** The width, in pixels, of its composed material. */
    @type.uint32
    width = 2048;

    /** The height, in pixels, of its composed material. */
    @type.uint32
    height = 1024;

    /** The outputs its consumers' effect parameters are bound to. */
    @type.list("CjsAvatarNextDataBinding")
    outputBindings = [
        Object.assign(new CjsAvatarNextDataBinding(), {
            consumer: "headLashMeshes",
            parameter: "DiffuseMap",
            output: "lashesDiffuse"
        })
    ];
}
