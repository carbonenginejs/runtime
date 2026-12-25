import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One modifier of a part's metadata, as the character format reads it (`CjsCharacterYamlFormat.decodeModifier`):
 * its path and weight (1 when the file states none). Character library value record; no resource decoding or character
 * construction.
 */
@meta.define({
  name: "CjsCharacterModifier",
  members: [
    [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterModifier extends ICjsGraphRoot
{

    /** The modifier's path, as written. */
    @type.string
    path = "";

    /** The modifier's weight; 1 when the file states none. */
    @type.float64
    weight = 1;

}
