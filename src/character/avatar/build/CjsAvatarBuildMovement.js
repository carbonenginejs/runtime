import { meta } from "#schema";
import { Tr2Controller } from "../../../trinity/controllers/Tr2Controller.js";
import { Tr2ControllerEventHandler } from "../../../trinity/controllers/Tr2ControllerEventHandler.js";
import { Tr2SyncToAnimation } from "../../../trinity/controllers/Tr2SyncToAnimation.js";
import { PlayAction, StopAction, Type } from "../../../trinity/controllers/enums.js";
import { Tr2ActionCallback } from "../../../trinity/controllers/action/Tr2ActionCallback.js";
import { Tr2ActionPlayMeshAnimation } from "../../../trinity/controllers/action/Tr2ActionPlayMeshAnimation.js";
import { Tr2ActionSetExternalControllerVariable } from "../../../trinity/controllers/action/Tr2ActionSetExternalControllerVariable.js";
import { Tr2ActionSetValue } from "../../../trinity/controllers/action/Tr2ActionSetValue.js";
import { Tr2ControllerFloatVariable } from "../../../trinity/controllers/expression/Tr2ControllerFloatVariable.js";
import { Tr2StateMachine } from "../../../trinity/controllers/state/Tr2StateMachine.js";
import { Tr2StateMachineState } from "../../../trinity/controllers/state/Tr2StateMachineState.js";
import { Tr2StateMachineTransition } from "../../../trinity/controllers/state/Tr2StateMachineTransition.js";
import { Tr2TimelineController } from "../../../trinity/controllers/timeline/Tr2TimelineController.js";
import { CjsAvatarActionCarry } from "../animation/CjsAvatarActionCarry.js";
import { CjsAvatarActionCrossFade } from "../animation/CjsAvatarActionCrossFade.js";

/**
 * @typedef {import("../CjsAvatar.js").CjsAvatar} CjsAvatar
 * @typedef {import("../data/CjsAvatarDataMgr.js").CjsAvatarMovementData} CjsAvatarMovementData
 * @typedef {import("../data/CjsAvatarDataMgr.js").CjsAvatarMovementState} CjsAvatarMovementState
 * @typedef {import("../data/CjsAvatarDataMgr.js").CjsAvatarMovementTransition} CjsAvatarMovementTransition
 * @typedef {import("../data/CjsAvatarDataMgr.js").CjsAvatarMovementClip} CjsAvatarMovementClip
 */

