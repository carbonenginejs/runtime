import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { CjsAvatarNextPartDataModifier } from "./CjsAvatarNextPartDataModifier.js";

/** The utility shapes an option requests and occludes (the fitting's input). */
@meta.define({
    name: "CjsAvatarNextPartDataShapes",
    members: [
        [ meta.ATTR, "requests", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "occlusions", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataShapes
{
    /** The shapes it requests. */
    @type.list("CjsAvatarNextPartDataModifier")
    requests = new BlueList();

    /** The shapes it occludes. */
    @type.list("CjsAvatarNextPartDataModifier")
    occlusions = new BlueList();
}
