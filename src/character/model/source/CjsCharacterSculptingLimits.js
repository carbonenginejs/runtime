import { meta, type } from "#schema";
import "./CjsCharacterSculptingLimit.js";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/scultpinglimits.yaml
// Resource pattern: res:/graphics/character/global/facesetup/scultpinglimits/*

/**
 * Sculpting limits from the authored scultpinglimits filename.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterSculptingLimits",
  members: [
    [ meta.ATTR, "gender", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "head", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "limits", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterSculptingLimits extends CjsCharacterRecord
{

    /** Authored string, retained without normalization of spelling. */
    @type.string
    gender = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    head = "";

    /** The shapes' limits, each named by its shape, the key in the file (a repeated key keeps its last pair). */
    @type.list("CjsCharacterSculptingLimit")
    limits = [];

}
