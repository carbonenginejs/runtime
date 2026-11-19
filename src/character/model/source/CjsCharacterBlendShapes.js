import { meta, type } from "#schema";
import "./CjsCharacterDataParameterDouble.js";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/blendshapes.yaml
// Resource pattern: res:/graphics/character/unique/characterselect/*

/**
 * Named blend-shape weights from one source file.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterBlendShapes",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterBlendShapes extends CjsCharacterRecord
{

    /** Library identity for this unnamed root; not a key added to the original file. */
    @type.string
    name = "";

    /** The blend shapes' weights, each named by its shape, the key in the file. */
    @type.list("CjsCharacterDataParameterDouble")
    value = [];

}
