import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/pose.yaml
// Resource pattern: res:/graphics/character/*

/**
 * A named source containing bone-keyed pose records.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterPose",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterPose extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /** The pose's bone records, each named by its bone; not a SOF transform. */
    @type.list("CjsCharacterPoseTransform")
    value = [];

}
