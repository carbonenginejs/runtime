import { meta } from "#schema";
import { Tr2IntSkinnedObject } from "../trinity/interior/Tr2IntSkinnedObject.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 */


/**
 * What was built for one character: a `Tr2IntSkinnedObject` in the interior scene, with Carbon's transform,
 * animation updater and visual model, plus the doll it shows and, while editing, the doll being built behind it.
 *
 * It holds members, hands each frame to its back doll and swaps a finished doll in. It never reads a definition,
 * holds no part rules and never loops over parts. The scene adds and updates it (`Tr2InteriorScene::AddDynamic`).
 *
 * Carbon calls the interior dynamic "the avatar" (`Tr2InteriorScene_Blue.cpp:452,458`). The swap follows
 * `Tr2SkinnedObject::SetLOD` (`Tr2SkinnedObject.cpp:792-805`) and lives here because `UpdateBones` is protected.
 * The dolls and the back-doll hand-off are ours (extensions register).
 */
@meta.define({
    name: "CjsAvatar",
    chainTo: Tr2IntSkinnedObject
})
export class CjsAvatar extends Tr2IntSkinnedObject
{

    /** @type {CjsAvatarDoll|null} The doll whose model is `visualModel`. */
    _front = null;

    /** @type {CjsAvatarDoll|null} The doll being built behind the front while editing, or null. */
    _back = null;

    /**
     * Shows a doll's model: writes it as `visualModel` and poses it the same frame, as `SetLOD` does.
     * Layer 5.
     * @cjs
     * @param {CjsAvatarDoll} doll The doll to show.
     * @returns {void}
     */
    SetFrontDoll(doll)
    {
    }

    /**
     * Gives the avatar a doll to build behind the front; its per-frame work runs from this avatar's update.
     * Layer 10.
     * @cjs
     * @param {CjsAvatarDoll} doll The back doll.
     * @returns {void}
     */
    SetBackDoll(doll)
    {
    }

    /**
     * Takes the back doll off, on leaving edit mode. Releasing its targets waits on the destruction walk.
     * Layer 10.
     * @cjs
     * @returns {CjsAvatarDoll|null} The doll removed.
     */
    RemoveBackDoll()
    {
        return null;
    }

    /**
     * Swaps the back doll in once it `IsGood`: its model becomes `visualModel`, the rig bindings reset, the bones
     * are posed the same frame, and the old front becomes the back.
     * Layer 10.
     * @cjs
     * @returns {boolean} True when a swap happened.
     */
    SwapDolls()
    {
        return false;
    }

    /**
     * The front doll.
     * @cjs
     * @returns {CjsAvatarDoll|null}
     */
    GetFrontDoll()
    {
        return this._front;
    }

    /**
     * The back doll.
     * @cjs
     * @returns {CjsAvatarDoll|null}
     */
    GetBackDoll()
    {
        return this._back;
    }

    /**
     * Keeps the back doll alive (`KeepAlive()`, since nothing draws it) and hands the frame to the dolls before
     * Carbon's update, which returns early while there is no skeleton (`Tr2SkinnedObject.cpp:70-73`).
     * Layer 5.
     * @adapted runs the dolls' per-frame work first
     * @param {number} time Scene time.
     * @returns {void}
     */
    PrePhysicsUpdate(time)
    {
        super.PrePhysicsUpdate(time);
    }

}
