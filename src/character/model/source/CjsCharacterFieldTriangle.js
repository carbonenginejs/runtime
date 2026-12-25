import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * One triangle of a field (`CjsCharacterField.Triangles`): its key in the file and its three vertex indices.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterFieldTriangle",
  members: [
    [ meta.ATTR, "index", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "vertices", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterFieldTriangle extends ICjsGraphRoot
{

    /** The triangle's key in the file. */
    @type.int32
    index = 0;

    /** Its three vertex indices (`CjsCharacterField.VertPositions`). */
    @type.int32Array(3)
    vertices = new Int32Array(3); // alloc: field default, one per record

}
