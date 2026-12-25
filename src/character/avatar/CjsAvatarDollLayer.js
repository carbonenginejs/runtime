import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * @typedef {import("./compose/CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("./data/CjsAvatarDataOperation.js").CjsAvatarDataOperation} CjsAvatarDataOperation
 * @typedef {import("./compose/CjsAvatarStepComposeInputs.js").CjsAvatarComposeInput} CjsAvatarComposeInput
 * @typedef {import("../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 * @typedef {import("../../trinity/core/view/TriViewport.js").TriViewport} TriViewport
 * @typedef {import("../../trinity/renderJob/step/TriRenderStep.js").TriRenderStep} TriRenderStep
 * @typedef {import("../../trinity/resources/texture/TriTextureRes.js").TriTextureRes} TriTextureRes
 * @typedef {import("./compose/CjsAvatarTattooBake.js").CjsAvatarTattooBake} CjsAvatarTattooBake
 */


/**
 * One layer of a doll's composition (`CjsAvatarDoll.layers`), as the compositor builds it and its job's first step
 * prepares it (`CjsAvatarStepComposeInputs`): the output it draws into, the layer, its operation's row, its effect,
 * the effect's inputs, the viewport its draw uses, the three steps that draw it (viewport, rendering mode, effect), and,
 * for a projected layer, the tattoo bake that draws its texture and the bake's target. The doll and the compositor end
 * the effect, the bake and its target together (`CjsAvatarCompositor.releaseOutput`).
 *
 * The effect, the bake and its target are typed, so `GetResources(doll)` reaches what the composition holds.
 *
 * Ours: one record per composed layer, so the doll keeps one list.
 */
@meta.define({
    name: "CjsAvatarDollLayer",
    members: [
        [ meta.ATTR, "effect", meta.READ ],
        [ meta.ATTR, "bake", meta.READ ],
        [ meta.ATTR, "bakeTarget", meta.READ ]
    ]
})
export class CjsAvatarDollLayer extends ICjsGraphRoot
{

    /** The name of the output it draws into (`CjsAvatarDataOutput.name`), or a texture's path for a full-colour copy. */
    output = "";

    /** @type {CjsAvatarLayer|null} The layer. */
    layer = null;

    /** @type {CjsAvatarDataOperation|null} Its operation's row. */
    operation = null;

    /** @type {Tr2Effect|null} Its compositing effect, built from the operation row; the composition's own. */
    @type.object.embed("Tr2Effect")
    effect = null;

    /** @type {CjsAvatarComposeInput[]} The textures its effect binds. */
    inputs = [];

    /** @type {TriViewport|null} The viewport its draw uses, set from its loaded textures. */
    viewport = null;

    /** @type {TriRenderStep[]} The steps that draw it: viewport, rendering mode, effect. */
    steps = [];

    /** @type {CjsAvatarTattooBake|null} The tattoo bake drawing a projected layer's texture, or null. */
    @type.object.embed("CjsAvatarTattooBake")
    bake = null;

    /** @type {TriTextureRes|null} The bake's own target, or null. */
    @type.object.embed("TriTextureRes")
    bakeTarget = null;

}
