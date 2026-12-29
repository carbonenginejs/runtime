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
import { OutputBaseType, OperationTextureRole, OperationTextureValueType } from "./composeVocabulary.js";
import { CjsAvatarDollLayer } from "../CjsAvatarDollLayer.js";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("../data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../data/CjsAvatarDataOperation.js").CjsAvatarDataOperation} CjsAvatarDataOperation
 * @typedef {import("../data/CjsAvatarDataOutput.js").CjsAvatarDataOutput} CjsAvatarDataOutput
 */


/**
 * Draws the layers it is handed into a doll's composed outputs. No part rules, and it never resolves a path: a layer's
 * textures are named by path on the effects it builds, which request them through resMan as Carbon's texture
 * parameters do.
 *
 * `compose` builds, from the generic's output rows and operation table, one record per layer (`CjsAvatarDollLayer`: its
 * effect and, for a projected layer, its bake), held in the doll's one typed list, and one render job per output of
 * Carbon's ported steps: wait for the inputs (`CjsAvatarStepComposeInputs`), then each tattoo bake into its own target, then push the output's render target and no depth stencil, a full
 * viewport and the clear, then per layer its viewport, its rendering mode and its effect quad, then pop, then the
 * mips. Each output is a pathless `TriTextureRes` over its render target, named by its output (`CjsAvatarDoll.GetTarget`).
 * `schedule` hands the jobs of the outputs marked to compose to the device's one-off render jobs, which run them in
 * the render phase.
 *
 * Modelled on: Tr2Blitter::Draw (trinity/trinity/Tr2Blitter.h:36-42)
 * Driven by `TriStepRenderEffect` (`TriStepRenderEffect.cpp:
 * 28-41`) in a `TriRenderJob` (`TriRenderJob.cpp:18-125`) that `Tr2RenderJobs::Run` keeps while it is in progress
 * (`Tr2RenderJobs.cpp:50-69`). Ours: Carbon ships no paper doll compositor; the client's is
 * Python. Its tables are the generic's data.
 */
export class CjsAvatarCompositor
{

    /** The class's registered name; never `Function.name`. The compositor is statics, not on the graph. */
    static className = "CjsAvatarCompositor";

    /** Scratch for `setValues`: the gloss it writes, which the parameter copies (`Tr2Vector4Parameter.SetValue`). */
    static scratch = { vec4_0: vec4.create() };