/**
 * Builds a character's movement from its data (`CjsAvatarDataMgr.GetMovementData`) into Carbon's controllers, as the
 * SOF builds an object from its DNA:
 *
 * - a `Tr2Controller` with eight variables: the state requested (an enum variable whose values are the states' places
 *   in the data), the turn requested, a request trigger, the turn a transition executes, a hand-over flag, the
 *   seconds the fade into the next loop takes, and a base-layer clip and a sequence asked for while a transition clip
 *   held;
 * - one `Tr2StateMachine`, with a `Tr2StateMachineState` per state the character can be in, which fires the sequence
 *   callback (`Tr2ActionCallback`, `sequenceCallback`), on which the avatar controller starts a sequence that waited
 *   for the transition, fades the pose from the clip a transition held to its end (`CjsAvatarActionCrossFade`, over
 *   the seconds that transition set), plays the state's loop clip (`Tr2ActionPlayMeshAnimation`), carries the root
 *   motion and walks (`CjsAvatarActionCarry`), clears the turn and the hand-over flag, and fires the clip callback
 *   (`clipCallback`), on which the avatar controller plays a base-layer clip that waited, in place of the loop's;
 * - a state per transition of the file and per emote, which fades the pose over the blend time
 *   (`CjsAvatarActionCrossFade`), takes the request, sets the turn it executes, the hand-over flag and the fade into
 *   the next loop (its hand-over blend with a clip, none without), and plays its clip once where the sex has one,
 *   held until the clip ends (`Tr2SyncToAnimation`); then hands over on the flag to its destination, or to the state an
 *   emote hands back to (`returnState`). An emote has no loop: the character passes through it. Carbon leaves a
 *   state that a finalizer held active once it hands over, and starts it again on its way back in only when its
 *   condition to leave no longer holds (CE-245 quirk, `Tr2StateMachineState.cpp:190-203`, reproduced); the flag, cleared by
 *   every loop, is that condition;
 * - `Tr2StateMachineTransition`s whose conditions are expressions over the variables: the request, the state asked for,
 *   and the file's `targetRotation` within its `tolerance` of the turn asked for. A state's transitions to one
 *   destination come in the file's order, those from it before those from any state, and the first that holds is
 *   taken (`Tr2StateMachineState.cpp:184-237`). A state takes no transition to itself from any state, so asking for the
 *   state held changes nothing;
 * - the start state (Carbon's `m_startState`) is the loop of the state named in data, whose carry moves nothing as
 *   the movement starts, before any pose is drawn (`CjsAvatarActionCarry.Start`);
 * - a `Tr2TimelineController` per sequence, whose steps set the controller's variables through the avatar
 *   (`Tr2ActionSetExternalControllerVariable`) at their times;
 * - a `Tr2ControllerEventHandler` on the movement controller for the base-layer clip event (`clipEvent`), which fades
 *   the pose into a clip picked over `clipBlendTime` (`CjsAvatar.HandleControllerEvent`).
 *
 * The controllers are added to the avatar (`CjsAvatar.AddController`), which links them; the movement controller starts,
 * a sequence when played (`CjsAvatarController.PlayMovementSequence`).
 *
 * Modelled on: EveSOF::SetupControllers (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:2242-2266)
 * Controllers handed to their owner through `ITr2ControllerOwner::AddController`; the graph is built from data rather
 * than loaded (extensions register: movement on Carbon's controllers).
 */
@meta.define("CjsAvatarBuildMovement")
export class CjsAvatarBuildMovement
{

    /**
     * Builds the movement controller and the sequences' timelines, adds them to the avatar and starts the movement. Each
     * movement clip becomes a secondary resource of the avatar's updater (`AddSecondaryResPath`), loaded already
     * (`CjsAvatarFactory.LoadAnimation`), so its animation is named now (`GetSecondaryAnimationName`).
     * @param {CjsAvatar} avatar The avatar, its updater set up (`CjsAvatar.SetAnimationLayers`).
     * @param {CjsAvatarMovementData} data The sex's movement.
     * @returns {void}
     */
    static setup(avatar, data)
    {
        const updater = avatar.animationUpdater, names = new Map();
        for (const row of data.clips)
        {
            updater.AddSecondaryResPath(row.clip.path);
            names.set(row, updater.GetSecondaryAnimationName(row.clip.path, row.clip.index));
        }

        const controller = new Tr2Controller(), variables = data.variables;
        controller.name = data.name;
        controller.updateThrottle = data.updateThrottle;
        controller.variables.Append(CjsAvatarBuildMovement._variable(variables.state, Type.ENUM, data.states.map((state, i) => i + "=" + state.name).join(",")));
        controller.variables.Append(CjsAvatarBuildMovement._variable(variables.turn, Type.FLOAT, ""));
        controller.variables.Append(CjsAvatarBuildMovement._variable(variables.request, Type.BOOLEAN, ""));
        controller.variables.Append(CjsAvatarBuildMovement._variable(variables.rotation, Type.FLOAT, ""));
        controller.variables.Append(CjsAvatarBuildMovement._variable(variables.handOver, Type.BOOLEAN, ""));
        controller.variables.Append(CjsAvatarBuildMovement._variable(variables.blend, Type.FLOAT, ""));
        controller.variables.Append(CjsAvatarBuildMovement._variable(variables.clip, Type.FLOAT, ""));
        controller.variables.Append(CjsAvatarBuildMovement._variable(variables.sequence, Type.FLOAT, ""));

        // The states: a loop per state the character stays in first, so a transition's destination finds it, then one
        // per transition.
        const machine = new Tr2StateMachine();
        machine.name = data.name;
        const loops = data.states.filter(state => state.returnState === null).map(state =>
        {
            const clip = CjsAvatarBuildMovement._clip(data, state.name, "", 0), carry = CjsAvatarBuildMovement._carry(data, clip);
            carry.speed = state.speed * data.baseSpeed;
            carry.heading.set(state.heading);
            const loop = CjsAvatarBuildMovement._state(state.name, [
                CjsAvatarBuildMovement._callback(data.sequenceCallback),
                CjsAvatarBuildMovement._fade(data, variables.blend),
                carry,
                CjsAvatarBuildMovement._set(variables.rotation, 0),
                CjsAvatarBuildMovement._set(variables.handOver, 0),
                CjsAvatarBuildMovement._play(names.get(clip), clip, 0),
                CjsAvatarBuildMovement._callback(data.clipCallback)
            ]);
            machine.states.Append(loop);
            return loop;
        });
        for (const loop of loops) CjsAvatarBuildMovement._transitions(data, machine, loop.name, loop, names);

        machine.startState = machine.GetStateByName(data.startState);

        controller.stateMachines.Append(machine);

        // A base-layer clip pick fades into the clip.
        const handler = new Tr2ControllerEventHandler();
        handler.name = data.clipEvent;
        handler.actions.Append(CjsAvatarBuildMovement._fade(data, String(data.clipBlendTime)));
        controller.eventHandlers.Append(handler);
        avatar.AddController(controller);
        controller.Start();

        for (const sequence of data.sequences) avatar.AddController(CjsAvatarBuildMovement._timeline(data, sequence));
    }

