import { meta } from "#schema";

/**
 * @typedef {import("../trinity/trinityCore/Tr2SkinnedModel.js").Tr2SkinnedModel} Tr2SkinnedModel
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
 * Modelled on: several `Tr2SkinnedModel`s on one skinned object, one shown as `visualModel` (`Tr2SkinnedObjectLod`,
 * `Tr2SkinnedObjectLOD.h:15-77`). Ours (extensions register).
 */
@meta.define("CjsAvatarDoll")
export class CjsAvatarDoll
{

    /** @type {Tr2SkinnedModel|null} The model this doll builds; an avatar shows it as `visualModel`. */
    model = null;

    /** @type {Map<string, *>} The composed targets, by target name from the part-type rules. */
    _targets = new Map();

    /** @type {Map<string, *>} Each part type's built state by part type name, with its texture and geometry paths. */
    _slots = new Map();

    /**
     * The built state in one part type's slot.
     * Layer 4.
     * @param {string} partType The part type's name.
     * @returns {*} The slot's contents, or null when empty.
     */
    GetSlot(partType)
    {
        return null;
    }

    /**
     * Puts built state into one part type's slot, releasing what was there.
     * Layer 4.
     * @param {string} partType The part type's name.
     * @param {*} built What the build class made.
     * @returns {void}
     */
    SetSlot(partType, built)
    {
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
     * Whether everything the doll holds is good: its model's meshes and every composed target.
     * Layer 4.
     * @returns {boolean}
     */
    IsGood()
    {
        return false;
    }

    /**
     * Keeps everything this doll holds alive while nothing draws it: `IsGood(this)` on what it owns itself, and
     * `KeepAlive()` on each child. The avatar calls it each frame on a doll it holds but doesn't show.
     * Layer 4.
     * @cjs Transient until the graph's keep-alive traversal exists; that walk will call this where a class has one.
     * @returns {void}
     */
    KeepAlive()
    {
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget: a resource this doll owns finished loading, good or failed. Marks the passes
     * that compose from it, or bakes the morphs again into reloaded geometry.
     * Layer 4.
     * @param {*} resource The resource.
     * @returns {void}
     */
    RebuildCachedData(resource)
    {
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget: a resource this doll owns is about to reload or has failed. Drops what the
     * doll derived from it.
     * Layer 4.
     * @param {*} resource The resource.
     * @returns {void}
     */
    ReleaseCachedData(resource)
    {
    }

    /**
     * resMan expired this doll's link to a resource: release what was derived from it and empty every slot holding it,
     * keeping the paths, so use requests it again.
     * Layer 4.
     * @cjs
     * @param {*} resource The resource.
     * @returns {void}
     */
    RemoveCachedData(resource)
    {
    }

}
