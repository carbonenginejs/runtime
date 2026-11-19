import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/modifiernames.yaml
// Resource pattern: res:/graphics/character/*

/**
 * A scalar modifier-name source. The original value is not split into a list.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterModifierNames",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterModifierNames extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /** Complete authored scalar string. */
    @type.string
    value = "";

}