    /**
     * Adds to a source state its transitions, and to the machine a state per transition: for each destination in the
     * data's order, the file's transitions into it from the source, then those from any state (none to the source
     * itself). Each state is named source, destination and its place among the source's; it hands over to the
     * destination's loop, or to the state an emote hands back to.
     * @param {CjsAvatarMovementData} data The movement.
     * @param {Tr2StateMachine} machine The machine, its states written.
     * @param {string} source The source state's name.
     * @param {Tr2StateMachineState} state The state whose transitions are written.
     * @param {Map<CjsAvatarMovementClip, string>} names Each clip row's animation name.
     * @returns {void}
     */
    static _transitions(data, machine, source, state, names)
    {
        const variables = data.variables;
        for (let index = 0; index < data.states.length; index++)
        {
            const destination = data.states[index];
            const rows = destination.transitions.filter(row => row.fromState === source)
                .concat(destination.name === source ? [] : destination.transitions.filter(row => row.fromState === null));
            for (const row of rows)
            {
                const name = source + ">" + destination.name + "#" + state.transitions.length;
                let condition = variables.request + " == 1 && " + variables.state + " == " + index;
                if (row.targetRotation !== null) condition += " && abs(mod(" + variables.turn + " - " + row.targetRotation + " + 540, 360) - 180) <= " + row.tolerance;
                state.transitions.Append(CjsAvatarBuildMovement._transition(name, condition));
                machine.states.Append(CjsAvatarBuildMovement._transitionState(data, name, source, destination.name, destination.returnState ?? destination.name, row, names));
            }
        }
    }

