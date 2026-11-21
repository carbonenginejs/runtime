import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { ITr2ControllerAction } from "../../../trinity/controllers/action/ITr2ControllerAction.js";
import { CjsControllerExpressionProgram } from "../../../trinity/controllers/expression/CjsControllerExpressionProgram.js";
import { ITr2PoseModifier } from "../../../trinity/core/animation/ITr2PoseModifier.js";
import { ITr2Updateable } from "../../../trinity/core/ITr2Updateable.js";
import { CjsAvatarActionCarry } from "./CjsAvatarActionCarry.js";

/**
 * @typedef {import("../CjsAvatar.js").CjsAvatar} CjsAvatar
 * @typedef {import("../../../trinity/controllers/Tr2Controller.js").Tr2Controller} Tr2Controller
 */

/**
 * The cross-fade of a movement state (`CjsAvatarBuildMovement`): when its state starts, or its event handler runs, it
 * keeps the pose last drawn and, for `blendTime` seconds of the avatar's animation time (`CjsAvatar.GetAnimationTime`,
 * which a pause holds), blends each bone from that pose to the one the updater samples, as one of the avatar's pose producers
 * (`CjsAvatar.AddPoseModifier`, at `poseOrder`). It is a producer only while it fades: it joins at Start and leaves
 * once the fade is done, from its update as the controller's updateable. The fade outlives its state: a transition
 * hands over to its next state at once, or when its clip ends, while its fade runs on.
 *
 * The pose kept is the updater's bones in model space (`Tr2GrannyAnimation::GetAnimationTransforms`), turned into
 * local transforms at the first blend. The root bones of the kept pose are moved from the place the avatar stood when
 * it was kept to where it stands then (`CjsAvatarActionCarry`), so the fade does not jump where a carry moved it.
 * Each root then takes the sampled root's rotation, and its children's kept locals are turned by the difference, so a
 * turn the clips carry on a child (the turning start turns `Hips` 180°, under a `Root` that does not turn) is not
 * blended on the root and the child at once, which swung the hips through an arc about 1 m wide.
 * Position and rotation are blended; scale and shear are left as sampled.
 *
 * Ours (extensions register: the base-layer cross-fade): `Tr2GrannyAnimationLayer` samples as authored and the CMF
 * sequencer overwrites, never blends (`mesh/src/cmf/animation.cpp:810-819`).
 *
 * Modelled on: Tr2ActionAnimateValue (trinity/trinity/Controllers/Actions/Tr2ActionAnimateValue.cpp:62-82)
 * An action that registers itself as its controller's updateable on Start; the pose hook is Carbon's `ITr2PoseModifier`.
 */
@meta.define({
    name: "CjsAvatarActionCrossFade",
    inherit: [ ITr2ControllerAction, ITr2PoseModifier, ITr2Updateable ],
    interfaces: [ ITr2ControllerAction, ITr2Updateable ]
})
export class CjsAvatarActionCrossFade extends ITr2ControllerAction
{

    /**
     * The seconds the fade takes, as an expression over its controller's variables, compiled when the fade is linked
     * and evaluated as it starts, as `Tr2ActionSetValue` carries its value (`m_value` and `m_evaluator`,
     * `Tr2ActionSetValue.h:41-43`, `Tr2ActionSetValue.cpp:23`): a number (`"0.5"`), or a variable a transition sets
     * (`"MovementBlend"`). 0 or less fades nothing.
     */
    @type.string
    blendTime = "";

    /** The compiled `blendTime` (`CjsControllerExpressionProgram`); null while the fade is not linked. */
    _program = null;

    /** The fade's pose order among the avatar's pose producers (`CjsAvatar.AddPoseModifier`). */
    @type.int32
    poseOrder = 0;

    /** @type {CjsAvatar|null} The avatar faded; null while no fade runs. */
    _avatar = null;

    /** @type {Tr2Controller|null} The controller the fade is an updateable of while it runs. */
    _controller = null;

    /** The avatar's animation time the fade started at, in seconds. */
    _startTime = 0;

    /** Seconds the running fade takes: `blendTime`'s value as it started. */
    _duration = 0;

    /** The kept pose's bone count; a pose of another length is not faded. */
    _boneCount = 0;

    /** The kept pose: each bone's model-space transform, 16 floats a bone, then its local position and rotation. */
    _world = new Float32Array(0); // alloc: empty until the first fade sizes it to the rig
    _positions = new Float32Array(0); // alloc: empty until the first fade sizes it to the rig
    _rotations = new Float32Array(0); // alloc: empty until the first fade sizes it to the rig

    /** Whether the kept pose is still in model space, to be made local and moved at the first blend. */
    _pending = false;

