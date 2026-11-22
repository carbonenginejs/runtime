import { meta, type } from "#schema";
import { blue } from "#blue";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { ITr2ControllerAction } from "../../../trinity/controllers/action/ITr2ControllerAction.js";
import { ITr2Updateable } from "../../../trinity/core/ITr2Updateable.js";

/**
 * @typedef {import("../CjsAvatar.js").CjsAvatar} CjsAvatar
 * @typedef {import("../../../trinity/controllers/Tr2Controller.js").Tr2Controller} Tr2Controller
 */

/**
 * The root-motion carry of a movement state (`CjsAvatarBuildMovement`): when its state starts, the avatar's place moves
 * so the motion bone (`motionBone`) stands on the ground plane where it stood in the pose last drawn, now at the first
 * key of the clip the state plays (`startX`, `startZ`), and the heading turns by the value of a controller variable
 * (`rotationVariable`), which the transition that hands over sets to its `executeRotation`. While its state runs, a
 * state with a speed (`speed`) moves the avatar along its heading (`heading`, model space) at that speed, on the
 * avatar's animation time (`CjsAvatar.GetAnimationTime`), so a pause holds it. A clip therefore plays in place and the
 * avatar ends where the clip's root motion took it, and the next clip starts from there.
 *
 * The place is the avatar's transform: its translation on the ground plane and its heading about +Y, written through
 * Carbon's `Tr2IntSkinnedObject::SetPosition` and `SetRotation` (`Tr2IntSkinnedObject.cpp:400-428`), its height and
 * scale kept. The clips' root motion, the speeds and the sequences' offsets are in model space, so each is scaled by the
 * avatar's uniform scale (`readScale`) as it moves the avatar: a smaller character covers less ground and does not
 * slide.
 *
 * Ours (extensions register: the root-motion carry): Carbon reads no root motion (`Tr2GrannyAnimationLayer` samples
 * every track as authored, `Tr2GrannyAnimationLayer.cpp:209-262`) and moves no model from it.
 *
 * Modelled on: Tr2ActionAnimateValue (trinity/trinity/Controllers/Actions/Tr2ActionAnimateValue.cpp:62-82)
 * An action that registers itself as its controller's updateable on Start and unregisters on Stop.
 */
@meta.define({
    name: "CjsAvatarActionCarry",
    inherit: [ ITr2ControllerAction, ITr2Updateable ],
    interfaces: [ ITr2ControllerAction, ITr2Updateable ]
})
export class CjsAvatarActionCarry extends ITr2ControllerAction
{

    /** The bone whose ground place is carried across the switch (the pelvis); "" carries nothing. */
    @type.string
    motionBone = "";

    /** The motion bone's x on the ground plane, in model space, at the first key of the clip the state plays. */
    @type.float32
    startX = 0;

    /** The motion bone's z on the ground plane, in model space, at the first key of the clip the state plays. */
    @type.float32
    startZ = 0;

    /** The controller variable holding the degrees the heading turns as the state starts (`executeRotation`). */
    @type.string
    rotationVariable = "";

    /**
     * Metres a second, in model space, the avatar moves along its heading while the state runs: the state's speed times
     * the file's. The avatar's scale scales it (`move`).
     */
    @type.float32
    speed = 0;

    /** The direction the avatar moves in, in model space (the state's `heading`). */
    @type.vec3
    heading = vec3.create();

    /** @type {CjsAvatar|null} The avatar moved while the state runs; null when it does not move. */
    _avatar = null;

    /** The avatar's animation time at the last move, in seconds (`CjsAvatar.GetAnimationTime`). */
    _lastTime = 0;

    /** BeOS's frame time when the avatar was last carried (`Start`), in ticks; -1 before. */
    _carriedFrame = -1;

    /** Scratch for the place and the bone transform; the walk allocates nothing per frame. */
    static scratch = { vec3_0: vec3.create(), vec2_0: vec2.create(), vec2_1: vec2.create(), mat4_0: mat4.create(), vec3_1: vec3.create(), quat_0: quat.create(), vec3_2: vec3.fromValues(0, 1, 0), vec3_3: vec3.create() };

