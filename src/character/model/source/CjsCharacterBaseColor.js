import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/base.yaml
// Resource pattern: res:/graphics/character/*

/**
 * One root four-component colour tuple in a named envelope.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterBaseColor",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterBaseColor extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /** Authored 4-component numeric tuple. Plain number storage avoids float32 rounding; source length is 4. */
    @type.list("float64")
    value = [0, 0, 0, 0];

}
