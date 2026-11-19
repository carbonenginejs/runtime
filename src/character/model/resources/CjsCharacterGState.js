import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

/** Character library value record; no resource decoding or character construction. */
@meta.define({
    name: "CjsCharacterGState",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "resFilePath", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: CjsCharacterRecord
})
export class CjsCharacterGState extends CjsCharacterRecord
{

    /** Lookup name. */
    @type.string
    name = "";

    /** Opaque animation state path. */
    @type.path(".gsf")
    resFilePath = "";

}
