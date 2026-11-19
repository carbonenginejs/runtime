import { meta } from "#schema";
import { Tr2IntSkinnedObject } from "../trinity/interior/Tr2IntSkinnedObject.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 */


/**
 * What was built for one character: a `Tr2IntSkinnedObject` in the interior scene, with Carbon's transform,
 * animation updater and visual model, plus the doll it shows and, while editing, the doll being built behind it.
 *
 * It holds members, hands each frame to its dolls and swaps a finished doll in. It never reads a definition, holds no
 * part rules and never loops over parts. The scene adds and updates it (`Tr2InteriorScene::AddDynamic`, `Update`).
 *
 * Carbon calls the interior dynamic "the avatar" (`Tr2InteriorScene_Blue.cpp:452,458`). The swap follows
 * `Tr2SkinnedObject::SetLOD` (`Tr2SkinnedObject.cpp:792-805`) and lives here because `UpdateBones` is protected.
 * Like `SetLOD`, it writes `visualModel` directly and does not notify, so the LOD helper never hears of a doll's
 * model (characters don't use LOD). The dolls and the back-doll hand-off are ours (extensions register).
 *
 * The avatar owns the dolls it holds: they are handed to it, and `RemoveBackDoll` hands one back. It owns its animation
 * updater too, which the avatar factory sets up and hands it (`CjsAvatarFactory.SetupAnimation`).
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
     * Each named animation layer's mask bones, which the avatar adds to its updater again after the updater's rig is
     * built again (`SetAnimationLayerBones`); empty for none.
     * @type {Array<{ layer: string, bones: string[] }>}
     */
    _animationLayerBones = [];

    /** Whether the updater's rig was built when the avatar's last update began. */
    _animationRigBuilt = false;

    /**
     * Shows a doll's model: writes it as `visualModel` and poses it the same frame, as `SetLOD` does
     * (`Tr2SkinnedObject.cpp:792-805`): a changed model invalidates the rig bindings, and the bones are posed now so
     * no frame draws the model in its rest pose.
     *
     * @adapted the model comes from a doll, not the LOD helper; a doll with no model yet shows none
     * @param {CjsAvatarDoll} doll The doll to show.
     * @returns {void}
     */
    SetFrontDoll(doll)
    {
        this._front = doll;

        if (doll.model !== this.visualModel)
        {
            this.visualModel = doll.model;
            this.skinningMatrixCount = 0;
            this.UpdateBones(this._lastUpdateTime, null);
        }
    }

    /**
     * Gives the avatar a doll to build behind the front; its per-frame work runs from this avatar's update, and the
     * avatar keeps it alive while nothing draws it.
     * @param {CjsAvatarDoll} doll The back doll.
     * @returns {void}
     */
    SetBackDoll(doll)
    {
        this._back = doll;
    }

    /**
     * Takes the back doll off, on leaving edit mode, and hands it to the caller. Releasing its targets waits on the
     * destruction walk.
     * @returns {CjsAvatarDoll|null} The doll removed.
     */
    RemoveBackDoll()
    {
        const doll = this._back;
        this._back = null;
        return doll;
    }

    /**
     * Swaps the back doll in once it `IsGood`: its model becomes `visualModel`, the rig bindings reset and the bones
     * are posed the same frame, as `SetLOD` does (`Tr2SkinnedObject.cpp:792-805`); the old front becomes the back.
     *
     * @adapted the model comes from a doll, not the LOD helper
     * @returns {boolean} True when a swap happened.
     */
    SwapDolls()
    {
        const back = this._back;
        if (back === null || !back.IsGood()) return false;

        this._back = this._front;
        this._front = back;

        if (back.model !== this.visualModel)
        {
            this.visualModel = back.model;
            this.skinningMatrixCount = 0;
            this.UpdateBones(this._lastUpdateTime, null);
        }
        return true;
    }

    /**
     * The front doll.
     * @returns {CjsAvatarDoll|null}
     */
    GetFrontDoll()
    {
        return this._front;
    }

    /**
     * The back doll.
     * @returns {CjsAvatarDoll|null}
     */
    GetBackDoll()
    {
        return this._back;
    }

    /**
     * Gives the avatar the mask bones of its updater's named animation layers, which the avatar factory has added
     * (`Tr2GrannyAnimation.AddAnimationLayerBone`). The updater must be a `Tr2GrannyAnimation`, already `animationUpdater`.
     * Each time the updater's rig is built again (its skeleton reloaded), the rebuild sets every named bone back to
     * the layer's default weight, 0 (CE-170, `Tr2GrannyAnimationLayer.cpp:112-119`), so the avatar adds the bones
     * again at its next update, before the updater samples.
     *
     * Carbon tells an updater's notify targets after each rig build (`Tr2GrannyAnimation::AddNotifyTarget`,
     * `Tr2GrannyAnimation.cpp:694-698, 837-841, 2389-2400`), which this port's `Tr2GrannyAnimation` does not have yet;
     * the avatar compares the rig's built state between its updates instead, as `Tr2SkinnedObject::UpdateBones`
     * compares its bone count to find a changed rig (`Tr2SkinnedObject.cpp:147-155`).
     * @param {Array<{ layer: string, bones: string[] }>} layerBones Each named layer's mask bones.
     * @returns {void}
     */
    SetAnimationLayerBones(layerBones)
    {
        this._animationLayerBones = layerBones;
        this._animationRigBuilt = this.animationUpdater.IsInitialized();
    }

    /**
     * Keeps the back doll alive (`KeepAlive()`, since nothing draws it), hands the frame to each doll, adds the
     * animation layers' mask bones again when the updater's rig was built since the last update
     * (`SetAnimationLayerBones`), then runs Carbon's update (`Tr2SkinnedObject.cpp:60-80`).
     *
     * @adapted the dolls' work runs first: a building doll has no skeleton, where Carbon returns early (cpp:70-73)
     * @adapted the mask bones go back on a rebuilt rig here, where Carbon's updater would tell a notify target
     *   (Tr2GrannyAnimation.cpp:837-841); a rig released and built again between two updates is not seen
     * @param {number} time Blue time in ticks.
     * @returns {void}
     */
    PrePhysicsUpdate(time)
    {
        if (this._back) this._back.KeepAlive();

        if (this._front) this._front.Update(time);
        if (this._back) this._back.Update(time);

        if (this._animationLayerBones.length > 0)
        {
            const built = this.animationUpdater.IsInitialized();
            if (built && !this._animationRigBuilt) this._AddAnimationLayerBones();
            this._animationRigBuilt = built;
        }

        super.PrePhysicsUpdate(time);
    }

    /**
     * Adds each named animation layer's mask bones to the updater (`Tr2GrannyAnimation.AddAnimationLayerBone`).
     * @returns {void}
     */
    _AddAnimationLayerBones()
    {
        for (const { layer, bones } of this._animationLayerBones)
        {
            for (const bone of bones) this.animationUpdater.AddAnimationLayerBone(layer, bone);
        }
    }

    /**
     * What graph `Destruct` does for the avatar: ends the dolls it holds, which drops their notify links, and its
     * animation updater, which drops the updater's links to its skeleton and clips. The avatar holds the only
     * reference to the updater the factory hands it, and Carbon's `m_animationUpdater` is a counted reference whose
     * last holder ends it (`Tr2SkinnedObject.h:153`). The avatar is ours, so its teardown is `OnDestruct`, not a ported
     * `_Destructor` (source-style.md § Teardown hooks).
     * @param {object} [options] The graph's destruct options, handed on.
     * @returns {boolean} The base's answer.
     */
    OnDestruct(options)
    {
        if (this._back) this._back.Destruct();
        if (this._front) this._front.Destruct();
        this._back = null;
        this._front = null;

        if (this.animationUpdater) this.animationUpdater.Destruct();
        this.animationUpdater = null;
        this._animationLayerBones = [];
        return super.OnDestruct(options);
    }

}
