import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import "../../../global/data/CjsDataInt32.js";
import "./CjsAvatarNextPartDataPattern.js";

/** A listed pattern and its data, null until the manager builds it. */
@meta.define({
    name: "CjsAvatarNextPartDataPatternListEntry",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "typeID", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "item", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: ICjsGraphRoot
})
export class CjsAvatarNextPartDataPatternListEntry extends ICjsGraphRoot
{
    /** The listed name. */
    @type.string
    name = "";

    /** The source file path, empty for a session-only item. */
    @type.string
    path = "";

    /** The SDE type identifier; null until a source provides it. */
    @type.object.ref("CjsDataInt32")
    typeID = null;

    /** The built data, or null when only listed. */
    @type.object.ref("CjsAvatarNextPartDataPattern")
    item = null;
}
