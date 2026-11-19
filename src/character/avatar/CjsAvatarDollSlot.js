import { meta, type } from "#schema";
import { CjsAvatarDollSlotResource } from "./CjsAvatarDollSlotResource.js";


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

    /** @type {Array<*>} What the build class made from this slot's resources: meshes and effects. */
    @type.list("IRoot")
    built = [];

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
     * Names a geometry by its res path; the doll requests it when the slot is set.
     * @param {string} name The geometry's name.
     * @param {string} path Its res path.
     * @returns {void}
     */
    SetGeometry(name, path)
    {
        const entry = new CjsAvatarDollSlotResource();
        entry.path = path;
        this.geometry.set(name, entry);
    }

}
