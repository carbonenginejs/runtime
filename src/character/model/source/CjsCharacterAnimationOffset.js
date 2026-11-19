import { meta, type } from "#schema";

// Discovery: organization docs, research/character-data-map/discovery/animationoffsets.yaml
// Resource pattern: res:/graphics/character/unique/characterselect/*/animationoffsets.yaml

/**
 * One bone's animation offset (`CjsCharacterAnimationOffsets.value`): the bone, its key in the file, and its
 * three-component offset.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterAnimationOffset",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterAnimationOffset
{

    /** The bone name, its key in the file. */
    @type.string
    name = "";

    /** The offset, at the authored double precision. */
    @type.vec3d
    value = new Float64Array(3); // alloc: field default, one per record

}
