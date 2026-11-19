import { meta } from "#schema";
import { vec4 } from "#math/vec4";
import { RenderingMode } from "#consts/graphics";
import { PixelFormat } from "#consts/render-context";
import { trinity } from "../../../trinity/CjsTrinity.js";
import { Tr2Effect } from "../../../trinity/shader/Tr2Effect.js";
import { Tr2RenderTarget } from "../../../trinity/core/device/Tr2RenderTarget.js";
import { TriTextureRes } from "../../../trinity/resources/texture/TriTextureRes.js";
import { TriViewport } from "../../../trinity/core/view/TriViewport.js";
import { TriRenderJob } from "../../../trinity/renderJob/TriRenderJob.js";
import { TriStepPushRenderTarget } from "../../../trinity/renderJob/step/TriStepPushRenderTarget.js";
import { TriStepPopRenderTarget } from "../../../trinity/renderJob/step/TriStepPopRenderTarget.js";
import { TriStepPushDepthStencil } from "../../../trinity/renderJob/step/TriStepPushDepthStencil.js";
import { TriStepPopDepthStencil } from "../../../trinity/renderJob/step/TriStepPopDepthStencil.js";
import { TriStepSetViewport } from "../../../trinity/renderJob/step/TriStepSetViewport.js";
import { TriStepClear } from "../../../trinity/renderJob/step/TriStepClear.js";
import { TriStepSetStdRndStates } from "../../../trinity/renderJob/step/TriStepSetStdRndStates.js";
import { TriStepRenderEffect } from "../../../trinity/renderJob/step/TriStepRenderEffect.js";
import { TriStepGenerateMipMaps } from "../../../trinity/renderJob/step/TriStepGenerateMipMaps.js";
import { CjsAvatarTattooBake } from "./CjsAvatarTattooBake.js";
import { CjsAvatarStepComposeInputs } from "./CjsAvatarStepComposeInputs.js";
import { CjsAvatarSources } from "./CjsAvatarSources.js";
import { CjsAvatarDataOutput } from "../data/CjsAvatarDataOutput.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("./CjsAvatarStepComposeInputs.js").CjsAvatarComposeLayer} CjsAvatarComposeLayer
 * @typedef {import("./CjsAvatarStepComposeInputs.js").CjsAvatarComposeInput} CjsAvatarComposeInput
 * @typedef {import("../data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../data/CjsAvatarDataOperation.js").CjsAvatarDataOperation} CjsAvatarDataOperation
 * @typedef {import("../data/CjsAvatarDataOutput.js").CjsAvatarDataOutput} CjsAvatarDataOutput
 */


/**
 * Draws the layers it is handed into a doll's composed outputs. No part rules, and it never resolves a path: a layer's
 * textures are named by path on the effects it builds, which request them through resMan as Carbon's texture
 * parameters do.
 *
 * `compose` builds, from the generic's output rows and operation table, one effect per layer, held by the doll as typed
 * members, and one render job per output of Carbon's ported steps: wait for the inputs (`CjsAvatarStepComposeInputs`),
 * then each tattoo bake into its own target, then push the output's render target and no depth stencil, a full
 * viewport and the clear, then per layer its viewport, its rendering mode and its effect quad, then pop, then the
 * mips. Each output is a pathless `TriTextureRes` over its render target, which the doll holds by output name.
 * `schedule` hands the jobs of the outputs marked to compose to the device's one-off render jobs, which run them in
 * the render phase.
 *
 * Modelled on: Tr2Blitter::Draw (trinity/trinity/Tr2Blitter.h:36-42)
 * Driven by `TriStepRenderEffect` (`TriStepRenderEffect.cpp:
 * 28-41`) in a `TriRenderJob` (`TriRenderJob.cpp:18-125`) that `Tr2RenderJobs::Run` keeps while it is in progress
 * (`Tr2RenderJobs.cpp:50-69`). Ours (extensions register): Carbon ships no paper doll compositor; the client's is
 * Python. Today's `CjsPaperDollCompositor` moved here, its tables now the generic's data.
 */
@meta.define("CjsAvatarCompositor")
export class CjsAvatarCompositor
{

