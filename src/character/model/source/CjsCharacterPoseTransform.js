import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

// Additional discovery: basefemalebindpose.yaml, basemalebindpose.yaml
// Resource pattern: res:/graphics/character/*

/**
 * The pose/bind-pose record: three vec3d values, not quaternion/SOF transform storage.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterPoseTransform",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "orientation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rotation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "translation", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterPoseTransform extends ICjsGraphRoot
{

    /** The bone name, its key in the file. */
    @type.string
    name = "";

    /** Authored 3-component numeric tuple. Kept at the authored double precision. */
    @type.vec3d
    orientation = new Float64Array(3); // alloc: field default, one per record

    /**
     * Authored three-component rotation; not a quaternion. Kept at the authored double
     * precision.
     */
    @type.vec3d
    rotation = new Float64Array(3); // alloc: field default, one per record

    /** Authored 3-component numeric tuple. Kept at the authored double precision. */
    @type.vec3d
    translation = new Float64Array(3); // alloc: field default, one per record

}
