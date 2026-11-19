import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { meta, type } from "#schema";
import { TriTextureParameter } from "../../trinity/shader/parameter/TriTextureParameter.js";
import { TriTextureRes } from "../../trinity/resources/texture/TriTextureRes.js";
import { CjsPaperDollDefinition } from "./CjsPaperDollDefinition.js";

/**
 * One paper doll character as a manager lists it: its definition (who and
 * what it is) and the instance built from it that is drawn (`front`).
 *
 * A `back` instance, built from edits while the front stays on screen and
 * swapped in when complete, is reserved for an edit mode and is not built
 * yet: with no back instance, edits rebuild the front in place, which is safe
 * because every binding composes synchronously before the frame.
 *
 * The doll owns what its character's composition and animation hold (each
 * character instance owns its composition targets, effects and caches): the
 * compositors and the animation's skeleton and clip resources are handed to
 * it when they are built, kept as fields, and released by `Destruct`.
 *
 * An application class; no Carbon
 * donor.
 */
@meta.define({
  name: "CjsPaperDoll",
  capabilities: [ "destruct" ],
  members: [
    [ meta.ATTR, "definition", meta.READ ]
  ]
})
export class CjsPaperDoll
{

    /** Who and what this character is: identity, foundation and part settings. */
    @type.object.embed("CjsPaperDollDefinition")
    definition = new CjsPaperDollDefinition();

    /** The instance drawn on screen; null until one is built. */
    front = null;

    /** The instance an edit builds while `front` stays on screen; reserved, always null for now. */
    back = null;

    /**
     * The compositors this character's composition draws with (`CjsPaperDollCompositor`), set when it is built.
     * @type {object[]}
     */
    compositors = [];

    /**
     * The animation's skeleton resource; null until its animation is built.
     * @type {?object}
     */
    skeletonResource = null;

    /**
     * The animation's clip resources by path, as its animation loads them; null until its animation is built.
     * @type {?Map<string, object>}
     */
    animationResources = null;

    /** One aggregate material publication in flight; concurrent calls share it. @type {?Promise<void>} */
    publication = null;

    /** Initial or failed publication still needs completion. @type {boolean} */
    publicationNeeded = true;

    /** The material bindings from the last fully completed publication. @type {Map<object, object>} */
    _completedBindings = new Map();

    /** Captured composed bindings retained for a retry after a failed readback. @type {?Map<object, object>} */
    _requestedBindings = null;

    /** Each texture parameter's live composition output, before publication replaces it. @type {Map<object, object>} */
    _liveBindings = new Map();

    /** Whether teardown has ended this doll's publication ownership. @type {boolean} */
    _disposed = false;

    /**
     * @param {CjsPaperDollDefinition} [definition] The character's settings; a new, empty definition when omitted.
     */
    constructor(definition = new CjsPaperDollDefinition())
    {
        this.definition = definition;
    }

    /**
     * Applies the definition's pending edits to the front instance. A composition target the idle sweep freed
     * comes back blank, so the targets its compositors report are baked again first.
     *
     * Applies caller-supplied character rules; Carbon has no paper-doll application.
     *
     * @param {string[][]} exclusiveGroups The current library's mutually exclusive part groups.
     * @returns {boolean} Whether any output was rebuilt; false with no front instance.
     * @throws {Error} Whatever the instance's bindings throw.
     */
    Update(exclusiveGroups)
    {
        if (!this.front) return false;

        let released = 0;
        for (const compositor of this.compositors) released |= compositor.TakeReleasedTargets();
        if (released) this.front.RebuildTargets(released);

        return this.front.Update(this.definition, exclusiveGroups);
    }

