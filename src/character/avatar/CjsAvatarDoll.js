import { meta, type } from "#schema";
import { blue, GetResources } from "#blue";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import "./CjsAvatarDollSlot.js";

/**
 * @typedef {import("../trinity/trinityCore/Tr2SkinnedModel.js").Tr2SkinnedModel} Tr2SkinnedModel
 * @typedef {import("../../trinity/core/device/Tr2RenderTarget.js").Tr2RenderTarget} Tr2RenderTarget
 * @typedef {import("../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} BlueAsyncRes
 * @typedef {import("./CjsAvatarDollSlot.js").CjsAvatarDollSlot} CjsAvatarDollSlot
 * @typedef {import("./CjsAvatarDollSlotResource.js").CjsAvatarDollSlotResource} CjsAvatarDollSlotResource
 */

/**
 * The morph step the avatar factory hands a doll: bakes one geometry's morphs into it, from what the factory set for
 * its source path.
 * @callback CjsAvatarDollMorphBake
 * @param {CjsAvatarDoll} doll The doll.
 * @param {BlueAsyncRes} geometry The good geometry.
 * @param {*} morphs What the factory set for the geometry's source path: which targets, which weights.
 * @returns {void}
 */


/**
 * One built look of a character: a `Tr2SkinnedModel`, its composed targets, and each part type's built state in a
 * named slot. An avatar has one outside edit mode and two while editing.
 *
 * Its per-frame work composes a pass, or runs the morph bake, once that work's inputs are good or have failed. It
 * holds no part rules: the avatar factory fills its slots and it never reads the catalogue.
 *
 * Each slot keeps the res path of every texture and geometry it holds, so a slot emptied by `RemoveCachedData` is
 * requested again at use. The doll is the notify target for what it owns itself: the inputs it composes from and the
 * geometry it bakes morphs into. A morph-baked geometry is keyed by its source path, so a reload brings back the
 * unmorphed file and `RebuildCachedData` bakes the morphs again.
 *
 * Every member that holds a resource is typed, so `GetResources(doll)` reaches each resource it holds, its model's
 * included.
 *
 * Modelled on: several `Tr2SkinnedModel`s on one skinned object, one shown as `visualModel` (`Tr2SkinnedObjectLod`,
 * `Tr2SkinnedObjectLOD.h:15-77`). Ours (extensions register).
 */
@meta.define({
    name: "CjsAvatarDoll",
    capabilities: [ "destruct" ]
})
export class CjsAvatarDoll
{

    /** @type {Tr2SkinnedModel|null} The model this doll builds; an avatar shows it as `visualModel`. */
    @type.object.ref("Tr2SkinnedModel")
    model = null;

    /** @type {Map<string, Tr2RenderTarget>} The composed targets, by target name from the part-type rules. */
    @type.map("Tr2RenderTarget")
    _targets = new Map();

    /** @type {Map<string, CjsAvatarDollSlot>} Each part type's slot, by part type name. */
    @type.map("CjsAvatarDollSlot")
    _slots = new Map();

    /** @type {CjsAvatarDollMorphBake|null} The morph step, set by the avatar factory. */
    morphBake = null;

    /** @type {Map<string, *>} What the morph step bakes into each geometry, keyed by the geometry's source path. */
    _morphBakes = new Map();

    /** Reused by `KeepAlive`, which runs each frame on a held doll. */
    static scratch = { resources: [], owned: new Set() };

    /**
     * One part type's slot.
     * @param {string} partType The part type's name.
     * @returns {CjsAvatarDollSlot|null} The slot, or null when empty.
     */
    GetSlot(partType)
    {
        return this._slots.get(partType) ?? null;
    }

    /**
     * Puts a slot in for one part type, releasing what was there: the old slot's links go, except for a resource
     * another slot still holds. Each texture and geometry of the new slot is requested from its path through resMan,
     * where it holds none, and linked to this doll.
     * @param {string} partType The part type's name.
     * @param {CjsAvatarDollSlot} slot The slot, its textures and geometry named by path.
     * @returns {void}
     */
    SetSlot(partType, slot)
    {
        const old = this._slots.get(partType);
        this._slots.set(partType, slot);
        for (const entry of slot.textures.values()) this._RequestResource(entry);
        for (const entry of slot.geometry.values()) this._RequestResource(entry);

        if (old !== undefined && old !== slot)
        {
            this._UnlinkEntries(old.textures);
            this._UnlinkEntries(old.geometry);
        }
    }

