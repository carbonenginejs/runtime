import { meta } from "#schema";
import { vec4 } from "#math/vec4";
import { PixelFormat } from "#consts/render-context";
import * as CcpLog from "#logging";
import { TriRenderStep } from "../../../trinity/renderJob/step/TriRenderStep.js";
import { TriRenderJob } from "../../../trinity/renderJob/TriRenderJob.js";

/**
 * @typedef {import("../data/CjsAvatarDataOutput.js").CjsAvatarDataOutput} CjsAvatarDataOutput
 * @typedef {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 * @typedef {import("../../../trinity/resources/texture/TriTextureRes.js").TriTextureRes} TriTextureRes
 * @typedef {import("../data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../../../trinity/shader/parameter/TriTextureParameter.js").TriTextureParameter} TriTextureParameter
 * @typedef {import("../CjsAvatarDollLayer.js").CjsAvatarDollLayer} CjsAvatarDollLayer
 */

/**
 * One texture an effect binds: its texture parameter, the layer role or path it came from (`role`), and, for a composed
 * texture the compositor hands in (an output or a bake's), that texture. A texture bound by path is the parameter's
 * own, read at use: it loads through resMan and is what this step waits for.
 * @typedef {{ parameter: string, role: string, provider: ?TriTextureRes }} CjsAvatarComposeInput
 */


/**
 * The first step of an output's render job: answers RS_IN_PROGRESS while a target it draws into is not yet prepared
 * (newly created, or released by the idle sweep and not yet recreated), while any layer's effect or texture is loading,
 * while a device program of a layer's effect is still linking, while a tattoo bake's head meshes have no good geometry
 * (`getBakeMeshesGood`), or while the job of an output this one reads is still in progress; then sets, for each layer, what its loaded textures decide, clears the output's mark on the doll, and leaves
 * out (disables the draw steps, and the bake, of) each layer whose effect, texture or device program failed, logging
 * it. A projected layer's inputs include its bake's effect and textures, so the bake draws only with all of them
 * bound.
 *
 * What the loaded textures decide, by the layer's operation row: the viewport is the cutout of the texture of the
 * operation's `regionRole`, in the output's pixels, rounded at both edges so adjacent regions meet; the `cutouts` and
 * `bounds` vectors take each bound texture's cutout and its bounds; the `encodings` flags take each bound texture's
 * pixel format through the generic's `textureEncodings`; and the output's base (its first layer) takes the median
 * alpha of the `alphaFrom` texture of the layer drawn over it, on the generic's `medianAlphaStride` grid.
 *
 * Ours: Carbon has no compositor; a step answering RS_IN_PROGRESS is Carbon's resume shape
 * (`TriRenderJob.cpp:33-41, 115-117`; `TriStepTestBlocking.cpp:15-26`).
 */
@meta.define({
    name: "CjsAvatarStepComposeInputs",
    chainTo: TriRenderStep
})
export class CjsAvatarStepComposeInputs extends TriRenderStep
{

    /** Per-call scratch: a layer's cutout and bounds, each copied by the effect parameter it is set on. */
    static scratch = { vec4_0: vec4.create() };

    /** @type {CjsAvatarDataOutput|null} The output the job composes. */
    output = null;

    /** @type {CjsAvatarDollLayer[]} The output's layers, base first, in drawing order. */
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

    /** @type {CjsAvatarDataGeneric|null} The generic: its `textureEncodings` and `medianAlphaStride`. */
    generic = null;