    /**
     * Composes a doll's outputs from the layers handed, each output something samples (`sampled`, and each output a
     * sampled one's base reads): builds its target where the doll holds none; then, for each such output whose layers
     * are not the ones it last composed (by value, `sameLayers`), or whose base output composes again, drops that
     * output's earlier work (`releaseOutput`), builds an effect for each of its layers and a bake for each projected
     * layer, and marks it to compose. An output whose layers differ only in their colour values and weight
     * (`sameDrawing`) keeps its effects and bakes: each layer is the new one, its values written into its effect
     * (`setValues`), and the output is marked to compose. Every other sampled output keeps its effects and bakes, and is
     * not marked: a colour edit composes only the outputs its layers draw into. An output nothing samples is not
     * composed, and one the doll composed before is released (`CjsAvatarDoll.ReleaseOutput`). The full-colour copies
     * (`expand`) are kept as they are. The doll is handed the generic and the composed outputs' rows
     * (`SetComposition`), from which `schedule` builds each marked output's job. A layer draws into the output
     * `CjsAvatarSources.getOutputName` places it in: the one it names (`output`), else the first whose target, region
     * and channel it names; an output's first layer is its base.
     *
     * Ours: a target rebinds only when its layers changed, and a private target is made only for the regions a part's
     * areas bind.
     * @param {CjsAvatarDoll} doll The doll that owns the outputs.
     * @param {CjsAvatarDataGeneric} generic The catalogue's generic: the output rows and the operation table.
     * @param {CjsAvatarLayer[]} layers The layers, bases first, then the parts' in bake order.
     * @param {string[]} bakeMeshes The meshes a tattoo bake draws: the sex's `headSkinMeshes`.
     * @param {Set<string>} sampled The names of the outputs a built area samples.
     * @returns {void}
     */
    static compose(doll, generic, layers, bakeMeshes, sampled)
    {
        const operations = new Map(generic.operations.map(row => [ row.name, row ]));
        const outputs = [], composed = new Set(sampled);
        for (const target of generic.targetOrder)
        {
            for (const output of target.outputs) outputs.push({ target: target.target, output, layers: [] });
        }

        // The outputs a sampled one draws over, from the last row back: an output's base comes before it.
        for (let i = outputs.length - 1; i >= 0; i--)
        {
            const { output } = outputs[i];
            if (composed.has(output.name) && output.baseType === OutputBaseType.output) composed.add(output.base);
        }
        for (const { output } of outputs)
        {
            if (composed.has(output.name) && doll.GetTarget(output.name) === null) doll.SetTarget(output.name, CjsAvatarCompositor.createTarget(output.size[0], output.size[1], output.mips));
        }

        for (const layer of layers)
        {
            const name = CjsAvatarSources.getOutputName(generic.targetOrder, layer);
            outputs.find(value => value.output.name === name).layers.push(layer);
        }

        // The earlier composition's layers by output; a full-colour copy's stay as they are.
        const previous = new Map(outputs.map(({ output }) => [ output.name, [] ])), copies = [];
        for (const entry of doll.layers) (previous.has(entry.output) ? previous.get(entry.output) : copies).push(entry);

        const entries = [], changed = new Set(), valued = new Set(), rows = new Map();
        doll.readers.length = 0;
        for (const { output, layers: drawn } of outputs)
        {
            if (!composed.has(output.name))
            {
                if (doll.GetTarget(output.name) !== null || doll.GetCompressedTarget(output.name) !== null) doll.ReleaseOutput(output.name);
                continue;
            }

            const old = previous.get(output.name);
            const reads = output.baseType === OutputBaseType.output && rows.has(output.base) ? output.base : "";
            const kept = doll.GetComposedOutput(output.name) !== null && !changed.has(reads);
            if (kept && CjsAvatarCompositor.sameLayers(old, drawn))
            {
                for (const entry of old) entries.push(entry);
            }
            else if (kept && CjsAvatarCompositor.sameDrawing(old, drawn))
            {
                // Only values changed: the same effects take them, and the output composes again.
                for (let i = 0; i < old.length; i++)
                {
                    old[i].layer = drawn[i];
                    CjsAvatarCompositor.setValues(old[i]);
                    entries.push(old[i]);
                }
                valued.add(output.name);
            }
            else
            {
                CjsAvatarCompositor.releaseOutput(doll, output.name, old);
                const built = drawn.map(layer => CjsAvatarCompositor.getLayer(doll, output.name, layer, operations.get(layer.operation), bakeMeshes));
                for (const entry of built) entries.push(entry);
                changed.add(output.name);
            }
            if (reads !== "") doll.readers.push({ name: output.name, reads });
            rows.set(output.name, output);
        }

        // The full-colour copies' rows stay, after the outputs'.
        for (const [ name, row ] of doll.GetComposedOutputs()) if (!previous.has(name)) rows.set(name, row);
        doll.SetComposition(generic, rows);

        // The doll's layers in the new order: the outputs' layers, then the copies'.
        doll.layers.Remove(-1);
        for (const entry of entries) doll.layers.Append(entry);
        for (const entry of copies) doll.layers.Append(entry);
        for (const name of changed) doll.MarkOutput(name);
        for (const name of valued) doll.MarkOutput(name);
    }

    /**
     * Drops what one output's earlier composition built: its job if it has not run yet, disabled so it runs no step;
     * each layer's effect; and each bake, which ends the effect it built (`CjsAvatarTattooBake.OnDestruct`), and the
     * bake's target.
     * The output's own target stays.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string} name The output's name.
     * @param {CjsAvatarDollLayer[]} entries Its earlier layers.
     * @returns {void}
     */
    static releaseOutput(doll, name, entries)
    {
        const job = doll.GetRunningJob(name);
        if (job !== null) job.enabled = false;
        for (const entry of entries)
        {
            entry.effect.Destruct();
            if (entry.bake === null) continue;
            entry.bake.Destruct();
            CjsAvatarCompositor.releaseTarget(entry.bakeTarget);
        }
    }

    /**
     * Whether two lists of layers draw the same: each layer equal by value, in order (`sameValue`).
     * @param {CjsAvatarDollLayer[]} entries The layers an output composed.
     * @param {CjsAvatarLayer[]} layers The layers handed for it.
     * @returns {boolean}
     */
    static sameLayers(entries, layers)
    {
        if (entries.length !== layers.length) return false;
        for (let i = 0; i < layers.length; i++) if (!CjsAvatarCompositor.sameValue(entries[i].layer, layers[i])) return false;
        return true;
    }