    /**
     * Carries the avatar's place across the switch to this state's clip, then, for a state with a speed, registers as
     * the controller's updateable to move it while the state runs. With no pose drawn yet the updater finds no bone
     * (`Tr2GrannyAnimation.GetBoneWorldTransform` answers false) and nothing is carried.
     * @param {Tr2Controller} controller The controller; its owner is the avatar.
     * @returns {void}
     */
    Start(controller)
    {
        const avatar = controller.GetOwner(), scratch = CjsAvatarActionCarry.scratch;
        if (this.motionBone !== "" && avatar.GetAnimationController().GetBoneWorldTransform(this.motionBone, scratch.mat4_0) !== false)
        {
            CjsAvatarActionCarry.carry(avatar, scratch.mat4_0[12], scratch.mat4_0[14], this.startX, this.startZ, controller.GetFloatVariableByName(this.rotationVariable));
            this._carriedFrame = blue.os.GetCurrentFrameTime();
        }

        if (this.speed === 0) return;
        this._avatar = avatar;
        this._lastTime = avatar.GetAnimationTime();
        controller.RegisterUpdateable(this);
    }

    /**
     * `ITr2ControllerAction::CanTransition` (`ITr2ControllerAction.h:20`): vetoes leaving the state in the frame the
     * avatar was carried. The carry reads the motion bone from the pose last drawn, which is drawn again only once the
     * state's clip has played a frame; a state left in that frame would hand the next carry the same bone place, and
     * the avatar would be carried twice (1.862 m and turned back, measured for a stop asked for during the turning
     * start). A request that waited for a held clip is taken as soon as the next state starts, in the same frame
     * (`Tr2StateMachine.cpp:145-149` updates each state it enters at once), so this is the case the veto covers.
     * Carbon's deferred action starts (`Tr2StateMachineState.cpp:280-285`) would also run both carries before the next
     * sample. A vetoed state evaluates all its transitions at every update until it starts again
     * (`Tr2StateMachineState.cpp:205-209`, reset at `:289`): Carbon's cost of a veto. The request is taken a frame
     * later, once BeOS's frame time has moved; "a frame passed" stands for "the pose was drawn again", so an updater
     * that skipped a frame would still be carried twice.
     *
     * Ours: the rule is the carry's own. Carbon's one vetoing action, `Tr2ActionPlayCurveSet::CanTransition`, lets its
     * state leave in its start frame (`Tr2ActionPlayCurveSet.cpp:59-63`); only the door and the read of BeOS's frame
     * time are shared.
     * @returns {boolean}
     */
    CanTransition()
    {
        return blue.os.GetCurrentFrameTime() !== this._carriedFrame;
    }

    /**
     * Stops moving the avatar.
     * @param {Tr2Controller} controller The controller.
     * @returns {void}
     */
    Stop(controller)
    {
        if (this._avatar === null) return;
        controller.UnRegisterUpdateable(this);
        this._avatar = null;
    }

    /**
     * `ITr2Updateable::Update` (`ITr2Updateable.h:10`), queued by the controller each update while the state runs
     * (`Tr2Controller.cpp:257-268`): moves the avatar along its heading by the speed times the animation time passed.
     * @param {number} realTime Wall-clock Blue time in ticks; unused.
     * @param {number} simTime Sim-clock Blue time in ticks; unused, the avatar's animation time is read instead.
     * @returns {void}
     */
    Update(realTime, simTime)
    {
        if (this._avatar === null) return;
        const time = this._avatar.GetAnimationTime(), distance = this.speed * (time - this._lastTime);
        this._lastTime = time;
        if (distance !== 0) CjsAvatarActionCarry.move(this._avatar, this.heading[0] * distance, this.heading[2] * distance, 0);
    }

    /**
     * The avatar's place: its translation on the ground plane and its heading about +Y in degrees, read from its
     * transform. The heading is `atan2(m[8], m[10])`, right for a transform that only turns about +Y with a positive
     * uniform scale, which is all the movement writes.
     * @param {CjsAvatar} avatar The avatar.
     * @param {vec3} out x, z and the heading.
     * @returns {vec3} `out`.
     */
    static readPlace(avatar, out)
    {
        const transform = avatar.transform;
        out[0] = transform[12];
        out[1] = transform[14];
        out[2] = Math.atan2(transform[8], transform[10]) * 180 / Math.PI;
        return out;
    }