    /**
     * A texture a slot holds, requested again from its path when `RemoveCachedData` emptied it. Renews this doll's
     * link.
     * @param {string} partType The part type's name.
     * @param {string} name The texture's name.
     * @returns {BlueAsyncRes|null} The texture, or null when resMan has no resource for its path.
     */
    GetTexture(partType, name)
    {
        return this._UseResource(this._slots.get(partType).textures.get(name));
    }

    /**
     * A geometry a slot holds, requested again from its path when `RemoveCachedData` emptied it. Renews this doll's
     * link.
     * @param {string} partType The part type's name.
     * @param {string} name The geometry's name.
     * @returns {BlueAsyncRes|null} The geometry, or null when resMan has no resource for its path.
     */
    GetGeometry(partType, name)
    {
        return this._UseResource(this._slots.get(partType).geometry.get(name));
    }

    /**
     * Sets what the morph step bakes into a geometry, keyed by its source path. `RebuildCachedData` bakes it each
     * time that geometry is good again.
     * @param {string} path The geometry's source res path, as its slot keeps it.
     * @param {*} morphs What the morph step bakes; null removes the key.
     * @returns {void}
     */
    SetMorphBake(path, morphs)
    {
        if (morphs === null) this._morphBakes.delete(path);
        else this._morphBakes.set(path, morphs);
    }

    /**
     * Runs the work whose inputs are ready: compose passes and the morph bake. Called from the avatar's update.
     * Layers 7 and 8.
     * @param {number} time Scene time.
     * @returns {void}
     */
    Update(time)
    {
    }

    /**
     * Whether everything the doll holds is good: every slot's textures and geometry, every composed target, and its
     * model's geometry, meshes and materials. Each is asked, so every one renews; an emptied slot or model geometry is
     * requested again from its path.
     *
     * The model's part is moved from `CjsPaperDoll.IsGood` (`CjsPaperDoll.js:244-256`); its geometry is requested
     * again as `Tr2SkinnedModel.GetBatches` does.
     * @returns {boolean}
     */
    IsGood()
    {
        let good = true;
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (!this._IsEntryGood(entry)) good = false;
            for (const entry of slot.geometry.values()) if (!this._IsEntryGood(entry)) good = false;
        }

        for (const target of this._targets.values()) if (!target.IsValid()) good = false;

        const model = this.model;
        if (model !== null)
        {
            if (model.geometryRes === null && model.geometryResPath !== "") model.Initialize();
            if (model.geometryResPath !== "" && (model.geometryRes === null || !model.geometryRes.IsGood(model))) good = false;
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
        return good;
    }

    /**
     * Keeps everything this doll holds alive while nothing draws it. What the doll owns itself (its slots' textures and
     * geometry) it renews with `IsGood(this)`, which keeps its own notify links too, so a hidden doll's slots are not
     * emptied by expiry. Everything else its members reach (`GetResources(this)`: the model's meshes and effects, the
     * composed targets) gets `KeepAlive()`: `Tr2Effect.KeepAlive` renews only the effect, so calling each child's
     * `KeepAlive` would let a hidden doll's effect textures expire. The avatar calls it each frame on a doll it holds
     * but doesn't show.
     *
     * Transient until the graph's keep-alive walk exists (graph plan § 5 item 13); that walk will call this where a
     * class has one.
     * @returns {void}
     */
    KeepAlive()
    {
        const { owned, resources } = CjsAvatarDoll.scratch;
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (entry.resource) { entry.resource.IsGood(this); owned.add(entry.resource); }
            for (const entry of slot.geometry.values()) if (entry.resource) { entry.resource.IsGood(this); owned.add(entry.resource); }
        }
        // IsGood already renewed what the slots own; the rest of what the members reach is renewed once each.
        GetResources(this, resources);
        for (let i = 0; i < resources.length; i++) if (!owned.has(resources[i])) resources[i].KeepAlive();
        resources.length = 0;
        owned.clear();
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget (`BlueAsyncRes.h:24-28`): a resource this doll owns is good again. A geometry
     * with a morph bake keyed by its source path is baked again. Marking the passes that compose from a texture comes
     * with the compositor (layer 7).
     * @param {BlueAsyncRes} resource The resource.
     * @returns {void}
     */
    RebuildCachedData(resource)
    {
        if (!resource.IsGood()) return;
        for (const slot of this._slots.values())
        {
            for (const entry of slot.geometry.values())
            {
                if (entry.resource !== resource || !this._morphBakes.has(entry.path)) continue;
                this.morphBake(this, resource, this._morphBakes.get(entry.path));
                return;
            }
        }
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget (`BlueAsyncRes.h:24-28`): a resource this doll owns is about to reload or has
     * failed. The doll derives nothing from its resources yet: the compositor's passes (layer 7) are what this drops.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {void}
     */
    ReleaseCachedData(resource)
    {
    }

    /**
     * Ends this doll, once: its OnDestruct, then its destructors. Thin public entry; the doll does not extend the
     * graph root.
     * @param {*} [options] Handed to OnDestruct unchanged.
     * @returns {boolean} True if it ran; false on a second call.
     */
    Destruct(options)
    {
        return CjsGraph.destruct(this, options);
    }

    /**
     * What graph `Destruct` does for the doll: drops its notify link to every resource its slots hold, then empties
     * the slots, as a Carbon owner removes itself as a notify target when it ends. The doll is ours, so its teardown
     * is `OnDestruct`, not a ported `_Destructor` (source-style.md § Teardown hooks).
     * @param {object} [options] The graph's destruct options; unused.
     * @returns {boolean} True: nothing here refuses.
     */
    OnDestruct(options)
    {
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (entry.resource) blue.resMan.notify.Remove(this, entry.resource);
            for (const entry of slot.geometry.values()) if (entry.resource) blue.resMan.notify.Remove(this, entry.resource);
        }
        this._slots.clear();
        this._morphBakes.clear();
        return true;
    }