    /**
     * Whether two lists of layers draw the same but for their values: each layer equal by value, in order, in everything
     * but its colours' values and its weight, which `setValues` writes; its colours set the same areas (`sameAreas`),
     * so the effect has the same parameters.
     * @param {CjsAvatarDollLayer[]} entries The layers an output composed.
     * @param {CjsAvatarLayer[]} layers The layers handed for it.
     * @returns {boolean}
     */
    static sameDrawing(entries, layers)
    {
        if (entries.length !== layers.length) return false;
        for (let i = 0; i < layers.length; i++)
        {
            const a = entries[i].layer, b = layers[i], keys = Object.keys(b);
            if (keys.length !== Object.keys(a).length || !CjsAvatarCompositor.sameAreas(a.colours, b.colours)) return false;
            for (const key of keys)
            {
                if (key === "colours" || key === "weight") continue;
                if (!Object.hasOwn(a, key) || !CjsAvatarCompositor.sameValue(a[key], b[key])) return false;
            }
        }
        return true;
    }

    /**
     * Whether two layers' colours set the same areas: both none, or as many areas, each set in both or in neither.
     * @param {Array<?Float32Array>|null} a A layer's colours.
     * @param {Array<?Float32Array>|null} b Another layer's colours.
     * @returns {boolean}
     */
    static sameAreas(a, b)
    {
        if (a === null || b === null) return a === b;
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if ((a[i] === null) !== (b[i] === null)) return false;
        return true;
    }

    /**
     * Whether two layer values are equal: the same primitive, or arrays (typed or not) of equal items, or objects with
     * the same keys of equal values.
     * @param {*} a A value.
     * @param {*} b Another value.
     * @returns {boolean}
     */
    static sameValue(a, b)
    {
        if (a === b) return true;
        if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;

        const listA = Array.isArray(a) || ArrayBuffer.isView(a), listB = Array.isArray(b) || ArrayBuffer.isView(b);
        if (listA || listB)
        {
            if (!listA || !listB || a.length !== b.length) return false;
            for (let i = 0; i < a.length; i++) if (!CjsAvatarCompositor.sameValue(a[i], b[i])) return false;
            return true;
        }

        const keys = Object.keys(a);
        if (keys.length !== Object.keys(b).length) return false;
        for (const key of keys) if (!Object.hasOwn(b, key) || !CjsAvatarCompositor.sameValue(a[key], b[key])) return false;
        return true;
    }

    /**
     * Composes a single- or two-channel texture a built area samples as full colour into an output of its own, named by
     * the texture's path: a target of the texture's size without mips, one layer drawing the texture with the generic's
     * `materialOperation`, and its render job; then marks it to compose. A target the doll already holds for the path
     * is kept.
     *
     * Ours: a target of the source's size drawn with a copy of it, cleared and written whole, its operation data.
     * @param {CjsAvatarDoll} doll The doll that owns the output.
     * @param {CjsAvatarDataGeneric} generic The generic: the operation table, `materialOperation` and the encodings.
     * @param {TriTextureRes} texture The good texture.
     * @returns {TriTextureRes} The composed texture the area binds instead.
     */
    static expand(doll, generic, texture)
    {
        const path = texture.GetPath();
        // An output row as plain data, with the catalogue row's fields and defaults (CjsAvatarDataOutput).
        const output = {
            name: path, region: "", channel: "", size: [ texture.width, texture.height ], mips: false,
            clearColor: [ 0, 0, 0, 0 ], base: path, baseType: OutputBaseType.path, baseOperation: generic.materialOperation,
            alphaFrom: "", laterParts: false, renderingMode: "", neutral: false, compressRole: ""
        };
        if (doll.GetTarget(path) === null) doll.SetTarget(path, CjsAvatarCompositor.createTarget(texture.width, texture.height, false));

        const layer = CjsAvatarSources.layer("", "", "", output.baseOperation, { texture: path }, null, 1);
        layer.output = path;
        const entry = CjsAvatarCompositor.getLayer(doll, path, layer, generic.operations.find(row => row.name === output.baseOperation), []);
        doll.layers.Append(entry);
        doll.AddComposedOutput(generic, output);
        doll.MarkOutput(path);
        return doll.GetTarget(path);
    }