    /**
     * Waits for the targets, the inputs and the effects' device programs, then prepares each layer from its loaded
     * textures.
     * @adapted the inputs load through resMan, the device tick prepares the targets and programs link in parallel, so the step answers RS_IN_PROGRESS until each is good or failed; Carbon's steps draw with what is bound.
     *   Carbon's programs exist once their effect is read (`Tr2EffectStateManager.cpp:572-576`); ours may still be
     *   linking (`Tr2ShaderProgramAL.IsGood`), and a draw skips a program that is not good, so a job run before then
     *   would finish having drawn nothing. A tattoo bake's head geometry loads and is baked the same way, and the
     *   model leaves out a mesh whose geometry is not good, so the step waits for it too (`getBakeMeshesGood`).
     * @param {number} realTime Carbon's realTime.
     * @param {number} simTime Carbon's simTime.
     * @param {object} renderContext The render context.
     * @returns {number} A `TriRenderStep.Result`.
     */
    Execute(realTime, simTime, renderContext)
    {
        const esm = renderContext.GetEffectStateManager();
        for (const job of this.waits) if (job.status === TriRenderJob.Status.RJ_IN_PROGRESS) return TriRenderStep.Result.RS_IN_PROGRESS;
        for (const texture of this.targets) if (!texture.wrappedRenderTarget.IsGood()) return TriRenderStep.Result.RS_IN_PROGRESS;
        for (const entry of this.layers) if (CjsAvatarStepComposeInputs.getFailed(entry) === null) return TriRenderStep.Result.RS_IN_PROGRESS;
        for (const entry of this.layers) if (CjsAvatarStepComposeInputs.getFailed(entry) === "" && CjsAvatarStepComposeInputs.getProgramFailed(entry, esm) === null) return TriRenderStep.Result.RS_IN_PROGRESS;
        for (let i = 0; i < this.layers.length; i++)
        {
            const bake = this.layers[i].bake;
            if (bake !== null && !CjsAvatarStepComposeInputs.getBakeMeshesGood(bake)) return TriRenderStep.Result.RS_IN_PROGRESS;
        }
        // A texture that let go of its bitmap loads it again (TriTextureRes.textureCpuDataMode): wait for it.
        const alpha = this.output.alphaFrom !== "" && this.layers.length > 1 ? this._GetAlphaTexture(this.layers[1]) : null;
        if (alpha !== null && alpha.GetBitmap() === null) return TriRenderStep.Result.RS_IN_PROGRESS;

        for (const entry of this.layers)
        {
            let failed = CjsAvatarStepComposeInputs.getFailed(entry);
            if (failed === "") failed = CjsAvatarStepComposeInputs.getProgramFailed(entry, esm);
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
     * @param {CjsAvatarDollLayer} entry The layer.
     * @returns {void}
     */
    _PrepareLayer(entry)
    {
        const scratch = CjsAvatarStepComposeInputs.scratch, vec4_0 = scratch.vec4_0;
        const { operation, effect, inputs, viewport } = entry;
        const region = CjsAvatarStepComposeInputs.getTexture(entry, inputs.find(input => input.role === operation.regionRole));
        const [ width, height ] = this.output.size;
        viewport.x = Math.round(region.cutoutX * width);
        viewport.y = Math.round(region.cutoutY * height);
        viewport.width = Math.round((region.cutoutX + region.cutoutWidth) * width) - viewport.x;
        viewport.height = Math.round((region.cutoutY + region.cutoutHeight) * height) - viewport.y;

        for (const entryRow of operation.cutouts)
        {
            const texture = this._GetBound(entry, entryRow.value);
            effect.SetParameter__Vector4(entryRow.name, vec4.set(vec4_0, texture.cutoutX, texture.cutoutY, texture.cutoutWidth, texture.cutoutHeight));
        }
        for (const entryRow of operation.bounds)
        {
            const texture = this._GetBound(entry, entryRow.value);
            effect.SetParameter__Vector4(entryRow.name, vec4.set(vec4_0, texture.cutoutX, texture.cutoutY, texture.cutoutX + texture.cutoutWidth, texture.cutoutY + texture.cutoutHeight));
        }
        for (const entryRow of operation.encodings)
        {
            const texture = this._GetBound(entry, entryRow.value);
            for (const encoding of this.generic.textureEncodings) effect.SetParameter(entryRow.name + encoding.name, 0);
            for (const encoding of this.generic.textureEncodings) if (texture.format === PixelFormat[encoding.value]) effect.SetParameter(entryRow.name + encoding.name, 1);
        }
    }

    /**
     * Sets the base's alpha parameter to the median alpha of the output's `alphaFrom` texture of the layer drawn over it,
     * unless that layer is left out.
     *
     * Ours: its grid step is generic data.
     * @param {CjsAvatarDollLayer} base The output's base.
     * @param {CjsAvatarDollLayer} over The layer drawn over it.
     * @returns {void}
     * @throws {Error} For a layer over the base whose operation takes no `alphaFrom` texture.
     */
    _PrepareAlpha(base, over)
    {
        const texture = this._GetAlphaTexture(over);
        if (texture === null) return;
        base.effect.SetParameter(base.operation.alpha, CjsAvatarStepComposeInputs.medianAlpha(texture, this.generic.medianAlphaStride));
    }

    /**
     * The output's `alphaFrom` texture of the layer drawn over the base, or null when that layer is left out.
     *
     * Ours: as _PrepareAlpha.
     * @param {CjsAvatarDollLayer} over The layer drawn over the base.
     * @returns {TriTextureRes|null}
     * @throws {Error} For a layer whose operation takes no `alphaFrom` texture.
     */
    _GetAlphaTexture(over)
    {
        if (CjsAvatarStepComposeInputs.getFailed(over) !== "") return null;
        const input = over.inputs.find(value => value.role === this.output.alphaFrom);
        if (input === undefined) throw new Error("The " + over.layer.operation + " layer over the " + this.output.name + " output takes no " + this.output.alphaFrom + " texture");
        return CjsAvatarStepComposeInputs.getTexture(over, input);
    }

    /**
     * The texture bound to one of a layer's texture parameters.
     * @param {CjsAvatarDollLayer} entry The layer.
     * @param {string} parameter The texture parameter's name.
     * @returns {TriTextureRes}
     */
    _GetBound(entry, parameter)
    {
        return CjsAvatarStepComposeInputs.getTexture(entry, entry.inputs.find(input => input.parameter === parameter));
    }

    /**
     * Whether a tattoo bake's meshes can draw: every mesh of its model it names (`meshNames`) has its geometry good, as
     * the model's batch collection asks it (`Tr2SkinnedModel._GetBatchesForArea`), which a mesh whose geometry is not yet
     * good leaves out. A bake with no model, or whose model holds none of its meshes, draws nothing, and has nothing to
     * wait for.
     *
     * Ours: as Execute; a bake run before its head geometry is good draws nothing and is not run again.
     * @param {CjsAvatarTattooBake} bake The bake.
     * @returns {boolean}
     */
    static getBakeMeshesGood(bake)
    {
        if (bake.model === null) return true;
        const meshes = bake.model.GetMeshes();
        for (let i = 0; i < meshes.length; i++)
        {
            const mesh = meshes[i];
            if (!bake.meshNames.includes(mesh.name)) continue;
            const geometry = mesh.GetGeometryResource();
            if (geometry === null || !geometry.IsGood()) return false;
        }
        return true;
    }

    /**
     * What a layer's effect and the textures it loads, its bake's included, came to: null while one is still loading,
     * else the first failed path, or "" when none failed. Each is asked, never stopping at one still loading, since the
     * ask is what renews it (`CjsAvatarDoll.IsGood` asks every layer through this).
     * @param {CjsAvatarDollLayer} entry The layer.
     * @returns {string|null}
     */
    static getFailed(entry)
    {
        let loading = false, failed = "", path = CjsAvatarStepComposeInputs.getEffectFailed(entry.effect);
        if (path === null) loading = true;
        else failed = path;
        const inputs = entry.inputs;
        for (let i = 0; i < inputs.length; i++)
        {
            const input = inputs[i];
            if (input.provider !== null) continue;
            path = CjsAvatarStepComposeInputs.getTextureFailed(entry.effect.GetResourceByName(input.parameter));
            if (path === null) loading = true;
            else if (failed === "") failed = path;
        }
        if (entry.bake !== null)
        {
            const effect = entry.bake.effectOverride;
            path = CjsAvatarStepComposeInputs.getEffectFailed(effect);
            if (path === null) loading = true;
            else if (failed === "") failed = path;
            for (const name in entry.layer.bake.textures)
            {
                path = CjsAvatarStepComposeInputs.getTextureFailed(effect.GetResourceByName(name));
                if (path === null) loading = true;
                else if (failed === "") failed = path;
            }
        }
        return loading ? null : failed;
    }

    /**
     * What the device programs of a layer's effect, and of its bake's, came to: null while one is still linking, else
     * the path of the first effect with a refused program, or "" when none was refused.
     * @param {CjsAvatarDollLayer} entry The layer, its effects good.
     * @param {object} esm The render context's `Tr2EffectStateManager`.
     * @returns {string|null}
     */
    static getProgramFailed(entry, esm)
    {
        const failed = CjsAvatarStepComposeInputs.getEffectProgramFailed(entry.effect, esm);
        if (failed !== "" || entry.bake === null) return failed;
        return CjsAvatarStepComposeInputs.getEffectProgramFailed(entry.bake.effectOverride, esm);
    }

    /**
     * What a good effect's device programs came to, every pass of every technique, as `Tr2EffectStateManager._LinkAtRead`
     * asks them: null while one is still linking, else its path when one was refused (none made, or its link failed),
     * or "" when all are good.
     * @adapted Carbon creates every pass's program while reading the effect and a refusal fails the read (`Tr2EffectStateManager.cpp:572-576`); ours are created and linked per context, in parallel on WebGL2.
     * @param {Tr2Effect} effect The effect.
     * @param {object} esm The render context's `Tr2EffectStateManager`.
     * @returns {string|null}
     */
    static getEffectProgramFailed(effect, esm)
    {
        let linking = false;
        for (const technique of effect.GetShaderStateInterface().GetEffect().techniques)
        {
            for (const pass of technique.passes)
            {
                const program = esm.GetShaderProgram(pass.shaderProgram);
                if (program === null) return effect.effectFilePath;
                if (program.IsGood()) continue;
                if (!program.IsValid()) return effect.effectFilePath;
                linking = true;
            }
        }
        return linking ? null : "";
    }

    /**
     * What an effect came to: "" when good; null while loading, that is while its effect resource is not there yet, is
     * loading, or is good while its shader is not yet handed over; else its path, failed.
     * @param {Tr2Effect} effect The effect.
     * @returns {string|null}
     */
    static getEffectFailed(effect)
    {
        if (effect.IsGood()) return "";
        const resource = effect.effectResource;
        return resource === null || resource.IsLoading() || resource.IsGood() ? null : effect.effectFilePath;
    }

    /**
     * What a texture parameter's texture came to: "" when good; null while it loads, or while it holds none (its owner
     * let go of it, `CjsAvatarDoll.RemoveCachedData`, and binds it again once it is good); its path when its load
     * failed (prepared, not good). A texture resMan purged (neither prepared nor loading) whose path now names another
     * handle stays purged (`BlueResMan._KeepResourceAlive`), so the parameter requests its path again
     * (`TriTextureParameter::Initialize`, `TriTextureParameter.cpp:198-240`) and the layer waits for it.
     * @param {TriTextureParameter} parameter The parameter.
     * @returns {string|null}
     */
    static getTextureFailed(parameter)
    {
        const texture = parameter.resource;
        if (texture === null) return null;
        if (texture.IsGood()) return "";
        if (texture.IsLoading()) return null;
        if (texture.IsPrepared()) return texture.GetPath();

        parameter.Initialize();
        return null;
    }

    /**
     * The texture an input binds: the composed texture handed in, else its parameter's own.
     * @param {CjsAvatarDollLayer} entry The layer.
     * @param {CjsAvatarComposeInput} input The input.
     * @returns {TriTextureRes}
     */
    static getTexture(entry, input)
    {
        return input.provider !== null ? input.provider : entry.effect.GetResourceByName(input.parameter).resource;
    }

    /**
     * A loaded texture's alpha as one value: the median of its texels' alpha on a grid of the given step, from 0 to 1.
     * @param {TriTextureRes} texture A good texture with its CPU bitmap.
     * @param {number} stride The grid step, in texels.
     * @returns {number}
     */
    static medianAlpha(texture, stride)
    {
        const bitmap = texture.GetBitmap(), data = bitmap.GetMipRawData(0), pitch = bitmap.GetPitch(), values = [];
        for (let y = 0; y < texture.height; y += stride)
        {
            for (let x = 0; x < texture.width; x += stride) values.push(data[y * pitch + x * 4 + 3]);
        }
        values.sort((a, b) => a - b);
        return values[values.length >> 1] / 255;
    }

}