    /**
     * The state of one transition: fades the pose over its blend time, takes the request, sets the turn it executes,
     * the hand-over flag and the fade the loop it hands over to starts with; with a clip for it, carries the root motion
     * into the clip and plays it once, held until it ends, and the loop fades from the clip's last frame over the
     * transition's hand-over blend. It hands over on the flag, at once without a clip, and its own fade covers the
     * switch. An emote's transition also sets the state asked for to the state it hands back to, which the character
     * is then in.
     * @param {CjsAvatarMovementData} data The movement.
     * @param {string} name The state's name.
     * @param {string} source The state it leaves.
     * @param {string} destination The state asked for, whose clip row it plays.
     * @param {string} handOver The loop it hands over to: the destination's, or the state an emote hands back to.
     * @param {CjsAvatarMovementTransition} row The file's transition.
     * @param {Map<CjsAvatarMovementClip, string>} names Each clip row's animation name.
     * @returns {Tr2StateMachineState}
     */
    static _transitionState(data, name, source, destination, handOver, row, names)
    {
        const actions = [ CjsAvatarBuildMovement._fade(data, String(row.blendTime)), CjsAvatarBuildMovement._set(data.variables.request, 0) ];
        if (handOver !== destination) actions.push(CjsAvatarBuildMovement._set(data.variables.state, data.states.findIndex(state => state.name === handOver)));

        const clip = CjsAvatarBuildMovement._clip(data, destination, source, row.executeRotation);
        if (clip !== null) actions.push(CjsAvatarBuildMovement._carry(data, clip));
        actions.push(CjsAvatarBuildMovement._set(data.variables.rotation, row.executeRotation));
        actions.push(CjsAvatarBuildMovement._set(data.variables.handOver, 1));
        actions.push(CjsAvatarBuildMovement._set(data.variables.blend, clip === null ? 0 : row.handOverBlendTime));
        if (clip !== null) actions.push(CjsAvatarBuildMovement._play(names.get(clip), clip, 1));

        const state = CjsAvatarBuildMovement._state(name, actions);
        if (clip !== null) state.finalizer = new Tr2SyncToAnimation();
        state.transitions.Append(CjsAvatarBuildMovement._transition(handOver, data.variables.handOver + " == 1"));
        return state;
    }

    /**
     * A cross-fade at the movement's pose order.
     * @param {CjsAvatarMovementData} data The movement.
     * @param {string} blendTime The seconds it takes, as an expression: a number, or the variable a transition sets.
     * @returns {CjsAvatarActionCrossFade}
     */
    static _fade(data, blendTime)
    {
        const fade = new CjsAvatarActionCrossFade();
        fade.blendTime = blendTime;
        fade.poseOrder = data.poseOrder;
        return fade;
    }

    /**
     * A sequence's timeline: each step sets the turn, the state and the request on the avatar's controllers at its
     * time, through the avatar as owner (`Tr2ActionSetExternalControllerVariable`, destination `Owner`), each action an
     * instant of the timeline, which plays it once when its time is passed (`Tr2TimelineController.cpp:215-219`).
     * @param {CjsAvatarMovementData} data The movement.
     * @param {import("../data/CjsAvatarDataMgr.js").CjsAvatarMovementSequence} sequence The sequence.
     * @returns {Tr2TimelineController}
     */
    static _timeline(data, sequence)
    {
        const timeline = new Tr2TimelineController(), variables = data.variables;
        timeline.name = sequence.name;
        timeline.updateThrottle = data.updateThrottle;
        for (const step of sequence.steps)
        {
            const index = data.states.findIndex(state => state.name === step.state);
            if (index < 0) throw new Error("Avatar movement: sequence " + sequence.name + " asks for " + step.state + ", which the character cannot be in");
            timeline.AddAction(CjsAvatarBuildMovement._external(variables.turn, step.turn), step.time, step.time);
            timeline.AddAction(CjsAvatarBuildMovement._external(variables.state, index), step.time, step.time);
            timeline.AddAction(CjsAvatarBuildMovement._external(variables.request, 1), step.time, step.time);
        }
        return timeline;
    }

    /**
     * The clip row for a state, coming from a state with a rotation; a loop is `fromState` "" and rotation 0.
     * @param {CjsAvatarMovementData} data The movement.
     * @param {string} state The state.
     * @param {string} fromState The state it comes from, "" for the loop.
     * @param {number} rotation The transition's `executeRotation`.
     * @returns {CjsAvatarMovementClip|null}
     */
    static _clip(data, state, fromState, rotation)
    {
        return data.clips.find(row => row.state === state && row.fromState === fromState && row.executeRotation === rotation) ?? null;
    }

