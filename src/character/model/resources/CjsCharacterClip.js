import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

/** Character library value record; no resource decoding or character construction. */
@meta.define({
    name: "CjsCharacterClip",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "resFilePath", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: CjsCharacterRecord
})
export class CjsCharacterClip extends CjsCharacterRecord
{

    /** Lookup name. */
    @type.string
    name = "";

    /** Opaque animation clip path. */
    @type.path(".gr2")
    resFilePath = "";

}
