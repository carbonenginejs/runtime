import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/info.yaml
// Resource pattern: res:/graphics/character/*

/**
 * A material-info source containing named records, not rendered material instances.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterMaterialSet",
  members: [
    [ meta.ATTR, "Materials", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterMaterialSet extends CjsCharacterRecord
{

    /** The file's materials, each named by its key. */
    @type.list("CjsCharacterMaterial")
    Materials = [];

}