    /**
     * A carry into a clip: the motion bone, where it starts in the clip, and the variable holding the turn.
     * @param {CjsAvatarMovementData} data The movement.
     * @param {CjsAvatarMovementClip} clip The clip.
     * @returns {CjsAvatarActionCarry}
     */
    static _carry(data, clip)
    {
        const carry = new CjsAvatarActionCarry();
        carry.motionBone = data.motionBone;
        carry.startX = clip.start.x;
        carry.startZ = clip.start.z;
        carry.rotationVariable = data.variables.rotation;
        return carry;
    }

    /**
     * Carbon's play action for a clip on the base layer: played at once, its loop count (0 for ever), the clip's speed,
     * and not stopped when the state ends, as the next state plays over it.
     * @param {string} animation The updater's name for the clip.
     * @param {CjsAvatarMovementClip} clip The clip row.
     * @param {number} loops The loop count.
     * @returns {Tr2ActionPlayMeshAnimation}
     */
    static _play(animation, clip, loops)
    {
        const play = new Tr2ActionPlayMeshAnimation();
        play.animation = animation;
        play.playAction = PlayAction.PLAY;
        play.stopAction = StopAction.NONE;
        play.loops = loops;
        play.speed = clip.clip.speed;
        return play;
    }

    /**
     * Carbon's set-value action writing a constant into one of the controller's variables (its binding root of that
     * name, `Tr2Controller.cpp:361-376`).
     * @param {string} variable The variable's name.
     * @param {number} value The value.
     * @returns {Tr2ActionSetValue}
     */
    static _set(variable, value)
    {
        const set = new Tr2ActionSetValue();
        set.path = variable;
        set.attribute = "value";
        set.value = String(value);
        return set;
    }

    /**
     * Carbon's action firing a controller callback as its state starts (`Tr2ActionCallback.cpp:8-14`).
     * @param {string} name The callback's name.
     * @returns {Tr2ActionCallback}
     */
    static _callback(name)
    {
        const callback = new Tr2ActionCallback();
        callback.callbackName = name;
        return callback;
    }

    /**
     * Carbon's action setting a variable on the controllers of the timeline's owner, the avatar.
     * @param {string} variable The variable's name.
     * @param {number} value The value.
     * @returns {Tr2ActionSetExternalControllerVariable}
     */
    static _external(variable, value)
    {
        const set = new Tr2ActionSetExternalControllerVariable();
        set.destinationOwner = "Owner";
        set.variable = variable;
        set.value = value;
        return set;
    }

    /**
     * A controller variable.
     * @param {string} name Its name.
     * @param {number} variableType Its `Tr2ControllerFloatVariable.Type`.
     * @param {string} enumValues Its value=name pairs, for an enum.
     * @returns {Tr2ControllerFloatVariable}
     */
    static _variable(name, variableType, enumValues)
    {
        const variable = new Tr2ControllerFloatVariable();
        variable.name = name;
        variable.variableType = variableType;
        variable.enumValues = enumValues;
        return variable;
    }

    /**
     * A state with its actions.
     * @param {string} name Its name.
     * @param {import("../../../trinity/controllers/action/ITr2ControllerAction.js").ITr2ControllerAction[]} actions Its actions.
     * @returns {Tr2StateMachineState}
     */
    static _state(name, actions)
    {
        const state = new Tr2StateMachineState();
        state.name = name;
        for (const action of actions) state.actions.Append(action);
        return state;
    }

    /**
     * A transition to a state by name, on a condition.
     * @param {string} destination The destination's name.
     * @param {string} condition The condition expression.
     * @returns {Tr2StateMachineTransition}
     */
    static _transition(destination, condition)
    {
        const transition = new Tr2StateMachineTransition();
        transition.name = destination;
        transition.condition = condition;
        return transition;
    }

}
