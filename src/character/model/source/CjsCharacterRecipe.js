import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";
import { CjsCharacterRecipeModifier } from "./CjsCharacterRecipeModifier.js";

// Resource pattern: res:/graphics/character/*

/**
 * A recipe: the sex its first line names, then its ordered modifier records. The file is one list; the reader
 * (`CjsAvatarFactory.recipeConfiguration`) splits its leading string from its mappings.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterRecipe",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "sex", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "modifiers", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterRecipe extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /**
     * The sex the file's first line names (`female`, `male`), or "" when it names none: 58 of the 63 recipes under
     * res:/graphics/character carry it, and all 317 scene recipes do.
     */
    @type.string
    sex = "";

    /** The file's modifier records, in file order. */
    @type.list("CjsCharacterRecipeModifier")
    modifiers = new BlueList();

}