    /**
     * Composes a doll's outputs from the layers handed: builds every output's target the doll does not hold yet, an
     * effect for each layer and a bake for each projected layer, and each output's render job, replacing what an
     * earlier composition built; then marks every output to compose. A layer draws into the output it names
     * (`output`), else into the first output whose target, region and channel it names; an output's first layer is
     * its base.
     * @param {CjsAvatarDoll} doll The doll that owns the outputs.
     * @param {CjsAvatarDataGeneric} generic The catalogue's generic: the output rows and the operation table.
     * @param {CjsAvatarLayer[]} layers The layers, bases first, then the parts' in bake order.
     * @param {string[]} bakeMeshes The meshes a tattoo bake draws: the sex's `headSkinMeshes`.
     * @returns {void}
     */
    static compose(doll, generic, layers, bakeMeshes)
    {
        doll.ReleaseComposition();

        const operations = new Map(generic.operations.map(row => [ row.name, row ]));
        const outputs = [];
        for (const target of generic.targetOrder)
        {
            for (const output of target.outputs)
            {
                outputs.push({ target: target.target, output, layers: [], bakes: [] });
                if (!doll.targets.has(output.name)) doll.SetTarget(output.name, CjsAvatarCompositor.createTarget(output.size[0], output.size[1], output.mips));
            }
        }

        for (const layer of layers)
        {
            const entry = layer.output !== ""
                ? outputs.find(value => value.output.name === layer.output)
                : outputs.find(value => value.target === layer.target && value.output.region === layer.region && value.output.channel === layer.channel);
            const composed = CjsAvatarCompositor.getLayer(doll, layer, operations.get(layer.operation));
            if (layer.bake !== null) entry.bakes.push(CjsAvatarCompositor.getBake(doll, layer, bakeMeshes, composed));
            entry.layers.push(composed);
            doll.layers.push({ output: entry.output.name, layer });
        }

        for (const { output, layers: composed, bakes } of outputs)
        {
            const waits = output.baseType === "output" && doll.jobs.has(output.base) ? [ doll.jobs.get(output.base) ] : [];
            doll.jobs.set(output.name, CjsAvatarCompositor.getJob(doll, generic, output, composed, bakes, waits));
            if (waits.length > 0) doll.readers.push({ name: output.name, reads: output.base });
        }
        for (const { output } of outputs) doll.MarkOutput(output.name);
    }

    /**
     * Composes a single- or two-channel texture a built area samples as full colour into an output of its own, named by
     * the texture's path: a target of the texture's size without mips, one layer drawing the texture with the generic's
     * `materialOperation`, and its render job; then marks it to compose. A target the doll already holds for the path
     * is kept.
     *
     * Ours: today's `CjsPaperDollCompositor.Material` (`CjsPaperDollCompositor.js:519-528`), a target of the
     * source's size drawn with a copy of it, cleared and written whole, its operation now data.
     * @param {CjsAvatarDoll} doll The doll that owns the output.
     * @param {CjsAvatarDataGeneric} generic The generic: the operation table, `materialOperation` and the encodings.
     * @param {TriTextureRes} texture The good texture.
     * @returns {TriTextureRes} The composed texture the area binds instead.
     */
    static expand(doll, generic, texture)
    {
        const path = texture.GetPath(), output = new CjsAvatarDataOutput();
        output.name = path;
        output.size[0] = texture.width;
        output.size[1] = texture.height;
        output.base = path;
        output.baseType = "path";
        output.baseOperation = generic.materialOperation;
        if (!doll.targets.has(path)) doll.SetTarget(path, CjsAvatarCompositor.createTarget(texture.width, texture.height, false));

        const layer = CjsAvatarSources.layer("", "", "", output.baseOperation, { texture: path }, null, 1);
        layer.output = path;
        const composed = CjsAvatarCompositor.getLayer(doll, layer, generic.operations.find(row => row.name === output.baseOperation));
        doll.layers.push({ output: path, layer });
        doll.jobs.set(path, CjsAvatarCompositor.getJob(doll, generic, output, [ composed ], [], []));
        doll.MarkOutput(path);
        return doll.targets.get(path);
    }

