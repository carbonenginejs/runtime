import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

/** Character library value record; no resource decoding or character construction. */
@meta.define({
    name: "CjsCharacterNamedValue",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: CjsCharacterRecord
})
export class CjsCharacterNamedValue extends CjsCharacterRecord
{

    /** Lookup name. */
    @type.string
    name = "";

    /** The file's own resource path (its `name`); the path-only kinds hold nothing else. */
    @type.path
    value = "";

}
