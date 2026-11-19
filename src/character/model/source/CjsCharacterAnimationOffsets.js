import { meta, type } from "#schema";
import "./CjsCharacterAnimationOffset.js";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/animationoffsets.yaml
// Resource pattern: res:/graphics/character/unique/characterselect/*

/**
 * A source of named three-component animation offsets.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterAnimationOffsets",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterAnimationOffsets extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /** The bones' offsets, each named by its bone, the key in the file. */
    @type.list("CjsCharacterAnimationOffset")
    value = [];

}