    /**
     * resMan expired this doll's link to a resource: release what was derived from it and empty every slot entry
     * holding it, keeping the paths, so use requests it again.
     *
     * Carbon never expires a resource, so it has no such callback.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {void}
     */
    RemoveCachedData(resource)
    {
        this.ReleaseCachedData(resource);
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (entry.resource === resource) entry.resource = null;
            for (const entry of slot.geometry.values()) if (entry.resource === resource) entry.resource = null;
        }
        blue.resMan.notify.Remove(this, resource);
    }

    /**
     * Requests a slot entry's resource from its path, where it holds none, and links it to this doll.
     * @param {CjsAvatarDollSlotResource} entry The entry.
     * @returns {void}
     */
    _RequestResource(entry)
    {
        if (entry.resource === null) entry.resource = blue.resMan.GetResource(entry.path);
        // Rebuilds at once when the resource is already prepared.
        if (entry.resource !== null) blue.resMan.notify.Add(this, entry.resource);
    }

    /**
     * The use of a slot entry: requests it again when emptied, then renews the resource and this doll's link.
     * @param {CjsAvatarDollSlotResource} entry The entry.
     * @returns {BlueAsyncRes|null} Its resource, or null when resMan has none for its path.
     */
    _UseResource(entry)
    {
        if (entry.resource === null) this._RequestResource(entry);
        if (entry.resource !== null) entry.resource.IsGood(this);
        return entry.resource;
    }

    /**
     * The use of a slot entry, answering whether its resource is good: requests it again when emptied, then renews
     * the resource and this doll's link.
     * @param {CjsAvatarDollSlotResource} entry The entry.
     * @returns {boolean}
     */
    _IsEntryGood(entry)
    {
        if (entry.resource === null) this._RequestResource(entry);
        return entry.resource !== null && entry.resource.IsGood(this);
    }

    /**
     * Drops this doll's link to each resource a released slot's entries held, unless another slot still holds it: a
     * link is one per owner and resource.
     * @param {Map<string, CjsAvatarDollSlotResource>} entries The released slot's textures or geometry.
     * @returns {void}
     */
    _UnlinkEntries(entries)
    {
        for (const entry of entries.values())
        {
            if (entry.resource !== null && !this._Holds(entry.resource)) blue.resMan.notify.Remove(this, entry.resource);
        }
    }

    /**
     * Whether any slot in this doll holds a resource.
     * @param {BlueAsyncRes} resource The resource.
     * @returns {boolean}
     */
    _Holds(resource)
    {
        for (const slot of this._slots.values())
        {
            for (const entry of slot.textures.values()) if (entry.resource === resource) return true;
            for (const entry of slot.geometry.values()) if (entry.resource === resource) return true;
        }
        return false;
    }

}
