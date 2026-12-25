import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { CjsDataString } from "../../../global/data/CjsDataString.js";

// Resource pattern: res:/graphics/character/*

/**
 * One authored material-info record, without Carbon parameter objects.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterMaterial",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "Attributes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "Textures", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterMaterial extends ICjsGraphRoot
{

    /** The material name, its key in the file. */
    @type.string
    name = "";

    /** Authored material attribute record. */
    @type.object.ref("CjsCharacterAttributes")
    Attributes = null;

    /** Its textures by name. Every shipped file writes none (`Textures: {}`), so the value's type is not evidenced; it is read as a string (a number or list warns and reads "", a mapping reads as its text). */
    @type.list("CjsDataString")
    Textures = new BlueList();

}