    /** The avatar's place when the pose was kept: x, z and the heading in degrees. */
    _from = vec3.create();

    /** Scratch for the local transforms and the move of the root bones. */
    static scratch = { mat4_0: mat4.create(), mat4_1: mat4.create(), mat4_2: mat4.create(), vec3_0: vec3.create(), quat_0: quat.create(), quat_1: quat.create(), quat_2: quat.create(), vec3_1: vec3.fromValues(0, 1, 0), vec3_2: vec3.create(), vec2_0: vec2.create() };

    /**
     * Compiles `blendTime` for the controller, as `Tr2ActionSetValue::Link` compiles its value.
     * @param {Tr2Controller} controller The controller.
     * @returns {void}
     */
    Link(controller)
    {
        this._program = CjsControllerExpressionProgram.Compile(this.blendTime, { allowEmpty: false });
    }

    /**
     * Keeps the pose last drawn and the avatar's place, and joins the avatar's pose producers and the controller's
     * updateables. With no blend time, or no pose drawn yet, nothing fades. A fade still running starts again from the
     * pose drawn now, which it drew.
     * @param {Tr2Controller} controller The controller; its owner is the avatar.
     * @returns {void}
     * @throws {Error} For a `blendTime` that does not compile or evaluate: the data's mistake shows where it happens.
     */
    Start(controller)
    {
        const duration = Number(this._program.Evaluate(controller.GetExpressionContext(controller.GetOwner(), null, { action: this })));
        if (!(duration > 0)) return;
        const avatar = controller.GetOwner(), transforms = avatar.GetAnimationController().GetAnimationTransforms();
        if (transforms.length === 0) return;

        const count = transforms.length;
        if (count !== this._boneCount)
        {
            this._boneCount = count;
            this._world = new Float32Array(count * 16); // alloc: once per rig size
            this._positions = new Float32Array(count * 3); // alloc: once per rig size
            this._rotations = new Float32Array(count * 4); // alloc: once per rig size
        }
        for (let i = 0; i < count; i++) this._world.set(transforms[i], i * 16);
        CjsAvatarActionCarry.readPlace(avatar, this._from);
        this._pending = true;

        this._avatar = avatar;
        this._controller = controller;
        this._startTime = avatar.GetAnimationTime();
        this._duration = duration;
        avatar.AddPoseModifier(this, this.poseOrder);
        controller.RegisterUpdateable(this);
    }

