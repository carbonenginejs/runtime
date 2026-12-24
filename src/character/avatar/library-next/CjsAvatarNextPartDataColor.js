import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import "../../../global/data/CjsDataColor.js";
import "../../../global/data/CjsDataVector4.js";
import "../../../global/data/CjsDataDouble.js";

/**
 * One `.color` file's values: a shared palette (`library.palettes`), or the colours an item declares itself. Its `name`
 * is a `character_colornames` name for a shared palette, else the file's name without `.color`.
 */
@meta.define({
    name: "CjsAvatarNextPartDataColor",
    chainTo: ICjsGraphRoot,
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "color1", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "color2", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "color3", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "pattern", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternColor1", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternColor2", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternColor3", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternAreaColor2", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternAreaColor3", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternTransform", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternRotation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "specularColor1", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "specularColor2", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "specularColor3", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataColor extends ICjsGraphRoot
{
    /** The item name within its list. */
    @type.string
    name = "";

    /** The colour of colour area 1, the body of the garment (`colors` entry 1). */
    @type.color
    color1 = vec4.fromValues( 0, 0, 0, 1 );

    /** The colour of colour area 2, the highlights (`colors` entry 2). */
    @type.color
    color2 = vec4.fromValues( 0, 0, 0, 1 );

    /** The colour of colour area 3, the edging (`colors` entry 3). */
    @type.color
    color3 = vec4.fromValues( 0, 0, 0, 1 );

    /** The pattern it is drawn through, a name in `library.patterns`; empty for none. */
    @type.string
    pattern = "";

    /** The colour the pattern texture's channel 1 takes (`patternColors` entry 1), in `value`; null preserves an unauthored value. */
    @type.object.ref("CjsDataColor")
    patternColor1 = null;

    /** The colour the pattern texture's channel 2 takes (`patternColors` entry 2), in `value`; null preserves an unauthored value. */
    @type.object.ref("CjsDataColor")
    patternColor2 = null;

    /** The colour the pattern texture's channel 3 takes (`patternColors` entry 3), in `value`; null preserves an unauthored value. */
    @type.object.ref("CjsDataColor")
    patternColor3 = null;

    /** Colour area 2's colour while patterned (`patternColors` entry 4), in `value`; null when unset. */
    @type.object.ref("CjsDataColor")
    patternAreaColor2 = null;

    /** Colour area 3's colour while patterned (`patternColors` entry 5), in `value`; null when unset. */
    @type.object.ref("CjsDataColor")
    patternAreaColor3 = null;

    /** The pattern's placement in the item's UVs, [ offsetU, offsetV, scaleU, scaleV ] (`patternColors` entry 6), in `value`; null preserves an unauthored value. */
    @type.object.ref("CjsDataVector4")
    patternTransform = null;

    /** The pattern's rotation in degrees (`patternColors` entry 7), in `value`; null preserves an unauthored value. */
    @type.object.ref("CjsDataDouble")
    patternRotation = null;

    /** Specular colour 1, the gloss in alpha (`specularColors` entry 1). */
    @type.color
    specularColor1 = vec4.fromValues( 0.5, 0.5, 0.5, 1 );

    /** Specular colour 2, the gloss in alpha (`specularColors` entry 2). */
    @type.color
    specularColor2 = vec4.fromValues( 0.5, 0.5, 0.5, 1 );

    /** Specular colour 3, the gloss in alpha (`specularColors` entry 3). */
    @type.color
    specularColor3 = vec4.fromValues( 0.5, 0.5, 0.5, 1 );
}
