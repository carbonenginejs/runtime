import { meta, type } from "#schema";
import "../../model/source/CjsCharacterDataNamedValue.js";
import "../../model/source/CjsCharacterDataParameterFloat.js";
import "./CjsAvatarDataOperationTexture.js";

/**
 * @typedef {import("../../model/source/CjsCharacterDataNamedValue.js").CjsCharacterDataNamedValue} CjsCharacterDataNamedValue
 * @typedef {import("../../model/source/CjsCharacterDataParameterFloat.js").CjsCharacterDataParameterFloat} CjsCharacterDataParameterFloat
 * @typedef {import("./CjsAvatarDataOperationTexture.js").CjsAvatarDataOperationTexture} CjsAvatarDataOperationTexture
 */


/**
 * One compositing operation, as data: the effect a layer of this operation draws with, how the layer's textures bind
 * to the effect's texture parameters, which vector parameters take a bound texture's cutout or its bounds, which flag
 * prefixes take a bound texture's encoding, its fixed floats, the parameters a layer's colours, weight, gloss and a
 * pattern write, the standard rendering mode it draws under, and the layer texture role whose cutout is the region
 * (viewport) it draws into. The generic holds them by name (`CjsAvatarDataGeneric.operations`); a layer names its
 * operation.
 *
 * Ours (extensions register): today's `CjsPaperDollCompositor` methods (`Simple`, `Copy`, `Colorized`,
 * `ColorizedMasked`, `BlitIntoAlphaWithZones`, `Twist`, `MaskedNormal`, `_Patterned`) and its draw's rendering-mode
 * choice, moved from code into data. Carbon ships no paper doll compositor; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataOperation",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "renderingMode", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "regionRole", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "textures", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "cutouts", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bounds", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "encodings", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "floats", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "colours", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "gloss", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "alpha", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternColours", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternAreas", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternTransform", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "patternRotation", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataOperation
{

    /** The operation's name, as a layer names it (`Simple`, `Colorized`). */
    @type.string
    name = "";

    /** The compositing effect's res path. */
    @type.string
    effect = "";

    /** The standard rendering mode the layer draws under, by `RenderingMode` name (`RM_ALPHA_ADDITIVE`). */
    @type.string
    renderingMode = "";

    /** The layer texture role whose loaded texture's cutout is the region the layer draws into (`texture`, `mask`). */
    @type.string
    regionRole = "";

    /**
     * The effect's texture parameters (`name`) and what each binds (`value`): a layer texture role (`texture`, `zone`,
     * `coverage`, `mask`, `pattern`) or a texture path, as its `valueType` says. A parameter may be listed more than
     * once: the first entry whose role the layer has binds it.
     * @type {CjsAvatarDataOperationTexture[]}
     */
    @type.list("CjsAvatarDataOperationTexture")
    textures = [];

    /**
     * The vector parameters (`name`) that take the cutout (x, y, width, height) of the texture bound to a texture
     * parameter (`value`).
     * @type {CjsCharacterDataNamedValue[]}
     */
    @type.list("CjsCharacterDataNamedValue")
    cutouts = [];

    /**
     * The vector parameters (`name`) that take the bounds (x0, y0, x1, y1) of the cutout of the texture bound to a
     * texture parameter (`value`).
     * @type {CjsCharacterDataNamedValue[]}
     */
    @type.list("CjsCharacterDataNamedValue")
    bounds = [];

    /**
     * The encoding flag prefixes (`name`, as `texture` in `texture_L8`) set from the pixel format of the texture bound
     * to a texture parameter (`value`), by the generic's `textureEncodings`.
     * @type {CjsCharacterDataNamedValue[]}
     */
    @type.list("CjsCharacterDataNamedValue")
    encodings = [];

    /**
     * The float parameters set as they are.
     * @type {CjsCharacterDataParameterFloat[]}
     */
    @type.list("CjsCharacterDataParameterFloat")
    floats = [];

    /** The vector parameters a layer's colours for areas 1 to 3 write; an area without a colour leaves its unset. */
    @type.string.array()
    colours = [];

    /** The vector parameter that takes each area's colour's W (the gloss), 0 for an area without one; "" for none. */
    @type.string
    gloss = "";

    /** The float parameter a layer's weight writes; "" for none. */
    @type.string
    weight = "";

    /** The float parameter an output's base takes its median alpha in (`CjsAvatarDataOutput.alphaFrom`); "" for none. */
    @type.string
    alpha = "";

    /** The vector parameters a layer's pattern's three colours write. */
    @type.string.array()
    patternColours = [];

    /** The vector parameters a layer's pattern's colours for areas 2 and 3 write. */
    @type.string.array()
    patternAreas = [];

    /** The vector parameter a layer's pattern's placement (offset x, y; repeat x, y) writes; "" for none. */
    @type.string
    patternTransform = "";

    /** The float parameter a layer's pattern's rotation writes; "" for none. */
    @type.string
    patternRotation = "";

}
