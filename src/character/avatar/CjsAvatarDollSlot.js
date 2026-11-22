import { meta, type } from "#schema";
import { CjsAvatarDollSlotResource } from "./CjsAvatarDollSlotResource.js";

/**
 * @typedef {import("./compose/CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 */


/**
 * One part type's slot in a doll: the textures and geometry it holds, each by its res path, and what the build class
 * made from them. `built` holds no path of its own; the doll requests only what a slot keeps the path of.
 * Every member is typed, so `GetResources(doll)` reaches what a slot holds.
 *
 * Ours (extensions register): one shape for every part type, so the doll empties a slot in one loop.
 */
@meta.define("CjsAvatarDollSlot")
export class CjsAvatarDollSlot
{

    /** @type {Map<string, CjsAvatarDollSlotResource>} The textures, by res path. */
    @type.map("CjsAvatarDollSlotResource")
    textures = new Map();

    /** @type {Map<string, CjsAvatarDollSlotResource>} The geometry, by res path. */
    @type.map("CjsAvatarDollSlotResource")
    geometry = new Map();

    /**
     * @type {Array<*>} What the build class made from this slot's resources: meshes and effects; for a morph source's
     *   slot, the geometry the doll's bake made from it, which the doll alone holds.
     */
    @type.list("IRoot")
    built = [];

    /** @type {CjsAvatarLayer[]} The bake layers its part draws, in drawing order, each holding its textures by path. */
    layers = [];

    /** @type {Set<string>} The paths its built effects sample (`SetEffectTextures`), which a change of its layers keeps. */
    _effectTextures = new Set();

    /**
     * @type {boolean} The doll's last answer for what this slot draws (`CjsAvatarDoll._IsSlotGood`, asked once a frame
     *   in `CjsAvatarDoll.IsGood`): its geometry, the textures its built effects sample, and its built meshes' geometry
     *   and materials, a failed one counting as good. Its bake layers' textures are the composition's inputs, which the
     *   compositor waits for, so they are asked and do not decide it. False until first asked.
     */
    good = false;

    /**
     * @type {boolean} Whether the meshes it built are in the doll's model: joined as a build adds them
     *   (`CjsAvatarDoll.AddMeshes`) or an update is put in (`CommitUpdate`), and held out or put back by its last answer
     *   (`good`, `CjsAvatarDoll.UpdateDrawnSlots`). A pending slot's never are.
     */
    joined = false;

    /**
     * Whether its built effects sample a texture (`SetEffectTextures`): what it draws reads it.
     * @param {string} path The texture's res path.
     * @returns {boolean}
     */
    SamplesTexture(path)
    {
        return this._effectTextures.has(path);
    }

    /**
     * Holds a texture by its res path; the doll requests it when the slot is set. A path it already holds keeps its
     * entry, and the resource requested for it.
     * @param {string} path The texture's res path.
     * @returns {void}
     */
    SetTexture(path)
    {
        if (this.textures.has(path)) return;

        const entry = new CjsAvatarDollSlotResource();
        entry.path = path;
        this.textures.set(path, entry);
    }

    /**
     * Names textures on an effect by path, between Carbon's `StartUpdate` and `EndUpdate` as the SOF fills a new effect
     * (`EveSOF.cpp:796-885`), and keeps each path, by itself, as a texture the doll requests.
     * @param {Tr2Effect} effect The effect.
     * @param {Object<string, string>} textures Each texture parameter's res path, by parameter name.
     * @returns {void}
     */
    SetEffectTextures(effect, textures)
    {
        effect.StartUpdate();
        for (const name in textures)
        {
            effect.SetResourceTexture2D(name, textures[name]);
            this.SetTexture(textures[name]);
            this._effectTextures.add(textures[name]);
        }
        effect.EndUpdate();
    }

    /**
     * Keeps a part's bake layers, and every texture they read, by its path, as a texture the doll requests.
     * @param {CjsAvatarLayer[]} layers The layers, in drawing order.
     * @returns {void}
     */
    AddLayers(layers)
    {
        for (const layer of layers)
        {
            this.layers.push(layer);
            for (const path of CjsAvatarDollSlot.layerTextures(layer)) this.SetTexture(path);
        }
    }

    /**
     * Puts new bake layers in place of its own, keeping what it built: their textures are kept by path as `AddLayers`
     * keeps them, and the entry of each texture only the old layers read, and no built effect samples, is taken out.
     * The doll requests the new entries and drops its link to those taken out (`CjsAvatarDoll.SetSlotLayers`).
     * @param {CjsAvatarLayer[]} layers The new layers, in drawing order.
     * @returns {CjsAvatarDollSlotResource[]} The entries taken out.
     */
    ReplaceLayers(layers)
    {
        const old = this.layers;
        this.layers = [];
        this.AddLayers(layers);

        const read = new Set(layers.flatMap(layer => CjsAvatarDollSlot.layerTextures(layer))), removed = [];
        for (const layer of old)
        {
            for (const path of CjsAvatarDollSlot.layerTextures(layer))
            {
                if (read.has(path) || this._effectTextures.has(path) || !this.textures.has(path)) continue;
                removed.push(this.textures.get(path));
                this.textures.delete(path);
            }
        }
        return removed;
    }

    /**
     * Holds a geometry by its res path; the doll requests it on the route variant given when the slot is set.
     * @param {string} path The geometry's res path.
     * @param {string} [ex=""] The route variant (`CjsAvatarDollSlotResource.ex`): "raw" for a morph source.
     * @returns {void}
     */
    SetGeometry(path, ex = "")
    {
        const entry = new CjsAvatarDollSlotResource();
        entry.path = path;
        entry.ex = ex;
        this.geometry.set(path, entry);
    }

    /**
     * The res paths a layer reads: its textures by role, then its bake's.
     * @param {CjsAvatarLayer} layer The layer.
     * @returns {string[]}
     */
    static layerTextures(layer)
    {
        const paths = Object.values(layer.textures);
        if (layer.bake !== null) for (const name in layer.bake.textures) paths.push(layer.bake.textures[name]);
        return paths;
    }

}
