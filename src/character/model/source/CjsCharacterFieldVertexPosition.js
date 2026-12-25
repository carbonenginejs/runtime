import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * One vertex's position in a field (`CjsCharacterField.VertPositions`): its index, the key in the file, and its point.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterFieldVertexPosition",
  members: [
    [ meta.ATTR, "index", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "position", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterFieldVertexPosition extends ICjsGraphRoot
{

    /** The vertex index, its key in the file. */
    @type.int32
    index = 0;

    /** Its point, at the authored double precision. */
    @type.vec3d
    position = new Float64Array(3); // alloc: field default, one per record

}
