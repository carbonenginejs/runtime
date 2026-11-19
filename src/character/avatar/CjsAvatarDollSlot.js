import { meta, type } from "#schema";
import { CjsAvatarDollSlotResource } from "./CjsAvatarDollSlotResource.js";

/**
 * @typedef {import("./compose/CjsAvatarSources.js").CjsAvatarLayer} CjsAvatarLayer
 * @typedef {import("../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 */


/**
 * One part type's slot in a doll: the textures and geometry it holds, each by name with its res path, and what the
 * build class made from them. `built` holds no path of its own; the doll requests only what a slot keeps the path of.
 * Every member is typed, so `GetResources(doll)` reaches what a slot holds.
 *
 * Ours (extensions register): one shape for every part type, so the doll empties a slot in one loop.
 */
@meta.define("CjsAvatarDollSlot")
export class CjsAvatarDollSlot
{

    /** @type {Map<string, CjsAvatarDollSlotResource>} The textures, by name. */
    @type.map("CjsAvatarDollSlotResource")
    textures = new Map();

    /** @type {Map<string, CjsAvatarDollSlotResource>} The geometry, by name. */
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

    /**
     * Names a texture by its res path; the doll requests it when the slot is set.
     * @param {string} name The texture's name.
     * @param {string} path Its res path.
     * @returns {void}
     */
    SetTexture(name, path)
    {
        const entry = new CjsAvatarDollSlotResource();
        entry.path = path;
        this.textures.set(name, entry);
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
            this.SetTexture(textures[name], textures[name]);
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
            for (const role in layer.textures) this.SetTexture(layer.textures[role], layer.textures[role]);
            if (layer.bake !== null) for (const name in layer.bake.textures) this.SetTexture(layer.bake.textures[name], layer.bake.textures[name]);
        }
    }

    /**
     * Names a geometry by its res path; the doll requests it on the route variant given when the slot is set.
     * @param {string} name The geometry's name.
     * @param {string} path Its res path.
     * @param {string} [ex=""] The route variant (`CjsAvatarDollSlotResource.ex`): "raw" for a morph source.
     * @returns {void}
     */
    SetGeometry(name, path, ex = "")
    {
        const entry = new CjsAvatarDollSlotResource();
        entry.path = path;
        entry.ex = ex;
        this.geometry.set(name, entry);
    }

}
