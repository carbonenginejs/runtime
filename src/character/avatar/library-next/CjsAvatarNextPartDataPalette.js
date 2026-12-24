import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import "./CjsAvatarNextPartDataColor.js";

/** One palette an option's folder offers apart from the option, where its `.type` names none: a shared palette by name, or its own colours. */
@meta.define({
    name: "CjsAvatarNextPartDataPalette",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "palette", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "color", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: ICjsGraphRoot
})
export class CjsAvatarNextPartDataPalette extends ICjsGraphRoot
{
    /** The file's name without `.color` (`rustred_a`). */
    @type.string
    name = "";

    /** The shared palette it is, by name in `library.palettes`; empty where it holds its own colours. */
    @type.string
    palette = "";

    /** Its own colours; null where it is a shared palette. */
    @type.object.ref("CjsAvatarNextPartDataColor")
    color = null;
}