    /**
     * `ITr2PoseModifier::ModifyPose` (`ITr2PoseModifier.h:13`): blends each bone from the kept pose to the sampled one
     * by the share of the blend time passed. The first blend makes the kept pose local (Carbon's `local * parentWorld`
     * is a bone's model transform, so the local is `world * Inverse(parentWorld)`), moves its root bones to the
     * avatar's place now, and gives them the sampled roots' rotations (`_MakeLocal`).
     * @param {{ parents: number[] }} skeleton The skeleton the updater passes: each bone's parent, -1 or past the last
     *   bone for a root.
     * @param {{ boneTransforms: Array<{ position: Float32Array, rotation: Float32Array }> }} pose The pose, in place.
     * @returns {void}
     */
    ModifyPose(skeleton, pose)
    {
        const bones = pose.boneTransforms, count = this._boneCount;
        if (this._avatar === null || bones.length !== count) return;
        if (this._pending) this._MakeLocal(skeleton.parents, bones);

        const share = (this._avatar.GetAnimationTime() - this._startTime) / this._duration;
        if (share >= 1) return;
        const positions = this._positions, rotations = this._rotations, scratch = CjsAvatarActionCrossFade.scratch;
        for (let i = 0; i < count; i++)
        {
            const position = bones[i].position, rotation = bones[i].rotation;
            vec3.lerp(position, vec3.set(scratch.vec3_0, positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]), position, share);
            quat.slerp(rotation, quat.set(scratch.quat_0, rotations[i * 4], rotations[i * 4 + 1], rotations[i * 4 + 2], rotations[i * 4 + 3]), rotation, share);
        }
    }

    /**
     * `ITr2Updateable::Update` (`ITr2Updateable.h:10`), run from the controller's queue (`Tr2Controller.cpp:257-268`),
     * outside the producers' walk: once the fade is done, leaves the avatar's pose producers and the controller's
     * updateables.
     * @param {number} realTime Wall-clock Blue time in ticks; unused.
     * @param {number} simTime Sim-clock Blue time in ticks; unused, the avatar's animation time is read instead.
     * @returns {void}
     */
    Update(realTime, simTime)
    {
        if (this._avatar === null || this._avatar.GetAnimationTime() - this._startTime < this._duration) return;
        this._Leave();
    }

    /**
     * Leaves the avatar and the controller, so a fade still running ends with the controller's link
     * (`CjsAvatar.OnDestruct` unlinks the avatar's controllers), and drops the compiled `blendTime`.
     * @returns {void}
     */
    Unlink()
    {
        if (this._avatar !== null) this._Leave();
        this._program = null;
    }

    /**
     * Leaves the avatar's pose producers and the controller's updateables.
     * @returns {void}
     */
    _Leave()
    {
        this._avatar.RemovePoseModifier(this);
        this._controller.UnRegisterUpdateable(this);
        this._avatar = null;
        this._controller = null;
    }

    /**
     * Makes the kept pose local, each bone's model transform times its parent's inverse, and moves its root bones from
     * the place the pose was kept at to the avatar's place now: each root turned by the change of heading and moved by
     * the old place as seen from the new one. Then each root takes the sampled root's rotation, keeping its place, and
     * each child of a root is turned by the root's kept rotation less its sampled one, so the child's place and turn in
     * model space are what was kept. Bones further down are left as kept. Parents come before their children (Granny's
     * bone order), so a child's root is kept before the child is turned.
     * @param {number[]} parents Each bone's parent; -1, or the unsigned -1 past the last bone, for a root.
     * @param {Array<{ position: Float32Array, rotation: Float32Array }>} bones The sampled pose.
     * @returns {void}
     */
    _MakeLocal(parents, bones)
    {
        const count = this._boneCount, world = this._world, scratch = CjsAvatarActionCrossFade.scratch;
        const now = CjsAvatarActionCarry.readPlace(this._avatar, scratch.vec3_2), from = this._from;
        const shift = CjsAvatarActionCarry.rotate(scratch.vec2_0, -now[2], from[0] - now[0], from[1] - now[1]), shiftX = shift[0], shiftZ = shift[1];
        const yaw = from[2] - now[2];
        quat.setAxisAngle(scratch.quat_1, scratch.vec3_1, yaw * Math.PI / 180);

        for (let i = 0; i < count; i++)
        {
            const parent = parents[i], root = parent < 0 || parent >= count;
            mat4.copy(scratch.mat4_0, world.subarray(i * 16, i * 16 + 16));
            // Carbon (row-vector): local = world * Inverse(parentWorld), parent inverse applied last.
            if (root) mat4.copy(scratch.mat4_2, scratch.mat4_0);
            else mat4.multiply(scratch.mat4_2, mat4.invert(scratch.mat4_1, world.subarray(parent * 16, parent * 16 + 16)), scratch.mat4_0);
            const position = mat4.getTranslation(scratch.vec3_0, scratch.mat4_2), rotation = quat.normalize(scratch.quat_0, mat4.getRotation(scratch.quat_0, scratch.mat4_2));

            if (root)
            {
                const turned = CjsAvatarActionCarry.rotate(scratch.vec2_0, yaw, position[0], position[2]);
                position[0] = turned[0] + shiftX;
                position[2] = turned[1] + shiftZ;
                // Carbon (row-vector): rotation * turn, the turn applied after.
                quat.multiply(rotation, scratch.quat_1, rotation);
            }
            this._positions.set(position, i * 3);
            this._rotations.set(rotation, i * 4);
        }

        // The roots take the sampled rotation; each child of a root turns by the root's kept rotation less the sampled.
        const positions = this._positions, rotations = this._rotations;
        for (let i = 0; i < count; i++)
        {
            const parent = parents[i];
            if (parent < 0 || parent >= count || !(parents[parent] < 0 || parents[parent] >= count)) continue;
            // Carbon (row-vector): delta = keptRoot * Inverse(sampledRoot); gl-matrix swaps the operands.
            const kept = quat.set(scratch.quat_0, rotations[parent * 4], rotations[parent * 4 + 1], rotations[parent * 4 + 2], rotations[parent * 4 + 3]);
            const delta = quat.multiply(scratch.quat_2, quat.conjugate(scratch.quat_1, bones[parent].rotation), kept);
            const position = vec3.transformQuat(scratch.vec3_0, vec3.set(scratch.vec3_0, positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]), delta);
            positions.set(position, i * 3);
            // Carbon (row-vector): rotation * delta, the delta applied after.
            const rotation = quat.set(scratch.quat_0, rotations[i * 4], rotations[i * 4 + 1], rotations[i * 4 + 2], rotations[i * 4 + 3]);
            rotations.set(quat.multiply(rotation, delta, rotation), i * 4);
        }
        for (let i = 0; i < count; i++)
        {
            if (parents[i] < 0 || parents[i] >= count) rotations.set(bones[i].rotation, i * 4);
        }
        this._pending = false;
    }

}
