import { meta } from "#schema";
import { vec4 } from "#math/vec4";
import { PixelFormat } from "#consts/render-context";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { TriRenderStep } from "../../../trinity/renderJob/step/TriRenderStep.js";
import { TriRenderJob } from "../../../trinity/renderJob/TriRenderJob.js";

/**
 * @typedef {import("./CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("../data/CjsAvatarDataOperation.js").CjsAvatarDataOperation} CjsAvatarDataOperation
 * @typedef {import("../data/CjsAvatarDataOutput.js").CjsAvatarDataOutput} CjsAvatarDataOutput
 * @typedef {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 * @typedef {import("../../../trinity/core/view/TriViewport.js").TriViewport} TriViewport
 * @typedef {import("../../../trinity/resources/texture/TriTextureRes.js").TriTextureRes} TriTextureRes
 */

/**
 * One texture an effect binds: its texture parameter, the layer role or path it came from (`role`), and, for a composed
 * texture the compositor hands in (an output or a bake's), that texture. A texture bound by path is the parameter's
 * own, read at use: it loads through resMan and is what this step waits for.
 * @typedef {{ parameter: string, role: string, provider: ?TriTextureRes }} CjsAvatarComposeInput
 */

/**
 * One layer of an output's render job, as this step prepares it: the layer, its operation's row, its effect, the
 * effect's inputs, the viewport its draw uses, the three steps that draw it (viewport, rendering mode, effect), and,
 * for a projected layer, the tattoo bake step that draws its texture.
 * @typedef {{ layer: CjsAvatarLayer, operation: CjsAvatarDataOperation, effect: Tr2Effect,
 *   inputs: CjsAvatarComposeInput[], viewport: TriViewport, steps: TriRenderStep[],
 *   bake: ?import("./CjsAvatarTattooBake.js").CjsAvatarTattooBake }} CjsAvatarComposeLayer
 */


/**
 * The first step of an output's render job: answers RS_IN_PROGRESS while a target it draws into is not yet prepared
 * (newly created, or released by the idle sweep and not yet recreated), while any layer's effect or texture is loading,
 * or while the job of an output this one reads is still in progress; then sets, for each layer, what its loaded textures
 * decide, clears the output's mark on the doll, and leaves out (disables the draw steps, and the bake, of) each layer
 * whose effect or texture failed, logging
 * it. A projected layer's inputs include its bake's effect and textures, so the bake draws only with all of them
 * bound.
 *
 * What the loaded textures decide, by the layer's operation row: the viewport is the cutout of the texture of the
 * operation's `regionRole`, in the output's pixels, rounded at both edges so adjacent regions meet; the `cutouts` and
 * `bounds` vectors take each bound texture's cutout and its bounds; the `encodings` flags take each bound texture's
 * pixel format through the generic's `textureEncodings`; and the output's base (its first layer) takes the median
 * alpha of the `alphaFrom` texture of the layer drawn over it, on the generic's `medianAlphaStride` grid.
 *
 * Ours (extensions register): Carbon has no compositor; a step answering RS_IN_PROGRESS is Carbon's resume shape
 * (`TriRenderJob.cpp:33-41, 115-117`; `TriStepTestBlocking.cpp:15-26`). Today's compositor read the same values in
 * `CjsPaperDollCompositor.crop`, `_Flags`, `viewport` (`:132-153, 851-883`) and the skin composer's `medianAlpha`
 * (`CjsPaperDollSkinComposer.js:230-236`).
 */
@meta.define({
    name: "CjsAvatarStepComposeInputs",
    chainTo: TriRenderStep
})
export class CjsAvatarStepComposeInputs extends TriRenderStep
{

    /** @type {CjsAvatarDataOutput|null} The output the job composes. */
    output = null;

    /** @type {CjsAvatarComposeLayer[]} The output's layers, base first, in drawing order. */
    layers = [];

    /** @type {TriRenderJob[]} The jobs of the outputs this one reads, run before it in the same frame. */
    waits = [];

    /** @type {TriTextureRes[]} The composed textures the job draws into: the output's, and each of its bakes'. */
    targets = [];

    /**
     * @type {Set<string>} The doll's outputs marked to compose (`CjsAvatarDoll.marked`): an input that became good while
     *   the job waited marked this output, and the job now composes with it, so passing clears the mark.
     */
    marked = new Set();

    /** @type {Array<{ name: string, value: string }>} The generic's `textureEncodings`. */
    encodings = [];

    /** The generic's `medianAlphaStride`. */
    medianAlphaStride = 1;

