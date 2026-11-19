import { meta } from "#schema";
import * as CcpLog from "../../global/logging/ccpLog.js";
import { Tr2IntSkinnedObject } from "../trinity/interior/Tr2IntSkinnedObject.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarAnimationLayer} CjsAvatarAnimationLayer
 * @typedef {import("../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} BlueAsyncRes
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
 * updater too, which the avatar factory makes and hands it with the animation layer rows it sets up from
 * (`CjsAvatarFactory.SetupAnimation`, `SetAnimationLayers`).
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
     * The animation layer rows the avatar's updater is set up from (`SetAnimationLayers`), again after each rig build;
     * empty for none.
     * @type {CjsAvatarAnimationLayer[]}
     */
    _animationLayers = [];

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
     * Sets the avatar's animation updater up from the catalogue's layer rows (`CjsAvatarDataMgr.GetAnimationData`), and
     * again after each build of the updater's rig, as one of its notify targets (`Tr2GrannyAnimation::AddNotifyTarget`,
     * `Tr2GrannyAnimation.cpp:2389-2395`). `animationUpdater` must be the `Tr2GrannyAnimation` the avatar factory made,
     * each row's clips and base its secondary resources (`CjsAvatarFactory.SetupAnimation`).
     * @param {CjsAvatarAnimationLayer[]} layers The rows, the base layer's (`""`) included.
     * @returns {void}
     */
    SetAnimationLayers(layers)
    {
        this._animationLayers = layers;
        this.animationUpdater.AddNotifyTarget(this);
        this._SetupAnimationLayers();
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget (`BlueAsyncRes.h:24-28`), told by the updater once its rig is built again
     * (`Tr2GrannyAnimation.cpp:695-698, 838-841`). The cleanup before the rebuild stopped every clip (the layers'
     * sequencers are reset, `Tr2GrannyAnimationLayer.cpp:924`) and the rebuild set each named mask bone back to 0
     * (CE-170, `Tr2GrannyAnimationLayer.cpp:112-119`), so the avatar sets the layers up again as it did at build.
     * @param {BlueAsyncRes} resource The updater's skeleton.
     * @returns {void}
     */
    RebuildCachedData(resource)
    {
        this._SetupAnimationLayers();
    }

    /**
     * Carbon's IBlueAsyncResNotifyTarget (`BlueAsyncRes.h:24-28`), told by the updater as it cleans up its rig
     * (`Tr2GrannyAnimation.cpp:1883-1889`). The avatar derives nothing from the rig; `RebuildCachedData` sets the layers
     * up again.
     * @param {BlueAsyncRes} resource The updater's skeleton.
     * @returns {void}
     */
    ReleaseCachedData(resource)
    {
    }

    /**
     * Each row on its layer, through Carbon's doors (`Tr2GrannyAnimation.h:85-95`): the base layer's clip played with
     * `PlayAnimation`; a named layer added at its weight, its mask bones added (the rig is built, so each takes weight
     * 1, CE-170), its clip played; then the row's control parameter, and its authored additive base
     * (`SetLayerBaseAnimation`, ours). A clip or base that cannot be set is logged; the other layers play.
     * @returns {void}
     */
    _SetupAnimationLayers()
    {
        const updater = this.animationUpdater;
        for (const layer of this._animationLayers)
        {
            const clip = layer.clips.find(value => value.name === layer.clip);
            const name = updater.GetSecondaryAnimationName(clip.path, clip.index);

            // "" is the base layer: Carbon plays it with PlayAnimation; its layer doors find no layer of that name (cpp:305-319).
            let played;
            if (layer.layer === "") played = updater.PlayAnimation(name, true, layer.loopCount, 0, clip.speed, layer.clearWhenDone);
            else
            {
                updater.AddAnimationLayer(layer.layer, layer.weight);
                for (const bone of layer.bones) updater.AddAnimationLayerBone(layer.layer, bone);
                played = updater.PlayLayerAnimation(layer.layer, name, true, layer.loopCount, 0, clip.speed, layer.clearWhenDone);
            }
            if (!played) CcpLog.CCP_LOGERR("Avatar animation: layer '%s' could not play %s (%s)", layer.layer, clip.name, clip.path);

            if (layer.controlParamEnabled) updater.SetLayerControlParam(layer.layer, layer.controlParam);

            const base = layer.base;
            if (base !== null && !updater.SetLayerBaseAnimation(layer.layer, updater.GetSecondaryAnimationName(base.path, base.index), layer.baseControlParam))
            {
                CcpLog.CCP_LOGERR("Avatar animation: layer '%s' could not take its base %s (%s)", layer.layer, base.name, base.path);
            }
        }
    }

    /**
     * Keeps the back doll alive (`KeepAlive()`, since nothing draws it), hands the frame to each doll, then runs
     * Carbon's update (`Tr2SkinnedObject.cpp:60-80`).
     *
     * @adapted the dolls' work runs first: a building doll has no skeleton, where Carbon returns early (cpp:70-73)
     * @param {number} time Blue time in ticks.
     * @returns {void}
     */
    PrePhysicsUpdate(time)
    {
        if (this._back) this._back.KeepAlive();

        if (this._front) this._front.Update(time);
        if (this._back) this._back.Update(time);

        super.PrePhysicsUpdate(time);
    }

    /**
     * What graph `Destruct` does for the avatar: ends the dolls it holds, which drops their notify links, and its
     * animation updater, once the avatar is no longer one of its notify targets, which drops the updater's links to its
     * skeleton and clips. The avatar holds the only reference to the updater the factory hands it, and Carbon's
     * `m_animationUpdater` is a counted reference whose last holder ends it (`Tr2SkinnedObject.h:153`). The avatar is ours, so its teardown is `OnDestruct`, not a ported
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

        if (this.animationUpdater)
        {
            this.animationUpdater.RemoveNotifyTarget(this);
            this.animationUpdater.Destruct();
        }
        this.animationUpdater = null;
        this._animationLayers = [];
        return super.OnDestruct(options);
    }

}
