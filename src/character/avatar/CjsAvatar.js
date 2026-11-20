import { meta, type } from "#schema";
import { blue } from "#blue";
import * as CcpLog from "../../global/logging/ccpLog.js";
import { Tr2IntSkinnedObject } from "../trinity/interior/Tr2IntSkinnedObject.js";
import "./CjsAvatarSculptOverlay.js";
import "./animation/CjsAvatarPoseModifier.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./CjsAvatarSculptOverlay.js").CjsAvatarSculptOverlay} CjsAvatarSculptOverlay
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarAnimationLayer} CjsAvatarAnimationLayer
 * @typedef {import("../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} BlueAsyncRes
 * @typedef {import("../trinity/trinityCore/Tr2GStateAnimation.js").Tr2GStateAnimation} Tr2GStateAnimation
 * @typedef {import("../trinity/trinityCore/Tr2GStateParameter.js").Tr2GStateParameter} Tr2GStateParameter
 * @typedef {import("./animation/CjsAvatarPoseModifier.js").CjsAvatarPoseModifier} CjsAvatarPoseModifier
 * @typedef {import("../../trinity/core/animation/ITr2PoseModifier.js").ITr2PoseModifier} ITr2PoseModifier
 * @typedef {import("../../trinity/core/ITr2Updateable.js").ITr2Updateable} ITr2Updateable
 */

/**
 * A named layer whose weight a graph parameter gives (`SetAnimationLayers`): the layer's name, the graph instance that
 * holds the parameter, and the parameter object.
 * @typedef {{ layer: string, animation: Tr2GStateAnimation, parameter: Tr2GStateParameter }} CjsAvatarLayerParameter
 */


/**
 * What was built for one character: a `Tr2IntSkinnedObject` in the interior scene, with Carbon's transform,
 * animation updater and visual model, plus the doll it shows and, while editing, the doll being built behind it.
 *
 * It holds members, hands each frame to its dolls and swaps a finished doll in. It never reads a definition, holds no
 * part rules and never loops over parts. The scene adds and updates it (`Tr2InteriorScene::AddDynamic`, `Update`), and
 * its visibility query asks it for its model (`SetLOD`), where a back doll that is good and composed is swapped in and
 * the doll it replaced ends.
 *
 * Carbon calls the interior dynamic "the avatar" (`Tr2InteriorScene_Blue.cpp:452,458`). The swap follows
 * `Tr2SkinnedObject::SetLOD` (`Tr2SkinnedObject.cpp:792-805`) and lives here because `UpdateBones` is protected.
 * Like `SetLOD`, it writes `visualModel` directly and does not notify, so the LOD helper never hears of a doll's
 * model (characters don't use LOD). The animation updater stays: the swap's rebind (`skinningMatrixCount` 0, then
 * `UpdateBones`) binds the new model to its rig (`Tr2SkinnedObject.cpp:145-152, 195-213`). The dolls and the back-doll
 * hand-off are ours (extensions register).
 *
 * The avatar owns the dolls it holds: they are handed to it, and `RemoveBackDoll` hands one back. It owns its animation
 * updater too, which the avatar factory makes and hands it with the animation layer rows it sets up from
 * (`CjsAvatarFactory.SetupAnimation`, `SetAnimationLayers`), its graph instances (`gStateAnimations`), whose parameters
 * give the paired layers their weights each frame (`PrePhysicsUpdate`), and the sculpt zone highlight the controller
 * hands it (`SetSculptOverlay`), which it shows on the front doll and hides before the front doll changes (`SwapDolls`).
 * Holding the graph instances and applying a parameter to a layer weight are ours (extensions register).
 *
 * A host's plugins reach the avatar through two lists it does not own: the pose producers its pose modifier runs
 * (`poseModifier`, filled by `AddPoseModifier` in pose order), and the updateables it steps each frame
 * (`RegisterUpdateable`). A plugin implements Carbon's `ITr2PoseModifier`, `ITr2Updateable` or both, adds itself
 * and removes itself; the avatar empties both lists when it ends. Holding the pose modifier and stepping updateables
 * are ours (extensions register).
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
     * Each row's clip and base animation names, resolved once when the layers are set (`SetAnimationLayers`), and
     * played again after each rig build. The updater names a secondary's clips only once the resource has loaded, so it
     * answers "" while one reloads (`GetSecondaryAnimationName`, which asks the reloading resource as Carbon's does,
     * `Tr2GrannyAnimation.cpp:1288-1297`), while a play by name made then queues until the clip loads (cpp:1482-1495).
     * @type {Array<{ clip: string, base: string }>}
     */
    _animationNames = [];

    /**
     * The animation's graph instances, one per graph the layer rows name, each holding its graph's parameter objects
     * (`CjsAvatarFactory.SetupAnimation`), in the order the rows first name them; empty for none. A described member,
     * so a walk over the avatar reaches the parameters a curve set binds. A host that drives a graph's layers itself
     * sets that instance's `animationEnabled` to false.
     * @type {Tr2GStateAnimation[]}
     */
    @type.list("Tr2GStateAnimation")
    gStateAnimations = [];

    /**
     * Each named layer whose row names a parameter, with that parameter's object, found once when the layers are set
     * (`SetAnimationLayers`); `PrePhysicsUpdate` gives the layer the parameter's value as its weight.
     * @type {CjsAvatarLayerParameter[]}
     */
    _layerParameters = [];

    /**
     * The pose modifier that runs the host's pose producers on the updater's sampled pose, which the avatar factory
     * makes (`CjsAvatarFactory.SetupAnimation`) and the avatar ends; null before. It becomes the updater's modifier at
     * the first producer (`AddPoseModifier`) and stays hooked until the avatar ends, so an avatar that never had one
     * samples as an updater with no modifier does. A described member, so a walk over the avatar reaches it.
     * @type {CjsAvatarPoseModifier|null}
     */
    @type.object.ref("CjsAvatarPoseModifier")
    poseModifier = null;

    /**
     * The updateables the avatar steps each frame, in the order they were registered (`RegisterUpdateable`); the
     * avatar does not own them. Carbon's `Tr2TimelineController::m_updateables` (`Tr2TimelineController.h:104`).
     * @type {ITr2Updateable[]}
     */
    _updateables = [];

    /**
     * The sculpt zone highlight, shown on the front doll (`ShowSculptZone`), which the controller hands the avatar
     * (`SetSculptOverlay`); null for none. A described member, so a walk over the avatar reaches its effects.
     * @type {CjsAvatarSculptOverlay|null}
     */
    @type.object.ref("CjsAvatarSculptOverlay")
    _sculptOverlay = null;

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
     * Gives the avatar a doll to build behind the front; its per-frame work runs from this avatar's update, the avatar
     * keeps it alive while nothing draws it, and shows it once it is good and composed (`SetLOD`). A back doll already
     * held ends (`Destruct`): the latest edit wins.
     * @param {CjsAvatarDoll} doll The back doll.
     * @returns {void}
     */
    SetBackDoll(doll)
    {
        if (this._back !== null && this._back !== doll) this._back.Destruct();
        this._back = doll;
    }

    /**
     * Takes the back doll off and hands it to the caller, who ends it.
     * @returns {CjsAvatarDoll|null} The doll removed.
     */
    RemoveBackDoll()
    {
        const doll = this._back;
        this._back = null;
        return doll;
    }

    /**
     * Swaps the back doll in once it `IsGood` and `IsComposed`, so no frame draws a target its jobs have not drawn yet:
     * the sculpt zone highlight leaves the old front first (`HideSculptZone`), as its copies are that doll's areas; then
     * the back doll is shown as the front (`SetFrontDoll`, `SetLOD`'s three lines), and the old front becomes the back.
     * @returns {boolean} True when a swap happened.
     */
    SwapDolls()
    {
        const back = this._back;
        if (back === null || !back.IsGood() || !back.IsComposed()) return false;

        this.HideSculptZone();
        this._back = this._front;
        this.SetFrontDoll(back);
        return true;
    }

    /**
     * Carbon's LOD choice, which the interior scene's visibility query asks of each dynamic before it culls
     * (`Tr2InteriorScene.cpp:521-548`): here the back doll, once it is good and composed, is swapped in (`SwapDolls`,
     * which poses its model at once, as `Tr2SkinnedObject.cpp:795-805`), and the doll it replaced ends.
     *
     * @adapted the model comes from the back doll, not the LOD helper; the replaced doll ends, as nothing shows it again
     * @param {import("../../trinity/core/view/TriFrustum.js").TriFrustum|null} frustum The view frustum.
     * @returns {void}
     */
    SetLOD(frustum)
    {
        if (!frustum) return;
        if (this.SwapDolls()) this.RemoveBackDoll().Destruct();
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
     * Gives the avatar its sculpt zone highlight (`CjsAvatarFactory.CreateSculptOverlay`), which it keeps alive each
     * frame, hides before its front doll changes and ends with it. One already held ends, hidden.
     * @param {CjsAvatarSculptOverlay} overlay The highlight.
     * @returns {void}
     */
    SetSculptOverlay(overlay)
    {
        if (this._sculptOverlay !== null && this._sculptOverlay !== overlay) this._sculptOverlay.Destruct();
        this._sculptOverlay = overlay;
    }

    /**
     * Shows one sculpt zone of a region of the front doll, pressed at a point (`CjsAvatarSculptOverlay.Show`, which
     * hides the zone shown before).
     * @param {string} region The region's name, as the generic's `sculptZoneMaps` name it.
     * @param {number} zone The zone's value (`CjsAvatarDataMgr.GetSculptZoneData`).
     * @param {ArrayLike<number>} position The pressed point, in world space.
     * @returns {boolean} False, and nothing shown, while the region's effect is not good.
     */
    ShowSculptZone(region, zone, position)
    {
        return this._sculptOverlay.Show(this._front, region, zone, position);
    }

    /**
     * Hides the sculpt zone shown, if any (`CjsAvatarSculptOverlay.Hide`). An avatar with no highlight has none shown.
     * @returns {void}
     */
    HideSculptZone()
    {
        if (this._sculptOverlay !== null) this._sculptOverlay.Hide();
    }

    /**
     * Sets the avatar's animation updater up from the catalogue's layer rows (`CjsAvatarDataMgr.GetAnimationData`), and
     * again after each build of the updater's rig, as one of its notify targets (`Tr2GrannyAnimation::AddNotifyTarget`,
     * `Tr2GrannyAnimation.cpp:2389-2395`). `animationUpdater` must be the `Tr2GrannyAnimation` the avatar factory made,
     * each row's clips and base its secondary resources (`CjsAvatarFactory.SetupAnimation`), loaded, so the updater
     * names each row's clip and base now (`_animationNames`).
     *
     * Each row that names a parameter is paired once with that parameter's object (`_layerParameters`): the graph
     * instance whose `gStateResPath` is the row's graph, then the first of its `parameters` whose node name and name
     * are the row's `parameters` and `amount`, as Carbon's own lookup matches them (`GetParameterObjectByName`,
     * `Tr2GStateAnimation.cpp:118-128`, private there, so this reads the exposed `parameters` list). The graph
     * instances must be held first (`gStateAnimations`).
     * @param {CjsAvatarAnimationLayer[]} layers The rows, the base layer's (`""`) included.
     * @returns {void}
     */
    SetAnimationLayers(layers)
    {
        const updater = this.animationUpdater;
        this._animationLayers = layers;
        this._animationNames = layers.map(layer =>
        {
            const clip = layer.clips.find(value => value.name === layer.clip), base = layer.base;
            return {
                clip: updater.GetSecondaryAnimationName(clip.path, clip.index),
                base: base === null ? "" : updater.GetSecondaryAnimationName(base.path, base.index)
            };
        });

        this._layerParameters = [];
        for (const layer of layers)
        {
            if (layer.parameters === "") continue;
            const animation = this.gStateAnimations.find(value => value.gStateResPath === layer.graph);
            const parameter = animation.parameters.find(value => value.GetNodeName() === layer.parameters && value.GetName() === layer.amount);
            this._layerParameters.push({ layer: layer.layer, animation, parameter });
        }

        updater.AddNotifyTarget(this);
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
     * `PlayAnimation`; a named layer added at its weight (once: Carbon's door keeps a layer it has), its mask bones
     * removed and added again, so the layer lists each once (the rig is built, so each takes weight 1, CE-170), its clip
     * played; then the row's control parameter, and its authored additive base
     * (`SetLayerBaseAnimation`, ours). Each clip and base is played by the name resolved when the layers were set
     * (`_animationNames`), so a setup while a secondary reloads queues its clip by name. A clip that cannot be played
     * is logged, and so is a base whose layer is missing, the one case the base door refuses; the other layers play.
     * @returns {void}
     */
    _SetupAnimationLayers()
    {
        const updater = this.animationUpdater;
        for (let i = 0; i < this._animationLayers.length; i++)
        {
            const layer = this._animationLayers[i], names = this._animationNames[i];
            const clip = layer.clips.find(value => value.name === layer.clip), name = names.clip;

            // "" is the base layer: Carbon plays it with PlayAnimation; its layer doors find no layer of that name (cpp:305-319).
            let played;
            if (layer.layer === "") played = updater.PlayAnimation(name, true, layer.loopCount, 0, clip.speed, layer.clearWhenDone);
            else
            {
                updater.AddAnimationLayer(layer.layer, layer.weight);
                // A setup after a rig rebuild finds the layer holding its bones: Carbon's AddBone appends a name again,
                // and RemoveBone erases every copy of one (`Tr2GrannyAnimationLayer.cpp:929-1069`), so each goes first.
                for (const bone of layer.bones)
                {
                    updater.RemoveAnimationLayerBone(layer.layer, bone);
                    updater.AddAnimationLayerBone(layer.layer, bone);
                }
                played = updater.PlayLayerAnimation(layer.layer, name, true, layer.loopCount, 0, clip.speed, layer.clearWhenDone);
            }
            if (!played) CcpLog.CCP_LOGERR("Avatar animation: layer '%s' could not play %s (%s)", layer.layer, clip.name, clip.path);

            if (layer.controlParamEnabled) updater.SetLayerControlParam(layer.layer, layer.controlParam);

            const base = layer.base;
            if (base !== null && !updater.SetLayerBaseAnimation(layer.layer, names.base, layer.baseControlParam))
            {
                CcpLog.CCP_LOGERR("Avatar animation: layer '%s' could not take its base %s (%s)", layer.layer, base.name, base.path);
            }
        }
    }

    /**
     * Adds a pose producer to the pose modifier's list, once, at its pose order (`CjsAvatarPoseModifier.AddProducer`),
     * and hooks the pose modifier into the avatar's updater (`CjsAvatarPoseModifier.InitializeAnimation`, nothing when
     * it is hooked already). The producer runs on the sampled pose each update, after the producers of a lower order and
     * those of the same order added before it, so the order never depends on when a producer joined. The modifier stays
     * hooked after its producers leave, as a turret keeps its modifier while it lives (`EveChildTurret.cpp:32-37,
     * 714-730`), so the updater keeps restoring the sampled pose and a bone a producer wrote does not keep its last
     * value. The avatar does not own the producer: it removes itself (`RemovePoseModifier`) before it ends. Not called
     * from inside a producer's `ModifyPose`: the list is walked in place (as `Tr2TimelineController.cpp:231-234`'s).
     *
     * Ours (extensions register, the avatar's plugin doors): Carbon's updater holds one modifier
     * (`Tr2GrannyAnimation.h:99-102`) and Carbon has no door that adds to a list of them; the add-once check is
     * `Tr2TimelineController::RegisterUpdateable`'s (`Tr2TimelineController.cpp:288-294`).
     * Carbon's updater holds one modifier, so the order among several producers is ours: a number each producer carries.
     * @param {ITr2PoseModifier} modifier The producer.
     * @param {number} [order=0] Its pose order: lower runs first; the same order runs in the order added.
     * @returns {void}
     */
    AddPoseModifier(modifier, order = 0)
    {
        if (!this.poseModifier.AddProducer(modifier, order)) return;

        this.poseModifier.InitializeAnimation(this.animationUpdater);
    }

    /**
     * Removes a pose producer from the pose modifier's list; the pose modifier stays hooked (`AddPoseModifier`). A
     * producer the list does not hold, or a removal after the avatar ended (no pose modifier), changes nothing. Not
     * called from inside a producer's `ModifyPose`.
     *
     * Ours (extensions register, the avatar's plugin doors); the removal is
     * `Tr2TimelineController::UnRegisterUpdateable`'s (`Tr2TimelineController.cpp:297-303`).
     * @param {ITr2PoseModifier} modifier The producer.
     * @returns {void}
     */
    RemovePoseModifier(modifier)
    {
        if (this.poseModifier === null) return;

        this.poseModifier.RemoveProducer(modifier);
    }

    /**
     * Adds an updateable to the end of the list the avatar steps each frame (`PrePhysicsUpdate`), once. The avatar does
     * not own it: the updateable unregisters itself before it ends. Not called from inside an updateable's `Update`: the
     * list is walked in place (as `Tr2TimelineController.cpp:231-234`'s).
     *
     * Carbon's `Tr2TimelineController::RegisterUpdateable` (`Tr2TimelineController.cpp:288-294`), whose list keeps
     * the registration order; the door is `ITr2Controller`'s (`ITr2Controller.h:67`). On the avatar it is ours
     * (extensions register, the avatar's plugin doors).
     * @param {ITr2Updateable} updateable The updateable.
     * @returns {void}
     */
    RegisterUpdateable(updateable)
    {
        if (!this._updateables.includes(updateable)) this._updateables.push(updateable);
    }

    /**
     * Removes an updateable from the list the avatar steps; one the list does not hold changes nothing. Not called from
     * inside an updateable's `Update`.
     *
     * Carbon's `Tr2TimelineController::UnRegisterUpdateable` (`Tr2TimelineController.cpp:297-303`; `ITr2Controller.h:69`).
     * @param {ITr2Updateable} updateable The updateable.
     * @returns {void}
     */
    UnRegisterUpdateable(updateable)
    {
        const index = this._updateables.indexOf(updateable);
        if (index >= 0) this._updateables.splice(index, 1);
    }

    /**
     * Sets the value of the graph parameter a layer's weight is, by its parameters node and name (`Controls`,
     * `EmotionsAmount`): the `value` of that `Tr2GStateParameter` (`SetValue`), which `PrePhysicsUpdate` gives the layer
     * as its weight. Each layer's parameter is its own, so setting one leaves the others as they are. It does not write
     * the graph's own parameter set (`Tr2GStateAnimation.SetParameter`, `RequestParameterByName`), the other of
     * Carbon's two stores, which moves no layer weight here.
     *
     * Ours (extensions register: graph parameters give layer weights): Carbon finds a parameter object by its node and
     * name (`Tr2GStateAnimation::GetParameterObjectByName`, `Tr2GStateAnimation.cpp:118-128`, private) and sets it
     * (`Tr2GStateParameter::SetValue`, `Tr2GStateParameter.cpp:69-72`); this finds it among the parameters the layer
     * rows were paired with (`SetAnimationLayers`), so a node name two graphs share finds the layer's own.
     * @param {string} nodeName The parameters node's name.
     * @param {string} name The parameter's name.
     * @param {number} value The value.
     * @returns {void}
     * @throws {Error} For a node and name no layer's weight is.
     */
    SetParameterObjectValue(nodeName, name, value)
    {
        this._GetLayerParameter(nodeName, name).SetValue(value);
    }

    /**
     * The value of the graph parameter a layer's weight is, by its parameters node and name
     * (`SetParameterObjectValue`; `Tr2GStateParameter::GetValue`, `Tr2GStateParameter.cpp:34-37`).
     * @param {string} nodeName The parameters node's name.
     * @param {string} name The parameter's name.
     * @returns {number}
     * @throws {Error} For a node and name no layer's weight is.
     */
    GetParameterObjectValue(nodeName, name)
    {
        return this._GetLayerParameter(nodeName, name).GetValue();
    }

    /**
     * The parameter object paired with a layer (`_layerParameters`) by its parameters node and name: the first, in the
     * layer rows' order, as Carbon's lookup returns the first in its list (`Tr2GStateAnimation.cpp:118-128`).
     * @param {string} nodeName The parameters node's name.
     * @param {string} name The parameter's name.
     * @returns {Tr2GStateParameter}
     * @throws {Error} For a node and name no layer's weight is.
     */
    _GetLayerParameter(nodeName, name)
    {
        for (let i = 0; i < this._layerParameters.length; i++)
        {
            const parameter = this._layerParameters[i].parameter;
            if (parameter.GetNodeName() === nodeName && parameter.GetName() === name) return parameter;
        }
        throw new Error("Avatar animation: no layer's weight is the parameter " + nodeName + "/" + name);
    }

    /**
     * Keeps the back doll and the sculpt zone highlight alive (`KeepAlive()`, since nothing may draw them), hands the
     * frame to each doll, steps each registered updateable (`Update(realTime, simTime)`: the wall clock, as
     * `Tr2Controller.cpp:244` reads it, and the scene's time), so a parameter value one writes is a layer
     * weight this update, runs each graph instance's `PrePhysicsAnimation` with the avatar's transform, gives each
     * paired layer its parameter's value as its weight (`SetLayerWeight`, unclamped) while that parameter's graph
     * instance has `animationEnabled`, then runs Carbon's update (`Tr2SkinnedObject.cpp:60-80`), which samples the layers
     * and runs the pose modifier. A value a curve set writes in `PostPhysicsUpdate` is a weight from the next update.
     *
     * @adapted the dolls' work runs first: a building doll has no skeleton, where Carbon returns early (cpp:70-73)
     * @adapted the registered updateables are stepped here, after the dolls and before the graph instances, as the avatar's (extensions register: the avatar's plugin doors); Carbon steps them in a controller's update (Tr2Controller.cpp:244, 257-268)
     * @adapted an updateable's simTime is the scene time the avatar is handed, which its layers and graph instances run on, where a controller reads BeOS's frame time (Tr2Controller.cpp:261)
     * @adapted the graph instances run and set the layer weights here, before the update period and skeleton tests, as the avatar's (extensions register: graph parameters give layer weights); Carbon runs a Tr2GStateAnimation as the object's one updater (cpp:75-78) and no Carbon code sets a layer weight from a parameter
     * @param {number} time Blue time in ticks.
     * @returns {void}
     */
    PrePhysicsUpdate(time)
    {
        if (this._back) this._back.KeepAlive();
        if (this._sculptOverlay) this._sculptOverlay.KeepAlive();

        if (this._front) this._front.Update(time);
        if (this._back) this._back.Update(time);

        const updateables = this._updateables;
        if (updateables.length > 0)
        {
            const realTime = blue.os.GetActualTime();
            for (let i = 0; i < updateables.length; i++) updateables[i].Update(realTime, time);
        }

        for (let i = 0; i < this.gStateAnimations.length; i++) this.gStateAnimations[i].PrePhysicsAnimation(time, this.transform);

        for (let i = 0; i < this._layerParameters.length; i++)
        {
            const { layer, animation, parameter } = this._layerParameters[i];
            if (animation.animationEnabled) this.animationUpdater.SetLayerWeight(layer, parameter.value);
        }

        super.PrePhysicsUpdate(time);
    }

    /**
     * What graph `Destruct` does for the avatar: ends its sculpt zone highlight, which takes its copies off the front
     * doll first, then the dolls it holds, which drops their notify links; empties its updateables and its pose
     * modifier's producers, which are the plugins' and are not ended, and ends the pose modifier, which unhooks it
     * from the updater (`CjsAvatarPoseModifier.OnDestruct`); then its animation updater, once the avatar is
     * no longer one of its notify targets, which drops the updater's links to its skeleton and clips, and its graph
     * instances. The avatar holds the only reference to the updater and the graph instances the factory hands it, and Carbon's
     * `m_animationUpdater` is a counted reference whose last holder ends it (`Tr2SkinnedObject.h:153`). The avatar is ours, so its teardown is `OnDestruct`, not a ported
     * `_Destructor` (source-style.md § Teardown hooks).
     * @param {object} [options] The graph's destruct options, handed on.
     * @returns {boolean} The base's answer.
     */
    OnDestruct(options)
    {
        if (this._sculptOverlay) this._sculptOverlay.Destruct();
        this._sculptOverlay = null;

        if (this._back) this._back.Destruct();
        if (this._front) this._front.Destruct();
        this._back = null;
        this._front = null;

        // The plugins are not the avatar's: both lists are emptied, and the pose modifier ends, unhooked.
        this._updateables = [];
        if (this.poseModifier) this.poseModifier.Destruct();
        this.poseModifier = null;

        if (this.animationUpdater)
        {
            this.animationUpdater.RemoveNotifyTarget(this);
            this.animationUpdater.Destruct();
        }
        this.animationUpdater = null;
        this._animationLayers = [];
        this._animationNames = [];

        for (const animation of this.gStateAnimations) animation.Destruct();
        this.gStateAnimations = [];
        this._layerParameters = [];
        return super.OnDestruct(options);
    }

}
