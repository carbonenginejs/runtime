import { meta, type } from "#schema";

// Discovery: organization docs, research/character-data-map/discovery/animation_movementstates.yaml
// Resource pattern: res:/animation/*

/**
 * One input-to-state mapping. Its default input [ 0, 0, 0 ] is a storage default, not an inferred authored one.
 */
@meta.define({
  name: "CjsCharacterKeymap",
  members: [
    [ meta.ATTR, "input", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "state", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterKeymap
{

    /** Three authored integer input components (each -1, 0 or 1). */
    @type.int32Array(3)
    input = new Int32Array(3); // alloc: field default, one per record

    /** Authored state name, resolved separately. */
    @type.string
    state = "";

}
