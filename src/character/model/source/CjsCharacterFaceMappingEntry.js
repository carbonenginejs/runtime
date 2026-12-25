import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

// Resource pattern: res:/graphics/character/global/facesetup/*.face

/**
 * One joint of a face mapping (`CjsCharacterFaceMapping.value`). The file writes one of two tuples under the joint's
 * key: `[joint, index, axis, value]`, or, for a pair of joints, `[joint, pairedJoint, index, four numbers]`. No source
 * names the tuple's slots; the member names are read off the values.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterFaceMappingEntry",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "joint", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "pairedJoint", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "index", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "axis", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "values", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterFaceMappingEntry extends ICjsGraphRoot
{

    /** The joint's key in the file. */
    @type.string
    name = "";

    /** The tuple's joint (slot 0). */
    @type.string
    joint = "";

    /** The paired joint (slot 1 of the seven-slot tuple), or "" for the four-slot tuple. */
    @type.string
    pairedJoint = "";

    /** The tuple's whole number (slot 1 of the four-slot tuple, slot 2 of the seven-slot one). */
    @type.int32
    index = 0;

    /** The axis (`x`, `y`, `z`; slot 2 of the four-slot tuple), or "" for the seven-slot tuple. */
    @type.string
    axis = "";

    /** The tuple's trailing numbers, in order: one for the four-slot tuple, four for the seven-slot one. */
    @type.float64.array()
    values = [];

}
