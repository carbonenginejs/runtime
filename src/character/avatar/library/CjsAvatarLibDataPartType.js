import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";
import { CjsDataString } from "../../../global/data/CjsDataString.js";
import { CjsDataFloat } from "../../../global/data/CjsDataFloat.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { PartBlend } from "../compose/composeVocabulary.js";
import { CjsAvatarLibDataAreaBatch } from "./CjsAvatarLibDataAreaBatch.js";
import { CjsAvatarLibDataBakeValue } from "./CjsAvatarLibDataBakeValue.js";
import { CjsAvatarLibDataAreaConsumer } from "./CjsAvatarLibDataAreaConsumer.js";

/**
 * One part type of a sex (`archetype`, `hair`, `feet`): a row, so a part type is data. A part names its part type
 * in `category`; the part type names the build kind whose Setup builds it. A sex holds these in a list keyed by
 * `name` (`CjsAvatarLibDataSex.partTypes`). Its compose rules (the targets, regions and operations its layers draw
 * with, its blend and colour rules, and a projected part type's bake values) are what compose reads of it
 * (`CjsAvatarSources`, `CjsAvatarCompositor`).
 *
 * Ours: Carbon has no part type. A hull names its category (`m_category`, EveSOFData.h:1568), and the category's
 * generic row holds only its name and reflection mode (`EveSOFDataGenericHullCategory`, EveSOFData.h:2317-2332); a
 * part type also holds its build kind and compose rules.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataPartType",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "partCategory", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "buildKind", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bake", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "areaBatches", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "consumer", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "areaConsumers", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "maps", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "targets", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "regions", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "channelOperations", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "blend", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "archetype", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "carrier", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "weighted", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "uncovered", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "coverageClear", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "defaultColors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "paletteSpecular", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "projectionMode", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bakeEffect", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bakeSize", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bakeClearColor", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bakeTextures", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "bakeVectors", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "bakeFloats", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "bakeDecalTextures", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "bakeDecalValues", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "bakeDecalFloats", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataPartType extends IRoot
{

    /** The part type's name, as a part's `category` names it. */
    @type.string
    name = "";

    /**
     * The folder below the sex root its parts' items live in, in lower case (`topmiddle`, `makeup/eyebrows`): what a
     * part's `occludes` entries name.
     */
    @type.string
    partCategory = "";

    /** The build kind whose Setup builds a part of this type (`skinnedMesh`, `hair`). */
    @type.string
    buildKind = "";

    /**
     * The bake its parts' maps and colours are composited into (`skin`), which names the bake's slot in the plan;
     * empty for a part type whose colours feed shader inputs.
     */
    @type.string
    bake = "";

    /** The batch its parts' areas are drawn in where it is not the one their `.black` authors, in order. */
    @type.list("CjsAvatarLibDataAreaBatch")
    areaBatches = new BlueList();

    /** The consumer group its parts' built areas join, whose composed maps the output bindings bind; "" for none. */
    @type.string
    consumer = "";

    /**
     * How its built areas join consumer groups by atlas region and batch type, each area the first row it matches; an
     * area no row matches is not drawn. Empty: every area joins `consumer` (the meshed garments).
     */
    @type.list("CjsAvatarLibDataAreaConsumer")
    areaConsumers = new BlueList();

    /** How the part type's look is composed (`Blend`). */
    static Blend = PartBlend;

    /**
     * How its parts' maps are read (`composed`, `variation`, `name`, `garment`, `accessory`): a garment's as the generic's
     * garment maps and roles in its first region, an accessory's by the region and suffix its map names, any other's from
     * its `comp_` and `colorize_` file names; empty for none.
     */
    @type.string
    maps = "";

    /** The composed targets this part type's layers bake into (`SKIN`, `SURFACE`, `EYES`, `HEAD`, `BODY`). */
    @type.string.array()
    targets = [];

    /**
     * The regions its layers draw into, each the output region (`name`) and the region of the maps drawn there
     * (`value`): the eyes draw their `head` maps into `eyes`. Empty: each map draws into its own region (the decals).
     */
    @type.list("CjsDataString")
    regions = new BlueList();

    /**
     * The operations its maps of a channel draw with, in place of their texture role's own: one layer per entry of
     * the channel (`name`), in order, each drawn with the operation (`value`). Empty: each map's role's operation.
     */
    @type.list("CjsDataString")
    channelOperations = new BlueList();

    /** How its look is composed (`Blend`); empty for a part type that composes nothing of its own (the archetype). */
    @type.enum("Blend")
    @type.string
    blend = "";

    /** Whether this part type is the archetype, whose part supplies the foundation. */
    @type.boolean
    archetype = false;

    /**
     * Whether a worn part of this type dresses the brow carrier (the eyebrows): the brow carrier is drawn while one is
     * worn, and takes the part's maps of the generic's `browMaps` channels.
     */
    @type.boolean
    carrier = false;

    /** Whether it draws at a weight its part value sets (blush, eye shadow, eyeliner). */
    @type.boolean
    weighted = false;

    /** Whether its maps all draw as they are, none through its diffuse coverage, whatever their role says. */
    @type.boolean
    uncovered = false;

    /** Whether its layers first clear each channel the generic's `coverageClears` names under its diffuse coverage. */
    @type.boolean
    coverageClear = false;

    /** The colours of areas 1 to 3 for a part that takes no colour set; empty for none. */
    @type.array("vec4")
    defaultColors = [];

    /** Whether a colour set also carries specular colours this part type's surface target reads. */
    @type.boolean
    paletteSpecular = false;

    /** The projection mode a projected part's projection must have to draw (head tattoos); 0 when it projects none. */
    @type.int32
    projectionMode = 0;

    /** The effect a projected part's projection is baked with (`res:` path); empty when it projects none. */
    @type.path
    bakeEffect = "";

    /** The size, in pixels, of the target a projected part's projection is baked into. */
    @type.vec2
    bakeSize = vec2.create();

    /** The colour the bake target is cleared to before a bake. */
    @type.color
    bakeClearColor = vec4.create();

    /** The bake effect's textures that are not the projection's own: the texture path (`value`) by parameter. */
    @type.list("CjsDataString")
    bakeTextures = new BlueList();

    /** The bake effect's vector parameters that are not the projection's own, by name. */
    @type.list("CjsDataVector4")
    bakeVectors = new BlueList();

    /** The bake effect's float parameters that are not the projection's own, by name. */
    @type.list("CjsDataFloat")
    bakeFloats = new BlueList();

    /** The bake effect's textures that are the projection's own: the projection's path field (`value`) by parameter. */
    @type.list("CjsDataString")
    bakeDecalTextures = new BlueList();

    /** How the projection's fields pack into the bake effect's Vector4 parameters. */
    @type.list("CjsAvatarLibDataBakeValue")
    bakeDecalValues = new BlueList();

    /** The bake effect's float parameters that are a projection field: the field (`value`) by parameter (`name`). */
    @type.list("CjsDataString")
    bakeDecalFloats = new BlueList();

}
