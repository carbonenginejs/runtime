import { meta, type } from "#schema";

/**
 * One animation layer of a sex's character, as data: the Granny State graph (`.gsf`) it is read from, which of the
 * graph's nodes give its clip choices, mask, weight and authored base, and the play values the graph does not author.
 * The catalogue reads the graph through resMan and hands out the decoded layer (`CjsAvatarDataMgr.LoadAnimationData`,
 * `GetAnimationData`); the avatar factory sets it up on the character's `Tr2GrannyAnimation` with Carbon's layer doors
 * (`AddAnimationLayer`, `AddAnimationLayerBone`, `PlayLayerAnimation`, `SetLayerControlParam`,
 * `Tr2GrannyAnimation.h:85-95`). The generic holds the rows (`CjsAvatarDataGeneric.animationLayers`).
 *
 * A node is named by its parent's name and its own, joined by `/` (`Female/FaceEmotions`), since names repeat across
 * a graph. Carbon samples named layers in name order (`std::map`, `Tr2GrannyAnimation.h:206`), so the `layer` names
 * are chosen to sort in the graph's own order.
 *
 * A row's clip choices may also name clip files no graph holds (`files`), each by its `res:` path, as Carbon names a
 * secondary resource (`AddSecondaryResPath`, `GetSecondaryAnimationName`, `Tr2GrannyAnimation.cpp:333-370`): the
 * movement clips the creator's graphs do not reference (the walk loops, idle to walk, walk to stop).
 *
 * A row that names a container of additive blends (`blends`) is one layer per blend, in the order the blends chain
 * through their `Into` input: each blend's `Delta` clip, `Amount` parameter, `Mask` and `Base` clip stand for the row's
 * `clips`, `clip`, `parameters`, `amount`, `mask` and `base`, and its `layer` is a printf format given the blend's index
 * in that order, so the names sort in it.
 *
 * Ours (extensions register): Graphene's authored-animation literals (`authoredAnimation.js:95-201`), moved into data.
 * Carbon has no catalogue for a character's animation; its gstate runtime is closed Granny SDK (`StdAfx.h:126-130`).
 */
@meta.define({
    name: "CjsAvatarDataAnimationLayer",
    members: [
        [ meta.ATTR, "sex", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "layer", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "title", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "layerClass", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "graph", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "blends", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "clips", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "exclude", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "files", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "clip", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "mask", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "parameters", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "amount", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "controlParamEnabled", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "controlParam", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "loopCount", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "clearWhenDone", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "base", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "baseControlParam", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataAnimationLayer
{

    /** The sex whose character has the layer (a `CjsCharacterDataSex` name). */
    @type.string
    sex = "";

    /**
     * Carbon's layer name; "" is the base layer (`Tr2GrannyAnimation.cpp:2254`). For a `blends` row, a printf format
     * (`CcpLog.formatMessage`) given each blend's index in `Into` order, from 0 (`3mouth%02u`).
     */
    @type.string
    layer = "";

    /**
     * The layer's title, as an animation panel shows it (`Idle`, `Expression`); for a `blends` row, the title its layers
     * share. Ours: Graphene's animation section labels (`TrinityCharacter.js:2038-2043`), moved into data.
     */
    @type.string
    title = "";

    /**
     * The layer's class, as an animation panel groups layers, shown as given: a full-body pose, whose clip is the whole
     * pose (Carbon's base layer, sampled straight into the pose, `Tr2GrannyAnimationLayer.cpp:663-680`), or a layer
     * blended over whatever pose plays (a named layer, additive under the updater's one `m_additiveMode`,
     * `Tr2GrannyAnimationLayer.cpp:682-735`); for a `blends` row, the class its layers share. Ours: the pre-cutover
     * ccpwgl character editor's split of base pose families from additive families (`_dev/character-common/
     * animation.mjs:316-340`), moved into data.
     */
    @type.string
    layerClass = "";

    /** The `.gsf` graph's `res:` path. Its clips' paths are read relative to its folder. */
    @type.string
    graph = "";

    /**
     * The container of additive blends that gives one layer per blend, as `Parent/Name`; "" for a row that is one
     * layer. A `blends` row's `clips`, `exclude`, `clip`, `mask`, `parameters`, `amount` and `base` are not read.
     */
    @type.string
    blends = "";

    /** The containers whose animation sources are the layer's clip choices, as `Parent/Name`. */
    @type.string.array()
    clips = [];

    /** Animation sources in those containers that are not choices (a container's own base), as `Parent/Name`. */
    @type.string.array()
    exclude = [];

    /**
     * Clip files that are choices besides the containers' sources, as `res:` paths: each file's first animation
     * (index 0), at speed 1, named by its file name less its extension. Not read for a `blends` row.
     */
    @type.string.array()
    files = [];

    /** The clip played by default, by its source's name; "" for the first container's `StartState`. */
    @type.string
    clip = "";

    /** The mask source whose weight-1 bones are the layer's (`AddAnimationLayerBone`), as `Parent/Name`; "" for none. */
    @type.string
    mask = "";

    /** The parameters node whose `amount` output is the layer's weight, as `Parent/Name`; "" for none. */
    @type.string
    parameters = "";

    /** The output of `parameters` whose `DefaultValue` is the layer's weight (Carbon `m_layerWeight`). */
    @type.string
    amount = "";

    /** Whether the layer samples at a control parameter (`SetLayerControlParam`) rather than over time. */
    @type.boolean
    controlParamEnabled = false;

    /** The control parameter, 0 to 1 over the clip (Carbon `m_controlParam`). */
    @type.float32
    controlParam = 0;

    /** The loop count the clip plays with; 0 loops for ever (`PlayLayerAnimation`'s `loopCount`). */
    @type.uint32
    loopCount = 0;

    /** Whether the clip's request is removed when it ends (`PlayLayerAnimation`'s `clearWhenDone`). */
    @type.boolean
    clearWhenDone = false;

    /**
     * The animation source the graph's additive blend takes as its base, as `Parent/Name`; "" for none. Read for the
     * explicit-base blend (character plan, layer 9d); Carbon's additive layers take their clip's first frame.
     */
    @type.string
    base = "";

    /** The control parameter the base is sampled at. */
    @type.float32
    baseControlParam = 0;

}
