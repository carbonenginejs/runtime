import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

/**
 * Authored character projection profile with external texture references.
 * Registered under the client Python class the YAML tag `paperDoll.ProjectedDecal` names in .proj content. Older
 * content names it by its former module path; the shipped generic's `sourceTagNames` maps that tag here.
 *
 * The collection is optional and may be empty even when the decoded source
 * values exist in `characterDefinitions`. The appearance resolver does not
 * read it; a consumer that needs a profile-to-part join must diagnose a
 * missing one rather than assume the catalog is populated.
 */
@meta.define({
  name: "paperDoll.ProjectedDecal",
  members: [
    [ meta.ATTR, "sourcePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "label", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mode", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "angleRotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "aspectRatio", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "azimuth", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "texturePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textureResource", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maskPath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maskResource", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "headEnabled", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bodyEnabled", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "flipx", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "flipy", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "height", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "incline", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "layer", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "layeres", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maskPathEnabled", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "offsetx", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "offsety", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "pitch", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "planarBeta", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "planarScale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "posx", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "posy", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "posz", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "radius", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "roll", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "scale", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "yaw", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsProjectedDecal extends CjsCharacterRecord
{

    @type.path
    sourcePath = "";

    @type.string
    label = "";

    @type.int32
    mode = 0;

    @type.float64
    angleRotation = 0;

    @type.float64
    aspectRatio = 1;

    @type.float64
    azimuth = 0;

    @type.path
    texturePath = "";

    /** The content census contains only null; the non-null resource type is unresolved. */
    @type.string
    textureResource = "";

    @type.path
    maskPath = "";

    /** The content census contains only null; the non-null resource type is unresolved. */
    @type.string
    maskResource = "";

    @type.boolean
    headEnabled = false;

    @type.boolean
    bodyEnabled = false;

    @type.boolean
    flipx = false;

    @type.boolean
    flipy = false;

    @type.float64
    height = 0;

    @type.float64
    incline = 0;

    @type.int32
    layer = 0;

    /**
     * Optional scene-recipe spelling, preserved separately from layer when authored. Layer indices start at 0, so
     * -1 means the scene recipe did not author it.
     */
    @type.int32
    layeres = -1;


    @type.boolean
    maskPathEnabled = false;

    @type.float64
    offsetx = 0;

    @type.float64
    offsety = 0;

    @type.float64
    pitch = 0;

    @type.float64
    planarBeta = 0;

    @type.float64
    planarScale = 0;

    @type.float64
    posx = 0;

    @type.float64
    posy = 0;

    @type.float64
    posz = 0;

    @type.float64
    radius = 0;

    @type.float64
    roll = 0;

    @type.float64
    scale = 0;

    @type.float64
    yaw = 0;

}
