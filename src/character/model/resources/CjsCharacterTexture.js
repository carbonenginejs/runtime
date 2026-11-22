import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

/**
 * Character library value record: one texture path. The record decodes nothing.
 */
@meta.define({
  name: "CjsCharacterTexture",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "resFilePath", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterTexture extends CjsCharacterRecord
{

    /** Lookup name. */
    @type.string
    name = "";

    /** Original texture path; no selection or decoding. */
    @type.path
    resFilePath = "";

}
