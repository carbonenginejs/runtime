import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsDataDouble } from "../../../global/data/CjsDataDouble.js";

// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * One vertex's data in a field (`CjsCharacterField.VertData`): its index, the key in the file, and its named values,
 * which the file writes as `[name, value]` pairs (`XXX_up 1.0`).
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterFieldVertexData",
  members: [
    [ meta.ATTR, "index", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parameters", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterFieldVertexData extends ICjsGraphRoot
{

    /** The vertex index, its key in the file. */
    @type.int32
    index = 0;

    /** Its named values, in file order. */
    @type.list("CjsDataDouble")
    parameters = new BlueList();

}