    /**
     * The avatar's uniform scale: x of its transform's scale (`Tr2SkinnedObject::GetScaling`), which the movement keeps
     * uniform (`SetRotation` keeps the scale it decomposes).
     * @param {CjsAvatar} avatar The avatar.
     * @returns {number}
     */
    static readScale(avatar)
    {
        return avatar.GetScaling(CjsAvatarActionCarry.scratch.vec3_3)[0];
    }

    /**
     * Sets the avatar's place: its position on the ground plane, its height kept (`SetPosition`), and its heading
     * about +Y (`SetRotation`, which keeps its scale).
     * @param {CjsAvatar} avatar The avatar.
     * @param {number} x The x.
     * @param {number} z The z.
     * @param {number} yaw The heading in degrees.
     * @returns {void}
     */
    static place(avatar, x, z, yaw)
    {
        const scratch = CjsAvatarActionCarry.scratch;
        avatar.SetRotation(quat.setAxisAngle(scratch.quat_0, scratch.vec3_2, yaw * Math.PI / 180));
        avatar.SetPosition(vec3.set(scratch.vec3_1, x, avatar.transform[13], z));
    }

    /**
     * Moves the avatar in its own frame: by x and z along its heading's axes, in model space, so scaled by its scale
     * (`readScale`), then turns it by `yaw`.
     * @param {CjsAvatar} avatar The avatar.
     * @param {number} x Metres along its own x, in model space.
     * @param {number} z Metres along its own z, in model space.
     * @param {number} yaw Degrees it turns.
     * @returns {void}
     */
    static move(avatar, x, z, yaw)
    {
        const scratch = CjsAvatarActionCarry.scratch, place = CjsAvatarActionCarry.readPlace(avatar, scratch.vec3_0), scale = CjsAvatarActionCarry.readScale(avatar);
        const offset = CjsAvatarActionCarry.rotate(scratch.vec2_0, place[2], x * scale, z * scale);
        CjsAvatarActionCarry.place(avatar, place[0] + offset[0], place[1] + offset[1], place[2] + yaw);
    }

    /**
     * Moves the avatar across a switch of clip, so the motion bone stands where it stood: the heading turns by
     * `rotation`, and the position moves by the bone's place before the switch (at the old heading) less its place
     * after it (at the new heading), each in model space, so scaled by the avatar's scale (`readScale`).
     * @param {CjsAvatar} avatar The avatar.
     * @param {number} beforeX The motion bone's x in model space before the switch.
     * @param {number} beforeZ Its z.
     * @param {number} afterX The motion bone's x in model space after it.
     * @param {number} afterZ Its z.
     * @param {number} rotation Degrees the heading turns.
     * @returns {void}
     */
    static carry(avatar, beforeX, beforeZ, afterX, afterZ, rotation)
    {
        const scratch = CjsAvatarActionCarry.scratch, place = CjsAvatarActionCarry.readPlace(avatar, scratch.vec3_0), yaw = place[2] + rotation;
        const scale = CjsAvatarActionCarry.readScale(avatar);
        const before = CjsAvatarActionCarry.rotate(scratch.vec2_0, place[2], beforeX * scale, beforeZ * scale);
        const after = CjsAvatarActionCarry.rotate(scratch.vec2_1, yaw, afterX * scale, afterZ * scale);
        CjsAvatarActionCarry.place(avatar, place[0] + before[0] - after[0], place[1] + before[1] - after[1], yaw);
    }

    /**
     * A ground-plane vector turned by `yaw` degrees about +Y, as `quat.setAxisAngle` on +Y turns x and z.
     * @param {vec2} out The turned x and z.
     * @param {number} yaw Degrees.
     * @param {number} x The vector's x.
     * @param {number} z The vector's z.
     * @returns {vec2} `out`.
     */
    static rotate(out, yaw, x, z)
    {
        const radians = yaw * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
        out[0] = x * cos + z * sin;
        out[1] = -x * sin + z * cos;
        return out;
    }

}
