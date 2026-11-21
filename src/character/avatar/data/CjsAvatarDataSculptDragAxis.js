import { meta, type } from "#schema";
import { vec2 } from "#math/vec2";

/**
 * One axis a sculpt drag moves a location's morphs along, as data: its name, the two drag directions whose morphs it
 * drives (`CjsAvatarDataGeneric.sculptMorphDirections`) and how the drag moves it. The axis's value is its direction's
 * morph weight less its negative direction's; a drag adds the pixels dragged, each axis of them times `drag` (or
 * `oneModeDrag`), times the generic's `sculptDragScale`. Above 0 the value is the direction's morph weight and the
 * negative direction's is 0; below 0 the negative direction's morph takes its size and the direction's is 0, as a sculpt
 * control splits its value (`CjsAvatarDataSculptControl`). The generic holds them in order
 * (`CjsAvatarDataGeneric.sculptDragAxes`; `CjsAvatarController.GetSculptDragWeightData`).
 *
 * Ours (extensions register): Graphene's `DragWeights` (graphene 017e43f `sculptPicking.js:135-159`): its vertical and
 * horizontal pairs, and its one-mode rule (a location with only up and down morphs puts both drag axes on them, left
 * acting as up and right as down, character creator reference § Sculpting), moved into data. The client's creator is
 * Python.
 */
@meta.define({
    name: "CjsAvatarDataSculptDragAxis",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "direction", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "negativeDirection", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "drag", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "oneModeDrag", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataSculptDragAxis
{

    /** The axis's name (`vertical`, `horizontal`). */
    @type.string
    name = "";

    /** The drag direction whose morph the axis's value drives above 0 (`up`). */
    @type.string
    direction = "";

    /** The drag direction whose morph the axis's value drives below 0 (`down`). */
    @type.string
    negativeDirection = "";

    /**
     * What one pixel dragged right (x) and one dragged down (y) add to the axis's value, in `sculptDragScale`s: [0, -1]
     * moves the value up as the pointer moves up.
     */
    @type.vec2
    drag = vec2.create();

    /**
     * `drag` where the location has morphs on this axis alone (no morph of another axis's directions): [-1, -1] puts both
     * pointer axes on it, left and up raising it.
     */
    @type.vec2
    oneModeDrag = vec2.create();

}
