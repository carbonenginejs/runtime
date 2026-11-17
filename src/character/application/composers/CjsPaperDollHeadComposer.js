import { blue } from "#blue";
import { CjsPaperDollInstance } from "../CjsPaperDollInstance.js";
import { PaperDollTarget } from "../paperDollOrder.js";
import { CjsPaperDollCompositor } from "../compositor/CjsPaperDollCompositor.js";
import { CjsPaperDollComposition } from "./CjsPaperDollComposition.js";

/**
 * A paper doll's head target, in the composition: two outputs drawn from the parts' sources in the definition's bake
 * order. The head diffuse is the skin target's head output with every head part's layers over it. The brow target is
 * the brow carrier (the eyebrows' unblended colour and coverage, drawn into the brow's cutout) with the layers of the
 * parts after the eyebrows over it, so what covers the brows on the face covers them on the brow mesh too.
 *
 * Both are the size the foundation's head diffuse gives (`CjsPaperDollComposition.sizeOf`), with mips. The first draw
 * is the definition's own state (`CjsPaperDollInstance.ready`), so the outputs are valid before the first apply. The
 * brow target draws the capture's `brow` list, which the paper doll hands over.
 *
 * Ours (no Carbon counterpart): Carbon ships no paper doll; the client's is Python. Moved from Graphene's
 * `headComposition.js` (character-structure-and-plugins.md R5); the name is a working name.
 */
export class CjsPaperDollHeadComposer
{

    static className = "CjsPaperDollHeadComposer";

    /** The composition the head's outputs join. @type {CjsPaperDollComposition} */
    composition = null;

    /** The build served: its waits. */
    _build = null;

    /** The head diffuse's base: a copy of the skin target's head output. @type {object} */
    _copy = null;

    /** The brow target's row. @type {object} */
    _brow = null;

    /**
     * @param {CjsPaperDollComposition} composition The character's composition.
     * @param {{ Ready: function(Promise<*>): Promise<*> }} build The build served.
     */
    constructor(composition, build)
    {
        this.composition = composition;
        this._build = build;
    }

    /**
     * Adds the head diffuse and the brow target and draws both once from the definition's state.
     * @param {import("../CjsPaperDollDefinition.js").CjsPaperDollDefinition} definition The paper doll definition.
     * @param {string} baseMap The foundation's head diffuse map, which sizes the outputs.
     * @param {Array<function(object): void>} consumers What the head diffuse is handed to after each draw.
     * @param {{ base: function(object): object, region: function(object): Float32Array,
     *   consumers: Array<function(object): void> }} brow The brow target: its carrier effect and cutout for a head
     *   capture, and what it is handed to after each draw.
     * @returns {Promise<void>}
     */
    async Prepare(definition, baseMap, consumers, brow)
    {
        const c = this.composition.compositor, base = await this._build.Ready(c.Texture(baseMap));
        const [ width, height ] = CjsPaperDollComposition.sizeOf(base);
        this._copy = await this._build.Ready(c.Copy(base));
        this.composition.AddOutput({
            target: PaperDollTarget.HEAD, region: "head", channel: "DiffuseMap", width, height, mips: true,
            base: () =>
            {
                this._copy.GetResourceByName("Texture").SetResource(this.composition.GetOutput(PaperDollTarget.SKIN, "head", "DiffuseMap"));
                return this._copy;
            },
            consumers
        });
        this._brow = this.composition.AddOutput({
            target: PaperDollTarget.HEAD, region: "head", channel: "DiffuseMap", width, height, mips: true,
            base: brow.base, baseRegion: brow.region, list: "brow", consumers: brow.consumers
        });
        this.composition.Render(PaperDollTarget.HEAD, CjsPaperDollInstance.ready(definition, PaperDollTarget.HEAD));
    }

    /**
     * The brow target's texture resource: the target drawn last.
     * @returns {object}
     */
    GetBrowTexture()
    {
        return this._brow.buffers[this._brow.active].resource;
    }

    /**
     * Draws the head's outputs from the head target's capture and binds them.
     * @param {object} capture The head target's capture: each part's value by name, and the bake order.
     * @returns {void}
     */
    Apply(capture)
    {
        this.composition.Apply(PaperDollTarget.HEAD, capture);
    }

    /**
     * Adds a selector's diffuse layers to the head output, preserving its ordered source list when supplied.
     * Other regions and channels do not invoke the selector; entries without an effect do not draw.
     * @param {string} name The definition part whose layers are registered.
     * @param {function(object): ?object} select Selects one layer or an object with an ordered sources list from a captured value.
     * @returns {void}
     * @adapted Moves the host's existing head-diffuse layer selection into the head composer, retaining composition registration and exceptions.
     */
    AddMakeupLayers(name, select)
    {
        this.composition.AddPartLayers(name, (value, region, channel) =>
        {
            if (region !== "head" || channel !== "DiffuseMap") return [];
            const layer = select(value);
            return layer ? (layer.sources ?? [ layer ]).filter(source => source.effect).map(source => ({ effect: source.effect, region: source.region })) : [];
        });
    }

    /**
     * Composes the library's eyelash detail and zones into their configured target. The caller owns the registered
     * compositor, including cleanup when preparation fails; source textures remain owned by resMan.
     * @param {object} context The main render context.
     * @param {{ signal: AbortSignal, Ready: function(Promise<*>): Promise<*>, compositors: object[] }} build The build's
     *   cancellation, waits and live compositor owners.
     * @param {string} sex The authored asset family passed to the library.
     * @returns {Promise<{texture: object, specular: string, inputs: object, detailCutout: Float32Array,
     *   zoneCutout: Float32Array, shader: string, dispose: function(): boolean}>} The composed material and its facts.
     * @adapted Approved application composition moved from Graphene; Carbon has no native paper-doll counterpart.
     */
    static async composeLashes(context, build, sex)
    {
        const inputs = await build.Ready(blue.characterLibrary.FetchEyelashes(sex));
        const compositor = new CjsPaperDollCompositor(context, build.signal);
        build.compositors.push(compositor);
        const detail = await compositor.Texture(inputs.detail), zone = await compositor.Texture(inputs.zones);
        const detailCutout = CjsPaperDollCompositor.crop(detail), zoneCutout = CjsPaperDollCompositor.crop(zone);
        const effect = await compositor.ColorizedCopy(detail, detailCutout, zone, zoneCutout, inputs.colors);
        const lashes = compositor.TargetTexture(inputs.width, inputs.height);
        lashes.Draw(effect, detailCutout, true);
        return {
            texture: lashes.resource, specular: inputs.specular, inputs, detailCutout, zoneCutout,
            shader: effect.effectFilePath, dispose: () => compositor.Destruct()
        };
    }

}
