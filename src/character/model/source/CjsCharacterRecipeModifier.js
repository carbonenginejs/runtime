import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

// Additional discovery: scenes_prs.yaml
// Resource pattern: res:/graphics/character/*

/**
 * One modifier in a recipe: a part or shape, its weight, and the material values the game stored resolved for it
 * (`colorVariation` only names the palette they came from). The reader translates the file's keys and its `colors`
 * text (`CjsAvatarFactory.recipeConfiguration.sourceLists`); the field names follow the former catalog record's
 * (CjsCharacterRecipeEntry) and the palette's (`CjsCharacterColorVariation`).
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterRecipeModifier",
  members: [
    [ meta.ATTR, "category", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "tuck", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "variation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colorVariation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "specularColor1", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "specularColor2", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "specularColor3", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "pattern", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "patternColor1", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "patternColor2", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "patternColor3", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "patternAreaColor2", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "patternAreaColor3", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "patternTransform", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "patternRotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "decalData", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "decalWeight", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterRecipeModifier extends ICjsGraphRoot
{

    /** The modifier's category, as written. */
    @type.string
    category = "";

    /** The part or shape the modifier names, below the paper doll root, as written; 97 entries have none. */
    @type.string
    path = "";

    /** A morph strength for shapes, a layer amount for makeup. */
    @type.float64
    weight = 0;

    /** The tuck flag (true in every shipped recipe that writes it). */
    @type.boolean
    tuck = false;

    /** The part's variation folder (`v0`, `v1`...), or "". */
    @type.string
    variation = "";

    /** The palette the colours came from, by its file stem (the file's `colorvariation`), or "". */
    @type.string
    colorVariation = "";

    /**
     * The modifier's own colours, one per colour area (the file's `colors` text, three tuples); empty when it states
     * none or names a pattern.
     */
    @type.color.array()
    colors = [];

    /** Colour area 1's specular colour (the file's `specularcolors[0]`); neutral grey when it has none. */
    @type.color
    specularColor1 = vec4.fromValues(.5, .5, .5, 1);

    /** Colour area 2's specular colour (`specularcolors[1]`); neutral grey when it has none. */
    @type.color
    specularColor2 = vec4.fromValues(.5, .5, .5, 1);

    /** Colour area 3's specular colour (`specularcolors[2]`); neutral grey when it has none. */
    @type.color
    specularColor3 = vec4.fromValues(.5, .5, .5, 1);

    /** The pattern the modifier names, as written, or "". With one, the `colors` text holds the pattern fields below. */
    @type.string
    pattern = "";

    /** The pattern colour the pattern texture's R channel selects. */
    @type.color
    patternColor1 = vec4.create();

    /** The pattern colour the pattern texture's G channel selects. */
    @type.color
    patternColor2 = vec4.create();

    /** The pattern colour the pattern texture's B channel selects. */
    @type.color
    patternColor3 = vec4.create();

    /** Colour area 2's colour under the pattern. */
    @type.color
    patternAreaColor2 = vec4.create();

    /** Colour area 3's colour under the pattern. */
    @type.color
    patternAreaColor3 = vec4.create();

    /** The pattern's placement: offset x, y, then repeat x, y. */
    @type.vec4
    patternTransform = vec4.create();

    /** The pattern's rotation in degrees. */
    @type.float64
    patternRotation = 0;

    /** A full inline projected decal (the file's `decaldata`), or null. */
    @type.object.ref("paperDoll.ProjectedDecal")
    decalData = null;

    /** The decal's weight (the file's `decalweight`). */
    @type.float64
    decalWeight = 0;

}
