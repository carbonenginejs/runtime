import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/basefemalebindpose.yaml
// Discovery: organization docs, research/character-data-map/discovery/basemalebindpose.yaml
// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * A source of bone-keyed bind-pose records; female and male source identities remain separate.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterBindPose",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterBindPose extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /** The bind pose's bone records, each named by its bone. */
    @type.list("CjsCharacterPoseTransform")
    value = [];

}
