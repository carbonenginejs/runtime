import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";
import { CjsAvatarLibDataOperationTexture } from "./CjsAvatarLibDataOperationTexture.js";

/**
 * One compositing operation: the effect a layer of this operation draws with, how the layer's textures bind to the
 * effect's texture parameters, which vector parameters take a bound texture's cutout or its bounds, which flag
 * prefixes take a bound texture's encoding, its fixed floats, the parameters a layer's colours, weight, gloss and a
 * pattern write, the rendering mode it draws under, and the layer texture role whose cutout is the region it draws
 * into. The generic holds them by name (`CjsAvatarLibDataGeneric.operations`); a layer names its operation, and
 * compose reads every field (`CjsAvatarCompositor`, `CjsAvatarStepComposeInputs`).
 *
 * Ours: Carbon composes no layers. The nearest Carbon row is the generic shader, a named effect with the textures and
 * parameters it draws with (`EveSOFDataGenericShader`, EveSOFData.h:2224-2246).
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataOperation",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "renderingMode", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "regionRole", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textures", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "cutouts", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "bounds", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "encodings", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "floats", meta.READ | meta.PERSIST ],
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
export class CjsAvatarLibDataOperation extends IRoot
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
     * The effect's texture parameters and what each binds; a parameter may be listed more than once, the first entry
     * whose role the layer has binding it.
     */
    @type.list("CjsAvatarLibDataOperationTexture")
    textures = new BlueList();

    /** The vector parameters (`name`) that take the cutout of the texture bound to a texture parameter (`value`). */
    @type.list("CjsDataString")
    cutouts = new BlueList();

    /** The vector parameters (`name`) taking the bounds of the cutout of the texture bound to a parameter (`value`). */
    @type.list("CjsDataString")
    bounds = new BlueList();

    /**
     * The encoding flag prefixes (`name`) set from the pixel format of the texture bound to a texture parameter
     * (`value`), by the generic's `textureEncodings`.
     */
    @type.list("CjsDataString")
    encodings = new BlueList();

    /** The float parameters set as they are. */
    @type.list("CjsDataFloat")
    floats = new BlueList();

    /** The vector parameters a layer's colours for areas 1 to 3 write. */
    @type.string.array()
    colours = [];

    /** The vector parameter that takes each area's colour's W (the gloss); "" for none. */
    @type.string
    gloss = "";

    /** The float parameter a layer's weight writes; "" for none. */
    @type.string
    weight = "";

    /** The float parameter an output's base takes its median alpha in (`CjsAvatarLibDataOutput.alphaFrom`); or "". */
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
