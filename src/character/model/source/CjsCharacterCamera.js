import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Additional discovery: scenes_camera.yaml
// Resource pattern: res:/graphics/character/global/paperdolllibrary/cameras/*

/**
 * The keyed camera variant, preserving the authored keys and numeric precision.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterCamera",
  members: [
    [ meta.ATTR, "aspect_ratio", meta.READWRITE | meta.PERSIST, "aspectRatio" ],
    [ meta.ATTR, "back_clip", meta.READWRITE | meta.PERSIST, "backClip" ],
    [ meta.ATTR, "field_of_view", meta.READWRITE | meta.PERSIST, "fieldOfView" ],
    [ meta.ATTR, "front_clip", meta.READWRITE | meta.PERSIST, "frontClip" ],
    [ meta.ATTR, "hook_names", meta.READWRITE | meta.PERSIST, "hookNames" ],
    [ meta.ATTR, "point_of_interest", meta.READWRITE | meta.PERSIST, "pointOfInterest" ],
    [ meta.ATTR, "position", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "transform_hook_scale", meta.READWRITE | meta.PERSIST, "transformHookScale" ],
    [ meta.ATTR, "viewport_size", meta.READWRITE | meta.PERSIST, "viewportSize" ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterCamera extends CjsCharacterRecord
{

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    aspectRatio = 0;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    backClip = 0;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    fieldOfView = 0;

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    frontClip = 0;

    /** Authored named camera hooks. */
    @type.object.ref("CjsCharacterHookNames")
    hookNames = null;

    /** The point the camera looks at, at the authored double precision. */
    @type.vec3d
    pointOfInterest = new Float64Array(3); // alloc: field default, one per record

    /** The camera's position, at the authored double precision. */
    @type.vec3d
    position = new Float64Array(3); // alloc: field default, one per record

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    transformHookScale = 0;

    /** The authored viewport size, its components integers, at double precision. */
    @type.vec2d
    viewportSize = new Float64Array(2); // alloc: field default, one per record

}