    /**
     * Builds the job of each output a doll has marked to compose (`getJob`), from the output's row, the generic the
     * doll was composed with and the output's layers, and hands it to the device's one-off render jobs, which keep it
     * until it has run, in output order, so an output runs after the outputs it reads and waits for their jobs. An
     * output whose job has not run yet keeps its mark. The doll notes each job until it has run (`AddRunningJob`).
     * @param {CjsAvatarDoll} doll The doll.
     * @returns {void}
     */
    static schedule(doll)
    {
        if (doll.marked.size === 0) return;
        const once = trinity.device.GetRenderJobs().once, generic = doll.GetCompositionGeneric();
        for (const output of doll.GetComposedOutputs().values())
        {
            const name = output.name;
            if (!doll.marked.has(name) || doll.GetRunningJob(name) !== null) continue;
            doll.marked.delete(name);

            const waits = [];
            for (const reader of doll.readers)
            {
                if (reader.name !== name) continue;
                const base = doll.GetRunningJob(reader.reads);
                if (base !== null) waits.push(base);
            }
            const job = CjsAvatarCompositor.getJob(doll, generic, output, doll.layers.filter(entry => entry.output === name), waits);
            once.push(job);
            doll.AddRunningJob(job);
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
     * Releases a composed texture and its render target.
     * @param {TriTextureRes} texture The texture.
     * @returns {void}
     */
    static releaseTarget(texture)
    {
        const target = texture.wrappedRenderTarget;
        texture.SetTextureFromRT(null);
        target.Dispose();
    }

    /**
     * One layer of an output, composed: its effect, built from its operation row, with its fixed values set (its
     * textures by path, each texture row binding the path it names, `valueType` `path`, or the layer's texture for the
     * role it names, a composed texture, an output's or a bake's, being handed in once known; its floats and pattern;
     * its weight, colours and gloss, `setValues`), and, for a projected layer, its bake (`getBake`). What its loaded
     * textures decide is set before it draws (`CjsAvatarStepComposeInputs`).
     * @param {CjsAvatarDoll} doll The doll.
     * @param {string} output The name of the output it draws into.
     * @param {CjsAvatarLayer} layer The layer.
     * @param {CjsAvatarDataOperation} operation Its operation's row.
     * @param {string[]} bakeMeshes The meshes a tattoo bake draws.
     * @returns {CjsAvatarDollLayer}
     */
    static getLayer(doll, output, layer, operation, bakeMeshes)
    {
        const effect = new Tr2Effect();
        effect.SetEffectPathName(operation.effect);

        const inputs = [];
        for (const entry of operation.textures)
        {
            if (inputs.some(input => input.parameter === entry.name)) continue;
            if (entry.valueType === OperationTextureValueType.path)
            {
                effect.SetResourceTexture2D(entry.name, entry.value);
                inputs.push({ parameter: entry.name, role: entry.value, provider: null });
            }
            else if (entry.value === OperationTextureRole.texture && layer.reads !== "")
            {
                const provider = doll.GetTarget(layer.reads);
                effect.SetParameter__TextureProvider(entry.name, provider);
                inputs.push({ parameter: entry.name, role: entry.value, provider });
            }
            else if (entry.value === OperationTextureRole.texture && layer.bake !== null)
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

        const entry = new CjsAvatarDollLayer();
        entry.output = output;
        entry.layer = layer;
        entry.operation = operation;
        entry.effect = effect;
        entry.inputs = inputs;
        entry.viewport = new TriViewport();
        CjsAvatarCompositor.setValues(entry);
        if (layer.pattern !== null) CjsAvatarCompositor.setPattern(effect, operation, layer.pattern);
        if (layer.bake !== null) CjsAvatarCompositor.getBake(doll, entry, bakeMeshes);
        return entry;
    }

    /**
     * Writes a composed layer's values into its effect's parameters, by its operation's row: its weight (`weight`), the
     * colour of each area it sets (`colours`) and their gloss, each area's W (`gloss`). An effect's parameter of the name
     * takes the value in place (`Tr2Effect.SetParameter`), so a layer composed again keeps its effect.
     *
     * Ours: the value half of `getLayer`, also run on an output's kept effects when only its layers' values changed
     * (`compose`).
     * @param {CjsAvatarDollLayer} entry The composed layer, its `layer` holding the values.
     * @returns {void}
     */
    static setValues(entry)
    {
        const { effect, operation, layer } = entry;
        if (operation.weight !== "") effect.SetParameter(operation.weight, layer.weight);
        if (layer.colours === null) return;

        for (let i = 0; i < operation.colours.length; i++) if (layer.colours[i] !== null) effect.SetParameter__Vector4(operation.colours[i], layer.colours[i]);
        if (operation.gloss !== "")
        {
            const vec4_0 = vec4.set(CjsAvatarCompositor.scratch.vec4_0, 0, 0, 0, 0);
            for (let i = 0; i < 3; i++) if (layer.colours[i] !== null) vec4_0[i] = layer.colours[i][3];
            effect.SetParameter__Vector4(operation.gloss, vec4_0);
        }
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
     * A projected layer's bake: its own target of the bake's size (`bakeTarget`) and the bake step drawing the doll's
     * named meshes into it (`bake`, `CjsAvatarTattooBake.bake`). The layer's effect binds the bake's output as its
     * `texture`; the layer's job waits for the bake's inputs.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {CjsAvatarDollLayer} entry The projected layer, its effect built.
     * @param {string[]} bakeMeshes The meshes it draws.
     * @returns {void}
     */
    static getBake(doll, entry, bakeMeshes)
    {
        const { bake } = entry.layer;
        entry.bakeTarget = CjsAvatarCompositor.createTarget(bake.size[0], bake.size[1], false);
        entry.bake = CjsAvatarTattooBake.bake(doll, entry.layer, bakeMeshes);

        const input = entry.inputs.find(value => value.role === OperationTextureRole.texture);
        entry.effect.SetParameter__TextureProvider(input.parameter, entry.bakeTarget);
        input.provider = entry.bakeTarget;
    }

    /**
     * An output's render job, of Carbon's steps: the wait for its inputs, each bake into its target, then the output's
     * target with no depth stencil, its full viewport and clear, each layer's viewport, rendering mode (the output's,
     * where it names one, else the layer's operation's) and effect quad, the pops, and the mips of a mipped output.
     * @param {CjsAvatarDoll} doll The doll.
     * @param {CjsAvatarDataGeneric} generic The generic: the encodings and the alpha grid step.
     * @param {CjsAvatarDataOutput} output The output's row.
     * @param {CjsAvatarDollLayer[]} layers Its layers, base first; each projected one's bake draws before them.
     * @param {TriRenderJob[]} waits The jobs of the outputs it reads.
     * @returns {TriRenderJob}
     */
    static getJob(doll, generic, output, layers, waits)
    {
        const job = new TriRenderJob();
        job.name = output.name;

        const inputs = new CjsAvatarStepComposeInputs();
        inputs.output = output;
        inputs.layers = layers;
        inputs.waits = waits;
        inputs.marked = doll.marked;
        inputs.generic = generic;
        inputs.targets = [ doll.GetTarget(output.name) ];
        for (const entry of layers) if (entry.bake !== null) inputs.targets.push(entry.bakeTarget);
        job.steps.push(inputs);

        for (const entry of layers)
        {
            if (entry.bake === null) continue;
            CjsAvatarCompositor.pushTarget(job, entry.bakeTarget, entry.layer.bake.clearColor);
            job.steps.push(entry.bake);
            CjsAvatarCompositor.popTarget(job);
        }

        const texture = doll.GetTarget(output.name);
        CjsAvatarCompositor.pushTarget(job, texture, output.clearColor);
        for (const layer of layers)
        {
            // A layer's steps are its current job's.
            layer.steps.length = 0;
            const viewport = TriStepSetViewport.from({ viewport: layer.viewport });
            const states = new TriStepSetStdRndStates();
            states.SetState(RenderingMode[output.renderingMode === "" ? layer.operation.renderingMode : output.renderingMode]);
            const draw = new TriStepRenderEffect();
            draw.effect = layer.effect;
            layer.steps.push(viewport, states, draw);
            job.steps.push(viewport, states, draw);
        }
        CjsAvatarCompositor.popTarget(job);

        if (output.mips)
        {
            const mips = TriStepGenerateMipMaps.from({ renderTarget: texture.wrappedRenderTarget });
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
        target.renderTarget = texture.wrappedRenderTarget;
        const depth = new TriStepPushDepthStencil();
        const viewport = new TriStepSetViewport();
        const clear = TriStepClear.from({ color: clearColor, isDepthCleared: false });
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