    /**
     * Waits for the targets and the inputs, then prepares each layer from its loaded textures.
     * @adapted the inputs load through resMan and the device tick prepares the targets, so the step answers RS_IN_PROGRESS
     *   until each target is prepared and each input good or failed; Carbon's steps draw with what is bound.
     * @param {number} realTime Carbon's realTime.
     * @param {number} simTime Carbon's simTime.
     * @param {object} renderContext The render context.
     * @returns {number} A `TriRenderStep.Result`.
     */
    Execute(realTime, simTime, renderContext)
    {
        for (const job of this.waits) if (job.status === TriRenderJob.Status.RJ_IN_PROGRESS) return TriRenderStep.Result.RS_IN_PROGRESS;
        for (const texture of this.targets) if (!texture.wrappedRenderTarget.IsGood()) return TriRenderStep.Result.RS_IN_PROGRESS;
        for (const entry of this.layers) if (CjsAvatarStepComposeInputs.isLoading(entry)) return TriRenderStep.Result.RS_IN_PROGRESS;

        for (const entry of this.layers)
        {
            const failed = CjsAvatarStepComposeInputs.getFailed(entry);
            if (failed !== "")
            {
                CcpLog.CCP_LOGERR("Avatar compositor: the %s layer of the %s output is left out: %s failed", entry.layer.operation, this.output.name, failed);
            }
            for (const step of entry.steps) step.enabled = failed === "";
            if (entry.bake !== null) entry.bake.enabled = failed === "";
            if (failed === "") this._PrepareLayer(entry);
        }

        if (this.output.alphaFrom !== "" && this.layers.length > 1) this._PrepareAlpha(this.layers[0], this.layers[1]);
        this.marked.delete(this.output.name);
        return TriRenderStep.Result.RS_OK;
    }

    /**
     * Sets a layer's viewport and the effect values its loaded textures decide.
     * @param {CjsAvatarComposeLayer} entry The layer.
     * @returns {void}
     */
    _PrepareLayer(entry)
    {
        const { operation, effect, inputs, viewport } = entry;
        const region = CjsAvatarStepComposeInputs.getTexture(entry, CjsAvatarStepComposeInputs.find(inputs, input => input.role === operation.regionRole));
        const [ width, height ] = this.output.size;
        viewport.x = Math.round(region.cutoutX * width);
        viewport.y = Math.round(region.cutoutY * height);
        viewport.width = Math.round((region.cutoutX + region.cutoutWidth) * width) - viewport.x;
        viewport.height = Math.round((region.cutoutY + region.cutoutHeight) * height) - viewport.y;

        for (const entryRow of operation.cutouts)
        {
            const texture = this._GetBound(entry, entryRow.value);
            effect.SetParameter__Vector4(entryRow.name, vec4.fromValues(texture.cutoutX, texture.cutoutY, texture.cutoutWidth, texture.cutoutHeight));
        }
        for (const entryRow of operation.bounds)
        {
            const texture = this._GetBound(entry, entryRow.value);
            effect.SetParameter__Vector4(entryRow.name, vec4.fromValues(texture.cutoutX, texture.cutoutY, texture.cutoutX + texture.cutoutWidth, texture.cutoutY + texture.cutoutHeight));
        }
        for (const entryRow of operation.encodings)
        {
            const texture = this._GetBound(entry, entryRow.value);
            for (const encoding of this.encodings) effect.SetParameter(entryRow.name + encoding.name, 0);
            for (const encoding of this.encodings) if (texture.format === PixelFormat[encoding.value]) effect.SetParameter(entryRow.name + encoding.name, 1);
        }
    }

    /**
     * Sets the base's alpha parameter to the median alpha of the output's `alphaFrom` texture of the layer drawn over it.
     *
     * Ours: today's `CjsPaperDollSkinComposer.medianAlpha` (`:230-236`), its grid step now generic data.
     * @param {CjsAvatarComposeLayer} base The output's base.
     * @param {CjsAvatarComposeLayer} over The layer drawn over it.
     * @returns {void}
     */
    _PrepareAlpha(base, over)
    {
        const input = CjsAvatarStepComposeInputs.find(over.inputs, value => value.role === this.output.alphaFrom);
        if (input === null || !over.steps[0].enabled) return;
        const texture = CjsAvatarStepComposeInputs.getTexture(over, input);
        base.effect.SetParameter(base.operation.alpha, CjsAvatarStepComposeInputs.medianAlpha(texture, this.medianAlphaStride));
    }

