import { meta } from "#schema";
import { Tr2Controller } from "../../../trinity/controllers/Tr2Controller.js";
import { Tr2SyncToAnimation } from "../../../trinity/controllers/Tr2SyncToAnimation.js";
import { PlayAction, StopAction, Type } from "../../../trinity/controllers/enums.js";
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
 * - a `Tr2Controller` with five variables: the state requested (an enum variable whose values are the states' places
 *   in the data), the turn requested, a request trigger, the turn a transition executes and a hand-over flag;
 * - one `Tr2StateMachine`, with a `Tr2StateMachineState` per state the character can be in, which plays the state's
 *   loop clip (`Tr2ActionPlayMeshAnimation`), carries the root motion and walks (`CjsAvatarActionCarry`), and clears
 *   the turn and the hand-over flag;
 * - a state per transition of the file, which fades the pose over the blend time (`CjsAvatarActionCrossFade`), takes
 *   the request, sets the turn it executes and the hand-over flag, and plays its clip once where the sex has one,
 *   held until the clip ends (`Tr2SyncToAnimation`); then hands over to its destination on the flag. Carbon leaves a
 *   state that a finalizer held active once it hands over, and starts it again on its way back in only when its
 *   condition to leave no longer holds (CE-245 quirk, `Tr2StateMachineState.cpp:190-203`, reproduced); the flag, cleared by
 *   every loop, is that condition;
 * - `Tr2StateMachineTransition`s whose conditions are expressions over the variables: the request, the state asked for,
 *   and the file's `targetRotation` within its `tolerance` of the turn asked for. A state's transitions to one
 *   destination come in the file's order, those from it before those from any state, and the first that holds is
 *   taken (`Tr2StateMachineState.cpp:184-237`). A state takes no transition to itself from any state, so asking for the
 *   state held changes nothing;
 * - the start state, named in data, plays its loop clip and carries nothing, as the character stands where it was put;
 * - a `Tr2TimelineController` per sequence, whose steps set the controller's variables through the avatar
 *   (`Tr2ActionSetExternalControllerVariable`) at their times.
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

        // The states: a loop per state first, so a transition's destination finds it, then one per transition.
        const machine = new Tr2StateMachine(), loops = [];
        machine.name = data.name;
        for (const state of data.states)
        {
            const clip = CjsAvatarBuildMovement._clip(data, state.name, "", 0), carry = CjsAvatarBuildMovement._carry(data, clip);
            carry.speed = state.speed * data.baseSpeed;
            carry.heading.set(state.heading);
            const loop = CjsAvatarBuildMovement._state(state.name, [
                carry,
                CjsAvatarBuildMovement._set(variables.rotation, 0),
                CjsAvatarBuildMovement._set(variables.handOver, 0),
                CjsAvatarBuildMovement._play(names.get(clip), clip, 0)
            ]);
            machine.states.Append(loop);
            loops.push(loop);
        }
        for (let i = 0; i < loops.length; i++) CjsAvatarBuildMovement._transitions(data, machine, data.states[i].name, loops[i], names);

        // The start state: its loop's clip and transitions, no carry. Unnamed, so no transition goes to it.
        const startIndex = data.states.findIndex(state => state.name === data.startState), startClip = CjsAvatarBuildMovement._clip(data, data.startState, "", 0);
        const start = CjsAvatarBuildMovement._state("", [ CjsAvatarBuildMovement._play(names.get(startClip), startClip, 0) ]);
        for (const transition of loops[startIndex].transitions) start.transitions.Append(CjsAvatarBuildMovement._transition(transition.name, transition.condition));
        machine.states.Append(start);
        machine.startState = start;

        controller.stateMachines.Append(machine);
        avatar.AddController(controller);
        controller.Start();

        for (const sequence of data.sequences) avatar.AddController(CjsAvatarBuildMovement._timeline(data, sequence));
    }

    /**
     * Adds to a source state its transitions, and to the machine a state per transition: for each destination in the
     * data's order, the file's transitions into it from the source, then those from any state (none to the source
     * itself). Each state is named source, destination and its place among the source's.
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
                machine.states.Append(CjsAvatarBuildMovement._transitionState(data, name, source, destination.name, row, names));
            }
        }
    }

    /**
     * The state of one transition: fades the pose over its blend time, takes the request, sets the turn it executes and
     * the hand-over flag; with a clip for it, carries the root motion into the clip and plays it once, held until it
     * ends. It hands over to its destination on the flag, at once without a clip.
     * @param {CjsAvatarMovementData} data The movement.
     * @param {string} name The state's name.
     * @param {string} source The state it leaves.
     * @param {string} destination The state it goes to.
     * @param {CjsAvatarMovementTransition} row The file's transition.
     * @param {Map<CjsAvatarMovementClip, string>} names Each clip row's animation name.
     * @returns {Tr2StateMachineState}
     */
    static _transitionState(data, name, source, destination, row, names)
    {
        const fade = new CjsAvatarActionCrossFade();
        fade.blendTime = row.blendTime;
        fade.poseOrder = data.poseOrder;
        const actions = [ fade, CjsAvatarBuildMovement._set(data.variables.request, 0) ];

        const clip = CjsAvatarBuildMovement._clip(data, destination, source, row.executeRotation);
        if (clip !== null) actions.push(CjsAvatarBuildMovement._carry(data, clip));
        actions.push(CjsAvatarBuildMovement._set(data.variables.rotation, row.executeRotation));
        actions.push(CjsAvatarBuildMovement._set(data.variables.handOver, 1));
        if (clip !== null) actions.push(CjsAvatarBuildMovement._play(names.get(clip), clip, 1));

        const state = CjsAvatarBuildMovement._state(name, actions);
        if (clip !== null) state.finalizer = new Tr2SyncToAnimation();
        state.transitions.Append(CjsAvatarBuildMovement._transition(destination, data.variables.handOver + " == 1"));
        return state;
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
