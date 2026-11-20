import { meta } from "#schema";
import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { ITr2PoseModifier } from "../../../trinity/core/animation/ITr2PoseModifier.js";

/**
 * @typedef {import("../../../trinity/core/animation/Tr2GrannyAnimation.js").Tr2GrannyAnimation} Tr2GrannyAnimation
 */


/**
 * The one pose modifier a character's animation updater holds: it runs the producers it is handed, in their pose order,
 * on the same pose. Each producer modifies the pose in place, so each sees what the one before it wrote.
 *
 * Carbon's `Tr2GrannyAnimation` holds one non-owning modifier (`Tr2GrannyAnimation.h:99-102, 230`) and calls it after
 * the layers and the aiming bone, before the bone offsets (`Tr2GrannyAnimation.cpp:1731-1735`). A character has
 * several producers (face, leg IK, breast motion, face tracking), so this class takes the slot and runs them. A
 * producer implements `ITr2PoseModifier`: its `ModifyPose(skeleton, pose)` takes the arguments the updater passes.
 *
 * The order is data, not history: each producer joins with a pose order (`AddProducer`), the list stays sorted by it,
 * and producers of the same order run in the order they joined. So a producer that leaves and joins again takes the
 * same place among the others. It hooks into an updater and unhooks as the turret does, and unhooks when it is
 * destructed. An avatar holds one and hooks it at its first producer (`CjsAvatar.AddPoseModifier`).
 *
 * Modelled on: EveChildTurret (trinity/trinity/Eve/SpaceObject/Children/EveChildTurret.cpp:714-730)
 * The turret is Carbon's one pose modifier: it hooks itself into its updater, and its destructor unhooks it if it is
 * still the updater's modifier (`EveChildTurret.cpp:32-37`). Chaining is ours (extensions register, "Pose-modifier
 * chaining").
 */
@meta.define({
    name: "CjsAvatarPoseModifier",
    inherit: [ ITr2PoseModifier ],
    capabilities: [ "destruct" ]
})
export class CjsAvatarPoseModifier
{

    /**
     * @type {ITr2PoseModifier[]} The producers, in the order they run: by pose order, then by when they joined. Filled
     *   through `AddProducer` and `RemoveProducer`; the chain does not own the producers.
     */
    producers = [];

    /**
     * @type {Map<ITr2PoseModifier, number>} Each producer's pose order (`AddProducer`).
     */
    _orders = new Map();

    /**
     * @type {Tr2GrannyAnimation|null} The updater this modifier last hooked into, to unhook on a swap or destruct.
     *   Carbon's turret member `m_hookedUpdater` (`EveChildTurret.h:114-115`).
     */
    _hookedUpdater = null;

    /**
     * Hooks this modifier into an updater, or into none: unhooks it from the updater it hooked before, if it is still
     * that updater's modifier, then sets it on the new one, if one is given. Nothing happens when the updater is the
     * one already hooked.
     *
     * The turret's lines (`EveChildTurret.cpp:722-729`). The turret hooks its own `m_animationUpdater`; the chain has
     * none, so the updater's owner hands it, and hands null to unhook it while it has no producers.
     * @param {Tr2GrannyAnimation|null} animationUpdater The updater to run in, or null for none.
     * @returns {void}
     */
    InitializeAnimation(animationUpdater)
    {
        if (this._hookedUpdater === animationUpdater) return;

        if (this._hookedUpdater && this._hookedUpdater.GetPoseModifier() === this)
        {
            this._hookedUpdater.SetPoseModifier(null);
        }
        if (animationUpdater) animationUpdater.SetPoseModifier(this);
        this._hookedUpdater = animationUpdater;
    }

    /**
     * Adds a producer at its place: after every producer whose pose order is the same or lower, before the first whose
     * order is higher. A producer already held is left where it is.
     * Carbon's updater holds one modifier (`Tr2GrannyAnimation.h:99-102`), so several producers have no Carbon order;
     * the order is the producers' data, never their join history.
     * @param {ITr2PoseModifier} producer The producer.
     * @param {number} order Its pose order; lower runs first.
     * @returns {boolean} False when the producer was held already.
     */
    AddProducer(producer, order)
    {
        const producers = this.producers;
        if (producers.includes(producer)) return false;

        let index = producers.length;
        while (index > 0 && this._orders.get(producers[index - 1]) > order) index--;
        producers.splice(index, 0, producer);
        this._orders.set(producer, order);
        return true;
    }

    /**
     * Removes a producer; one the chain does not hold changes nothing.
     * @param {ITr2PoseModifier} producer The producer.
     * @returns {void}
     */
    RemoveProducer(producer)
    {
        const index = this.producers.indexOf(producer);
        if (index < 0) return;

        this.producers.splice(index, 1);
        this._orders.delete(producer);
    }

    /**
     * Runs every producer on the pose, first to last; each modifies it in place, so each sees the previous output.
     * `ITr2PoseModifier::ModifyPose` (`ITr2PoseModifier.h:13`).
     * @param {Object} skeleton The mesh skeleton the updater passes.
     * @param {Object} pose The sampled pose, modified in place.
     * @returns {void}
     */
    ModifyPose(skeleton, pose)
    {
        const producers = this.producers;
        for (let i = 0; i < producers.length; i++) producers[i].ModifyPose(skeleton, pose);
    }

    /**
     * Ends this modifier, once: its OnDestruct. Thin public entry; the modifier does not extend the graph root.
     * @param {*} [options] Handed to OnDestruct unchanged.
     * @returns {boolean} True if it ran; false on a second call.
     */
    Destruct(options)
    {
        return CjsGraph.destruct(this, options);
    }

    /**
     * What graph `Destruct` does for the modifier: unhooks it from its updater if it is still that updater's modifier,
     * as the turret's destructor does (`EveChildTurret.cpp:32-37`), since the updater does not own it
     * (`Tr2GrannyAnimation.h:100-101`). The producers are the caller's and are left alone.
     * @param {object} [options] The graph's destruct options; unused.
     * @returns {boolean} True: nothing here refuses.
     */
    OnDestruct(options)
    {
        if (this._hookedUpdater && this._hookedUpdater.GetPoseModifier() === this)
        {
            this._hookedUpdater.SetPoseModifier(null);
        }
        this._hookedUpdater = null;
        this.producers = [];
        this._orders.clear();
        return true;
    }

}