    /**
     * Hands the jobs of the outputs a doll has marked to compose to the device's one-off render jobs, in output order,
     * so an output runs after the outputs it reads. A job still queued keeps its mark until it has run.
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static schedule(doll)
    {
        if (doll.marked.size === 0) return;
        const once = trinity.device.GetRenderJobs().once;
        for (const [ name, job ] of doll.jobs)
        {
            if (!doll.marked.has(name) || once.includes(job)) continue;
            doll.marked.delete(name);
            once.push(job);
        }
    }

    /**
     * A composed output: a render target and a pathless `TriTextureRes` over it. A target with mips has a full chain.
     * @param {number} width Its width.
     * @param {number} height Its height.
     * @param {boolean} mips Whether it has a full mip chain.
     * @returns {TriTextureRes}
     */
    static createTarget(width, height, mips)
    {
        const target = new Tr2RenderTarget();
        // Carbon refuses to generate mips for a BGR format (`Tr2TextureAL.cpp:252-257`), so a mipped target is RGBA.
        target.Create(width, height, mips ? 1 + Math.floor(Math.log2(Math.max(width, height))) : 1,
            mips ? PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM : PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
        const texture = new TriTextureRes();
        texture.SetTextureFromRT(target);
        return texture;
    }

    /**
     * A layer's effect, built from its operation row and held by the doll, with its fixed values set: its textures by
     * path, each texture row binding the path it names (`valueType` `path`) or the layer's texture for the role it names
     * (a composed texture, an output's or a bake's, is handed in once known), its floats, colours, weight, gloss
     * and pattern. What its loaded textures decide is set before it draws (`CjsAvatarStepComposeInputs`).
     * @param {CjsAvatarDoll} doll The doll.
     * @param {CjsAvatarLayer} layer The layer.
     * @param {CjsAvatarDataOperation} operation Its operation's row.
     * @returns {CjsAvatarComposeLayer}
     */
    static getLayer(doll, layer, operation)
    {
        const effect = new Tr2Effect();
        effect.SetEffectPathName(operation.effect);
        doll.effects.push(effect);

        const inputs = [];
        for (const entry of operation.textures)
        {
            if (inputs.some(input => input.parameter === entry.name)) continue;
            if (entry.valueType === "path")
            {
                effect.SetResourceTexture2D(entry.name, entry.value);
                inputs.push({ parameter: entry.name, role: entry.value, provider: null });
            }
            else if (entry.value === "texture" && layer.reads !== "")
            {
                const provider = doll.targets.get(layer.reads);
                effect.SetParameter__TextureProvider(entry.name, provider);
                inputs.push({ parameter: entry.name, role: entry.value, provider });
            }
            else if (entry.value === "texture" && layer.bake !== null)
            {
                // The bake's output, handed in by getBake.
                inputs.push({ parameter: entry.name, role: entry.value, provider: null });
            }
            else if (layer.textures[entry.value] !== undefined)
            {
                effect.SetResourceTexture2D(entry.name, layer.textures[entry.value]);
                inputs.push({ parameter: entry.name, role: entry.value, provider: null });
            }
        }

        for (const entry of operation.floats) effect.SetParameter(entry.name, entry.value);
        if (operation.weight !== "") effect.SetParameter(operation.weight, layer.weight);
        if (layer.colours !== null)
        {
            for (let i = 0; i < operation.colours.length; i++) if (layer.colours[i] !== null) effect.SetParameter__Vector4(operation.colours[i], layer.colours[i]);
            if (operation.gloss !== "")
            {
                const gloss = vec4.create();
                for (let i = 0; i < 3; i++) if (layer.colours[i] !== null) gloss[i] = layer.colours[i][3];
                effect.SetParameter__Vector4(operation.gloss, gloss);
            }
        }
        if (layer.pattern !== null) CjsAvatarCompositor.setPattern(effect, operation, layer.pattern);

        const viewport = new TriViewport();
        return { layer, operation, effect, inputs, viewport, steps: [], bake: null };
    }

    /**
     * Writes a layer's pattern into its effect: its colours, its area colours, its placement and its rotation.
     * @param {Tr2Effect} effect The effect.
     * @param {CjsAvatarDataOperation} operation Its operation's row.
     * @param {import("../data/CjsAvatarDataMgr.js").CjsAvatarPattern} pattern The pattern.
     * @returns {void}
     */
    static setPattern(effect, operation, pattern)
    {
        for (let i = 0; i < operation.patternColours.length; i++) effect.SetParameter__Vector4(operation.patternColours[i], pattern.colours[i]);
        for (let i = 0; i < operation.patternAreas.length; i++) effect.SetParameter__Vector4(operation.patternAreas[i], pattern.areas[i]);
        if (operation.patternTransform !== "") effect.SetParameter__Vector4(operation.patternTransform, pattern.transform);
        if (operation.patternRotation !== "") effect.SetParameter(operation.patternRotation, pattern.rotation);
    }

    /**
     * A projected layer's bake: its own target of the bake's size, held by the doll, and the bake step drawing the doll's
     * named meshes into it (`CjsAvatarTattooBake.bake`). The layer's effect binds the bake's output as its `texture`,
     * and the layer holds the bake step, whose inputs its job waits for.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {CjsAvatarLayer} layer The projected layer.
     * @param {string[]} bakeMeshes The meshes it draws.
     * @param {CjsAvatarComposeLayer} composed The layer's composition, whose `texture` input takes the bake's output.
     * @returns {{ texture: TriTextureRes, step: CjsAvatarTattooBake, clearColor: number[] }}
     */
    static getBake(doll, layer, bakeMeshes, composed)
    {
        const texture = CjsAvatarCompositor.createTarget(layer.bake.size[0], layer.bake.size[1], false);
        const step = CjsAvatarTattooBake.bake(doll, layer, bakeMeshes);
        doll.bakeTargets.push(texture);
        doll.bakes.push(step);

        const input = composed.inputs.find(value => value.role === "texture");
        composed.effect.SetParameter__TextureProvider(input.parameter, texture);
        input.provider = texture;
        composed.bake = step;
        return { texture, step, clearColor: layer.bake.clearColor };
    }

    /**
     * An output's render job, of Carbon's steps: the wait for its inputs, each bake into its target, then the output's
     * target with no depth stencil, its full viewport and clear, each layer's viewport, rendering mode and effect quad,
     * the pops, and the mips of a mipped output.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {CjsAvatarDataGeneric} generic The generic: the encodings and the alpha grid step.
     * @param {CjsAvatarDataOutput} output The output's row.
     * @param {CjsAvatarComposeLayer[]} layers Its layers, base first.
     * @param {Array<{ texture: TriTextureRes, step: CjsAvatarTattooBake, clearColor: number[] }>} bakes Its bakes.
     * @param {TriRenderJob[]} waits The jobs of the outputs it reads.
     * @returns {TriRenderJob}
     */
    static getJob(doll, generic, output, layers, bakes, waits)
    {
        const job = new TriRenderJob();
        job.name = output.name;

        const inputs = new CjsAvatarStepComposeInputs();
        inputs.output = output;
        inputs.layers = layers;
        inputs.waits = waits;
        inputs.marked = doll.marked;
        inputs.targets = [ doll.targets.get(output.name), ...bakes.map(bake => bake.texture) ];
        inputs.encodings = generic.textureEncodings;
        inputs.medianAlphaStride = generic.medianAlphaStride;
        job.steps.push(inputs);

        for (const bake of bakes)
        {
            CjsAvatarCompositor.pushTarget(job, bake.texture, bake.clearColor);
            job.steps.push(bake.step);
            CjsAvatarCompositor.popTarget(job);
        }

        const texture = doll.targets.get(output.name);
        CjsAvatarCompositor.pushTarget(job, texture, output.clearColor);
        for (const layer of layers)
        {
            const viewport = new TriStepSetViewport();
            viewport.__init__(layer.viewport);
            const states = new TriStepSetStdRndStates();
            states.__init__(RenderingMode[layer.operation.renderingMode]);
            const draw = new TriStepRenderEffect();
            draw.__init__(layer.effect);
            layer.steps.push(viewport, states, draw);
            job.steps.push(viewport, states, draw);
        }
        CjsAvatarCompositor.popTarget(job);

        if (output.mips)
        {
            const mips = new TriStepGenerateMipMaps();
            mips.__init__(texture.wrappedRenderTarget);
            job.steps.push(mips);
        }
        return job;
    }

    /**
     * Adds the steps that bind a composed texture's render target with no depth stencil, set its full viewport and
     * clear its colour.
     * @param {TriRenderJob} job The job.
     * @param {TriTextureRes} texture The composed texture.
     * @param {ArrayLike<number>} clearColor The clear colour.
     * @returns {void}
     */
    static pushTarget(job, texture, clearColor)
    {
        const target = new TriStepPushRenderTarget();
        target.__init__(texture.wrappedRenderTarget);
        const depth = new TriStepPushDepthStencil();
        depth.__init__(null);
        const viewport = new TriStepSetViewport();
        viewport.__init__(null);
        const clear = new TriStepClear();
        clear.__init__(vec4.fromValues(clearColor[0], clearColor[1], clearColor[2], clearColor[3]));
        job.steps.push(target, depth, viewport, clear);
    }

    /**
     * Adds the steps that unbind what `pushTarget` bound.
     * @param {TriRenderJob} job The job.
     * @returns {void}
     */
    static popTarget(job)
    {
        job.steps.push(new TriStepPopDepthStencil(), new TriStepPopRenderTarget());
    }

}
