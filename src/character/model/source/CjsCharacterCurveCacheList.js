import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/scenes_curve_cache_list.yaml
// Resource pattern: res:/animation_gstate/scenes/*

/**
 * An ordered source list of curve-set references.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterCurveCacheList",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterCurveCacheList extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /** Authored curve-set paths; no .red/.black rewrite is applied. */
    @type.list({ kind: "path", accepts: ["TriCurveSet"] })
    value = [];

}
