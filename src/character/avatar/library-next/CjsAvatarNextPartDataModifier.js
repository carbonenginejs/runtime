import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import "../../../global/data/CjsDataDouble.js";

/** One decoded metadata path with its authored weight; utility targets and default weights are derived when read. */
@meta.define({
    name: "CjsAvatarNextPartDataModifier",
    members: [
        [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: ICjsGraphRoot
})
export class CjsAvatarNextPartDataModifier extends ICjsGraphRoot
{
    /** The metadata path in the decoded lower-case spelling. */
    @type.string
    path = "";

    /** The weight, including zero, in `value`: a CjsDataDouble pointer that sources always fill (the modifier's weight defaults to 1); null only for a value never set. */
    @type.object.ref("CjsDataDouble")
    weight = null;
}