    /**
     * Publishes every compositor's prepared material bindings together. Live composed outputs remain bound while
     * readbacks run. A failure restores the last completed bindings and retains the requested outputs for retry.
     * An aborted or destroyed owner discards prepared outputs without touching its material parameters again.
     *
     * Coordinates this doll's compositors; Carbon has no paper-doll publication transaction.
     *
     * @param {object[]} effects This character's material consumers.
     * @param {AbortSignal} signal Cancellation for this character build, including replacement or host closure.
     * @param {boolean} [changed=true] Capture newly composed bindings, or retry the previous captured set.
     * @returns {Promise<void>} Shared completion while a publication is in flight.
     */
    PublishMaterials(effects, signal, changed = true)
    {
        if (this.publication) return this.publication;
        signal.throwIfAborted();
        if (this._disposed) throw new Error("Paper doll is destroyed");
        this.publicationNeeded = true;

        if (changed || !this._requestedBindings)
        {
            this._requestedBindings = new Map();
            for (const effect of effects)
            {
                for (const resourceParameter of effect.resources)
                {
                    const parameter = CjsGraph.cast(resourceParameter, TriTextureParameter);
                    if (!parameter) continue;
                    const resource = parameter.GetResource();
                    const texture = CjsGraph.cast(resource, TriTextureRes);
                    if (texture && texture.wrappedRenderTarget) this._liveBindings.set(parameter, resource);
                    const live = resource === this._completedBindings.get(parameter) ? this._liveBindings.get(parameter) : null;
                    this._requestedBindings.set(parameter, live ?? resource);
                }
            }
        }
        const desired = this._requestedBindings;

        // Capture every compositor before yielding, including successful preparations before a synchronous failure.
        const operation = (async () =>
        {
            const pending = [];
            try
            {
                for (const [ parameter, resource ] of desired) parameter.SetResource(resource);
                for (const compositor of this.compositors) pending.push(compositor.PublishMaterials(effects));
            }
            catch (error)
            {
                pending.push(Promise.reject(error));
            }
            const results = await Promise.allSettled(pending);
            const prepared = results.filter(result => result.status === "fulfilled").map(result => result.value);

            try
            {
                signal.throwIfAborted();
                if (this._disposed) throw new Error("Paper doll is destroyed");
                const failed = results.find(result => result.status === "rejected");
                if (failed) throw failed.reason;
                const completed = new Map(desired);
                for (const result of prepared)
                    for (const [ parameter, resource ] of result.bindings) completed.set(parameter, resource);
                for (const [ parameter, resource ] of completed) parameter.SetResource(resource);
                for (const result of prepared) result.complete(true);
                this._completedBindings = completed;
                this._requestedBindings = null;
                this.publicationNeeded = false;
            }
            catch (error)
            {
                try
                {
                    if (!signal.aborted && !this._disposed)
                        for (const [ parameter, resource ] of this._completedBindings) parameter.SetResource(resource);
                }
                finally
                {
                    for (const result of prepared) result.complete(false);
                }
                throw error;
            }
        })();
        this.publication = operation.finally(() => { this.publication = null; });
        return this.publication;
    }

    /**
     * Waits for captured publication work, then forgets the retiring material parameters before native destruction.
     *
     * Keeps the existing publication transaction as the lifetime fence for an optional part's materials.
     *
     * @param {object[]} effects Detached effects whose consumers have already been removed.
     * @returns {Promise<void>} Safe retirement after both successful and failed publication.
     */
    async RetireMaterials(effects)
    {
        const parameters = effects.flatMap(effect => Array.from(effect.resources))
            .map(value => CjsGraph.cast(value, TriTextureParameter)).filter(Boolean);
        while (this.publication)
        {
            try { await this.publication; }
            catch { /* The publication caller owns its error; retirement must still release these bindings. */ }
        }
        for (const parameter of parameters)
        {
            this._completedBindings.delete(parameter);
            this._requestedBindings?.delete(parameter);
            this._liveBindings.delete(parameter);
        }
    }

    /**
     * Renews everything this character needs to be drawn, animated and recomposed, and answers whether all of it
     * is good: its compositors' effects and the targets they own, its skeleton and clips, and the geometry and area
     * effects of its drawn objects.
     *
     * For a character that is hidden entirely but should stay ready: whoever hid it calls this periodically
     * (well inside resMan's idle limit) so nothing it owns expires. A visible character does not need it, since
     * drawing and its update renew the same things, and a back-buffer character is renewed through its twin.
     *
     * The composers and the authored animation are Graphene's today, so they hand their compositors and resources
     * to the doll; moving them into the runtime character is a separate decision.
     * @returns {boolean} Whether everything is good.
     */
    IsGood()
    {
        let good = true;
        for (const compositor of this.compositors) if (!compositor.IsGood()) good = false;
        if (this.skeletonResource && !this.skeletonResource.IsGood()) good = false;
        if (this.animationResources) for (const resource of this.animationResources.values()) if (!resource.IsGood()) good = false;
        if (this.front)
        {
            for (const object of this.front.objects)
            {
                const model = object.visualModel;
                if (!model) continue;
                if (model.geometryRes && !model.geometryRes.IsGood(model)) good = false;
                for (const mesh of model.GetMeshes())
                {
                    const geometry = mesh.GetGeometryResource();
                    if (!geometry || !geometry.IsGood()) good = false;
                    for (const area of mesh.GetAllAreas())
                    {
                        const material = area.GetMaterialInterface();
                        if (material && !material.IsGood()) good = false;
                    }
                }
            }
        }
        return good;
    }

    /**
     * Ends this object, once: its OnDestruct, then its destructors.
     *
     * Thin public entry; this class does not extend the graph root.
     *
     * @param {*} [options] Handed to OnDestruct unchanged.
     * @returns {boolean} True if it ran; false on a second call.
     */
    Destruct(options)
    {
        return CjsGraph.destruct(this, options);
    }

    /**
     * Releases what the doll was handed, so nothing it owned is renewed through it again.
     *
     * Preserves existing application-owned references; no native counterpart.
     *
     * @returns {boolean} True: nothing here refuses.
     */
    OnDestruct()
    {
        this._disposed = true;
        this._completedBindings.clear();
        this._requestedBindings = null;
        this._liveBindings.clear();
        this.compositors = [];
        this.skeletonResource = null;
        this.animationResources = null;
        return true;
    }

}
