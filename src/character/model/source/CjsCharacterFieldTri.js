import { meta, type } from "#schema";
import "./CjsCharacterFieldTriCorner.js";

// Discovery: organization docs, research/character-data-map/discovery/trif.yaml
// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * One triangle of a field's `Tris` list: its three corners, each a vertex and that vertex's position in the field's
 * plane. The file writes it as three `(vertex, (x, y))` tuples.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterFieldTri",
  members: [
    [ meta.ATTR, "corners", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterFieldTri
{

    /** Its corners, in file order. */
    @type.list("CjsCharacterFieldTriCorner")
    corners = [];

}