    /**
     * The texture bound to one of a layer's texture parameters.
     * @param {CjsAvatarComposeLayer} entry The layer.
     * @param {string} parameter The texture parameter's name.
     * @returns {TriTextureRes}
     */
    _GetBound(entry, parameter)
    {
        return CjsAvatarStepComposeInputs.getTexture(entry, CjsAvatarStepComposeInputs.find(entry.inputs, input => input.parameter === parameter));
    }

    /**
     * Whether a layer's effect or one of the textures it loads is still loading, its bake's included.
     * @param {CjsAvatarComposeLayer} entry The layer.
     * @returns {boolean}
     */
    static isLoading(entry)
    {
        if (CjsAvatarStepComposeInputs.isEffectLoading(entry.effect)) return true;
        for (const input of entry.inputs)
        {
            if (input.provider === null && CjsAvatarStepComposeInputs.isTextureLoading(CjsAvatarStepComposeInputs.getTexture(entry, input))) return true;
        }
        if (entry.bake === null) return false;

        const effect = entry.bake.effectOverride;
        if (CjsAvatarStepComposeInputs.isEffectLoading(effect)) return true;
        for (const name in entry.layer.bake.textures) if (CjsAvatarStepComposeInputs.isTextureLoading(effect.GetResourceByName(name).resource)) return true;
        return false;
    }

    /**
     * What failed of a layer's effect and the textures it loads, its bake's included: the first failed path, or ""
     * when none failed.
     * @param {CjsAvatarComposeLayer} entry The layer, none of whose inputs is loading.
     * @returns {string}
     */
    static getFailed(entry)
    {
        if (!entry.effect.IsGood()) return entry.effect.effectFilePath;
        for (const input of entry.inputs)
        {
            if (input.provider !== null) continue;
            const texture = CjsAvatarStepComposeInputs.getTexture(entry, input);
            if (!texture.IsGood()) return texture.GetPath();
        }
        if (entry.bake === null) return "";

        const effect = entry.bake.effectOverride;
        if (!effect.IsGood()) return effect.effectFilePath;
        for (const name in entry.layer.bake.textures)
        {
            const texture = effect.GetResourceByName(name).resource;
            if (!texture.IsGood()) return texture.GetPath();
        }
        return "";
    }

    /**
     * Whether an effect is still loading: it is not good, and its effect resource is not there yet, is loading, or is
     * good while its shader is not yet handed over.
     * @param {Tr2Effect} effect The effect.
     * @returns {boolean}
     */
    static isEffectLoading(effect)
    {
        if (effect.IsGood()) return false;
        const resource = effect.effectResource;
        return resource === null || resource.IsLoading() || resource.IsGood();
    }

    /**
     * Whether a texture is still loading.
     * @param {TriTextureRes} texture The texture.
     * @returns {boolean}
     */
    static isTextureLoading(texture)
    {
        return !texture.IsGood() && texture.IsLoading();
    }

    /**
     * The texture an input binds: the composed texture handed in, else its parameter's own.
     * @param {CjsAvatarComposeLayer} entry The layer.
     * @param {CjsAvatarComposeInput} input The input.
     * @returns {TriTextureRes}
     */
    static getTexture(entry, input)
    {
        return input.provider !== null ? input.provider : entry.effect.GetResourceByName(input.parameter).resource;
    }

    /**
     * The first input that matches, or null.
     * @param {CjsAvatarComposeInput[]} inputs The inputs.
     * @param {function(CjsAvatarComposeInput): boolean} match The test.
     * @returns {CjsAvatarComposeInput|null}
     */
    static find(inputs, match)
    {
        for (const input of inputs) if (match(input)) return input;
        return null;
    }

    /**
     * A loaded texture's alpha as one value: the median of its texels' alpha on a grid of the given step, from 0 to 1.
     *
     * Ours: today's `CjsPaperDollSkinComposer.medianAlpha` (`:230-236`), unchanged but for the step.
     * @param {TriTextureRes} texture A good texture with its CPU bitmap.
     * @param {number} stride The grid step, in texels.
     * @returns {number}
     */
    static medianAlpha(texture, stride)
    {
        const bitmap = texture.loadedBitmap, data = bitmap.GetMipRawData(0), pitch = bitmap.GetPitch(), values = [];
        for (let y = 0; y < texture.height; y += stride) for (let x = 0; x < texture.width; x += stride) values.push(data[y * pitch + x * 4 + 3]);
        values.sort((a, b) => a - b);
        return values[values.length >> 1] / 255;
    }

}
