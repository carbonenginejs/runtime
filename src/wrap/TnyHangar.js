import { BeClasses } from "#exposure/registry";
import { parseEnumValues } from "#utils/text";
import { meta } from "#schema";
import { vec3 } from "#math/vec3";
import { quat } from "#math/quat";
import { mat4 } from "#math/mat4";
import { cjs } from "../core/CjsLibrary.js";
import { EveSpaceScene } from "../trinity/eve/scene/EveSpaceScene.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../trinity/core/context/Tr2RenderContext.js";
import { Tr2CurveCombiner } from "../trinity/curves/curve/Tr2CurveCombiner.js";
import { Tr2TranslationAdapter } from "../trinity/curves/curve/Tr2TranslationAdapter.js";
import { Tr2CurveConstant } from "../trinity/curves/curve/Tr2CurveConstant.js";
import { TnyScene } from "./TnyScene.js";
import { TnyStationary } from "./objects/TnyStationary.js";
import { TnyShip } from "./objects/TnyShip.js";
import { TnyControllers } from "./objects/TnyControllers.js";

/** Bay placements in a layout-built hangar, by size (the SOF layout placement names). */
const BAY_PLACEMENTS = { small: "small_dock_ships", medium: "medium_dock_ships" };

/** The docker's docking-machine states in which the ship has landed. */
const DOCKED_STATES = new Set([ "docked", "docked_after_skinChange" ]);

/** The docker's states between an undock starting and the ship landing again (docked excluded). */
const UNDOCK_STATES = new Set([ "InitalizeUndock", "Short_Wait", "docked_2_undocked", "undock_cancelled_ships_with_Roll",
    "undock_cancelled_ships_NonRoll", "undock_cancelled_NonRollShip" ]);

/** How a ship enters a bay. */
const ENTRIES = [ "docked", "dock", "appear" ];

/**
 * A station hangar: a TnyScene holding one hangar object, its ship positions
 * ("bays") and the ships in them. Ours, with no Carbon counterpart: the EVE
 * client places ships in hangars in its own code. Everything it drives is
 * content: the hangar's SOF build, the docker multi-effect and
 * `me_generic_hangar_vfx_01a`.
 *
 * `fetch` builds a hangar in a scene of its own; `fetchInto` builds one into
 * a scene the caller already draws. Either way Destruct takes out of the
 * scene only what the hangar put in.
 *
 * Three kinds of hangar, told apart by what the built hangar holds:
 * - layout-built (Upwell, Deathless): one bay per SOF layout placement named
 *   `small_dock_ships` or `medium_dock_ships`; a docker per ship flies it in
 *   and out, dissolves it (`materialize`) and fades it in (`skinChange`);
 * - capital (`mgenh_ch01`): one bay at the hull's `ship_placement` locator,
 *   with the docker;
 * - every other hangar (racial, AIR, the older generic ones): one bay at the
 *   origin; `me_generic_hangar_vfx_01a` animates the ship.
 */
@meta.define({
    name: "TnyHangar",
    chainTo: TnyScene
})
export class TnyHangar extends TnyScene
{

    /**
     * The hangar object (TnyStationary).
     * @type {TnyStationary|null}
     */
    hangar = null;

    /**
     * "layout", "capital" or "origin": how ships are placed, from what the hangar holds.
     * @type {"layout"|"capital"|"origin"|null}
     */
    kind = null;

    /**
     * The bay the last SetShip filled, the one Undock() leaves; null before.
     * @type {number|null}
     */
    active = null;

    /**
     * Bay records, by index.
     * @type {Array}
     */
    _bays = [];

    /**
     * Timers that remove dissolved ships, each with the release it finishes.
     * @type {Map}
     */
    _timers = new Map();

    /**
     * The controllers view, made on first use.
     * @type {TnyControllers|null}
     */
    _controllers = null;

    /**
     * The bays, as data.
     *
     * @returns {{index: number, size: string, occupied: boolean, position: number[], camera: number[]|null}[]}
     *   `size` is "small", "medium", "capital" or "any".
     */
    GetBays()
    {
        return this._bays.map(bay => ({ index: bay.index, size: bay.size, occupied: !!bay.ship,
            position: Array.from(bay.position), camera: bay.camera ? Array.from(bay.camera) : null }));
    }

    /**
     * The ship in a bay.
     *
     * @param {number} [bay=this.active] The bay.
     * @returns {TnyShip|null} The ship, or null.
     */
    GetShip(bay = this.active)
    {
        const record = this._bays[bay];
        return record ? record.ship : null;
    }

    /**
     * Where the camera looks at a bay from, in world space: the bay's
     * `*_dock_camera_transition_points` locator, or the capital hangar's
     * `camera_locations`. For `Tny.Focus(ship, { from })`.
     *
     * @param {number} [bay=this.active] The bay.
     * @returns {number[]|null} The point, or null when the hangar has none.
     */
    GetCameraPoint(bay = this.active)
    {
        const record = this._bays[bay];
        return record && record.camera ? Array.from(record.camera) : null;
    }

    /**
     * Puts a ship in a bay. A ship already in that bay dissolves out
     * (`materialize` 0) while the new one comes in, and leaves the scene once
     * its dissolve has run, if this hangar added it; a ship that was in the
     * scene before stays there, with its own curves back.
     *
     * A ship built elsewhere enters through its wrapper:
     * `SetShip(TnyShip.fromWrapped(ship, { dna }), { entry: "docked" })`.
     * `fromWrapped` starts its controllers again.
     *
     * @param {TnyShip|string} ship A ship, or DNA to fetch one.
     * @param {object} [options]
     * @param {number} [options.bay] The bay; omitted, one chosen by the ship's size (ours, see smallShipRadius).
     * @param {"docked"|"dock"|"appear"} [options.entry="docked"] Already there, flying in, or fading in.
     *   A hangar without a docker has no fade; "appear" is "docked" there.
     * @returns {Promise<TnyShip>} The ship, now in this scene.
     */
    async SetShip(ship, { bay = undefined, entry = "docked" } = {})
    {
        if (!ENTRIES.includes(entry)) throw new RangeError(`TnyHangar entry must be one of ${ENTRIES.join(", ")}.`);
        if (bay !== undefined && !this._bays[bay]) throw new RangeError(`TnyHangar has no bay ${bay}.`);
        const wrapper = typeof ship === "string" ? await this.Fetch({ dna: ship }) : ship;
        if (!BeClasses.DynamicCast(wrapper, TnyShip)) throw new TypeError("TnyHangar.SetShip requires a TnyShip or ship DNA.");
        this.AddObject(wrapper);

        const current = this._bays.find(record => record.ship === wrapper);
        if (current) this._Release(current, false);
        const target = this._bays[bay ?? this._ChooseBay(wrapper)];
        if (target.ship) this._Release(target, true);
        await this._Seat(target, wrapper, entry);
        this.active = target.index;
        return wrapper;
    }

    /**
     * Undocks a bay's ship, as the client drives it (FOUND: the docker never
     * touches the hangar; its docking_hangar parameter is unused):
     * - the docker's `docked` to 0 flies the ship out, and the content always
     *   runs undock_cancelled and docks it again (the hangar view never leaves);
     * - the hangar's own `Undock` trigger (Hangar_Controller on every hangar,
     *   and the racial audio controllers) plays its undock effects and resets;
     * - `Docking_State` 2 (undocking) where the hangar has one (AIR, Jita),
     *   back to 1 (docked) when the docker lands the ship again (Sync).
     * The docker only leaves its docked state, so an undock asked while the
     * ship is still docking waits until it has landed.
     *
     * @param {number} [bay=this.active] The bay.
     * @returns {boolean} Whether a ship was there to undock.
     */
    Undock(bay = this.active)
    {
        const record = this._bays[bay];
        if (!record || !record.ship) return false;
        if (this.kind !== "origin" && !DOCKED_STATES.has(this._DockerState(record)))
        {
            record.undockPending = true;
            return true;
        }
        this._StartUndock(record);
        return true;
    }

    /**
     * Sends the undock to the docker and the hangar's own controllers.
     * @param {object} record Mutable bay record.
     */
    _StartUndock(record)
    {
        record.undockPending = false;
        if (record.effect && this.kind !== "origin") record.effect.SetControllerVariable("docked", 0);
        const hangar = this.hangar.wrapped;
        hangar.SetControllerVariable("Undock", 1);
        if (this.hangar.controllers.GetVariable("Docking_State") !== null) hangar.SetControllerVariable("Docking_State", 2);
        record.undocking = true;
        record.leftDock = false;
    }

    /**
     * The state of the hangar's own Undock machine (Hangar_Controller), or null without one.
     * @returns {string|null}
     */
    _HangarUndockState()
    {
        // Jita's CH_Jita_DockingController also names a machine Undock; the hangar's own is the one with the Undock variable.
        for (const controller of this.hangar.controllers.Controllers())
        {
            if (!controller.GetVariableByName("Undock")) continue;
            const machine = controller.stateMachines.find(each => each.name === "Undock");
            if (!machine) continue;
            const state = machine.GetCurrentState();
            return state ? state.name : null;
        }
        return null;
    }

    /**
     * The docker's docking machine state for a bay, or null without one.
     * @param {object} record Mutable bay record.
     * @returns {string|null}
     */
    _DockerState(record)
    {
        const state = record.dockerMachine ? record.dockerMachine.GetCurrentState() : null;
        return state ? state.name : null;
    }

    /**
     * A bay effect's docking machine: its "docker" controller's "docking" state machine, found once when the bay
     * takes the effect, or null without one.
     * @param {object} effect The bay's effect.
     * @returns {object|null}
     */
    static dockerMachine(effect)
    {
        const docker = effect.controllers.find(controller => controller.name === "docker");
        return docker ? docker.stateMachines.find(each => each.name === "docking") ?? null : null;
    }

    /**
     * A bay's docking phase: "empty", "docking", "docked" or "undocking" (GetBayState).
     * @param {object|undefined} record Mutable bay record.
     * @returns {string}
     */
    _BayPhase(record)
    {
        if (!record || !record.ship) return "empty";
        if (this.kind === "origin") return record.undocking ? "undocking" : "docked";
        if (record.undockPending || record.undocking) return "undocking";
        return DOCKED_STATES.has(this._DockerState(record)) ? "docked" : "docking";
    }

    /**
     * A bay's docking phase, for a UI to enable and highlight its controls:
     * "empty", "docking" (flying in or settling), "docked", or "undocking"
     * (an undock asked for or under way, until the ship has landed again);
     * with whether Undock and CancelUndock would act now.
     *
     * @param {number} [bay=this.active] The bay.
     * @returns {{phase: string, canUndock: boolean, canCancelUndock: boolean}} The phase.
     */
    GetBayState(bay = this.active)
    {
        const phase = this._BayPhase(this._bays[bay]);
        return { phase, canUndock: phase === "docked", canCancelUndock: this.CanCancelUndock(bay) };
    }

    /**
     * Each frame: applies an undock that waited for the ship to land, ends an
     * undock once the docker has docked the ship again (Docking_State back to
     * 1), and announces "bays" when any bay's phase changed.
     */
    Sync()
    {
        super.Sync();
        let changed = false;
        for (let i = 0; i < this._bays.length; i++)
        {
            const record = this._bays[i];
            const state = record.ship ? this._DockerState(record) : null;
            if (record.undockPending && DOCKED_STATES.has(state)) this._StartUndock(record);
            if (record.undocking && UNDOCK_STATES.has(state)) record.leftDock = true;
            if (record.undocking && this.kind !== "origin" && record.leftDock && DOCKED_STATES.has(state))
            {
                record.undocking = record.leftDock = false;
                if (this.hangar.controllers.GetVariable("Docking_State") !== null) this.hangar.wrapped.SetControllerVariable("Docking_State", 1);
            }
            // Without a docker the hangar's own Undock machine is the undock: it resets the
            // variable on entering Undocking and leaves that state once its effect has played.
            if (record.undocking && this.kind === "origin")
            {
                const undocking = this._HangarUndockState() === "Undocking";
                if (undocking) record.leftDock = true;
                else if (record.leftDock)
                {
                    record.undocking = record.leftDock = false;
                    if (this.hangar.controllers.GetVariable("Docking_State") !== null) this.hangar.wrapped.SetControllerVariable("Docking_State", 1);
                }
            }
            // GetBayState's answer, compared without making it: Undock acts exactly when the phase is "docked".
            const phase = this._BayPhase(record), canCancelUndock = this.CanCancelUndock(record.index);
            if (phase !== record.lastPhase || canCancelUndock !== record.lastCanCancelUndock)
            {
                record.lastPhase = phase;
                record.lastCanCancelUndock = canCancelUndock;
                changed = true;
            }
        }
        if (changed && this._onModified) this._onModified("bays");
    }

    /**
     * Cancels an undock, by the docker's authored path: while the docking
     * machine is in InitalizeUndock (the init_undock range), docked back to 1
     * takes InitalizeUndock_2_docked and the ship settles again. Once past it
     * (Short_Wait, docked_2_undocked) the content itself always runs
     * undock_cancelled and docks again; there is nothing to drive. An undock
     * still waiting for the ship to land is simply dropped.
     *
     * @param {number} [bay=this.active] The bay.
     * @returns {boolean} Whether an undock was cancelled.
     */
    CancelUndock(bay = this.active)
    {
        const record = this._bays[bay];
        if (record && record.undockPending)
        {
            record.undockPending = false;
            return true;
        }
        if (!this.CanCancelUndock(bay)) return false;
        record.effect.SetControllerVariable("docked", 1);
        return true;
    }

    /**
     * Whether CancelUndock would act: an undock waits for the ship to land,
     * or the bay's docker is in InitalizeUndock.
     *
     * @param {number} [bay=this.active] The bay.
     * @returns {boolean} Whether its undock can still be cancelled.
     */
    CanCancelUndock(bay = this.active)
    {
        const record = this._bays[bay];
        if (!record || !record.effect || this.kind === "origin") return false;
        return record.undockPending || this._DockerState(record) === "InitalizeUndock";
    }

    /**
     * The hangar's actions, for the type info: CancelUndock only while it can act.
     * @returns {object[]}
     */
    GetTypeInfo()
    {
        const info = super.GetTypeInfo();
        info[3] = { SetShip: "(ship, { bay, entry })", Undock: "(bay)", ...(this.CanCancelUndock() ? { CancelUndock: "(bay)" } : {}) };
        return info;
    }

    /**
     * The hangar's controllers (its own, its overlays' and container
     * children's, such as a `*_docking_ctrl`) and those of the effects
     * driving its ships (the docker; me_generic with `HangarType`).
     *
     * @returns {TnyControllers} The controllers.
     */
    get controllers()
    {
        return this._controllers ??= new TnyControllers(this.hangar, () => this._bays.filter(bay => bay.effect).map(bay => bay.effect));
    }

    /**
     * Takes out of the scene what this hangar put there: the effects driving
     * its ships, ships still dissolving, the hangar object, and the ships it
     * added. Every ship it seated gets its own curves back. The scene itself,
     * and whatever was in it before, stays.
     * @param {object} [options] What Destruct was given.
     */
    OnDestruct(options)
    {
        for (const [ timer, finish ] of this._timers)
        {
            clearTimeout(timer);
            finish();
        }
        this._timers.clear();
        for (const bay of this._bays) if (bay.ship) this._Release(bay, false);
        for (const object of this.GetObjects()) this.RemoveObject(object);
        // The hangar object is this scene's own; the ships are the caller's, and stay alive.
        if (this.hangar !== null) this.hangar.wrapped.Destruct();
    }

    /**
     * Finds the bays from what the built hangar holds.
     */
    _FindBays()
    {
        const root = this.hangar.wrapped;
        const layouts = root.effectChildren.find(child => child.name === "layouts") ?? null;
        const containers = layouts ? layouts.objects : [];
        const bays = [];
        for (const [ size, placement ] of Object.entries(BAY_PLACEMENTS))
            for (const container of containers)
                if (container.name === placement) bays.push(this._Bay(size, container, container.objects[0]));

        if (bays.length)
        {
            this.kind = "layout";
            this._PairExits(bays, containers);
            this._PairCameras(bays);
        }
        else
        {
            const placement = FindLocator(root.locatorSets, "ship_placement");
            this.kind = placement ? "capital" : "origin";
            const bay = { size: this.kind === "capital" ? "capital" : "any", dock: placement ? root : null,
                position: vec3.create(), rotation: quat.create(), exit: null, camera: null }; // alloc: kept by the bay
            if (placement) vec3.copy(bay.position, placement.position);
            const camera = FindLocator(root.locatorSets, "camera_locations");
            if (camera) bay.camera = vec3.clone(camera.position); // alloc: kept by the bay
            bays.push(this._Place(bay));
        }
        this._bays = bays.map((bay, index) => Object.assign(bay, { index, ship: null, effect: null, dockerMachine: null,
            saved: null, undockPending: false, undocking: false, leftDock: false, lastPhase: null, lastCanCancelUndock: null }));
    }

    /**
     * A layout bay: its transform is its placed hull's; its camera point its own transition locator.
     * @param {string} size Bay size category.
     * @param {object} container Authored placement container.
     * @param {object} hull Placed hull supplying the bay transform.
     * @returns {object}
     */
    _Bay(size, container, hull)
    {
        // alloc: kept by the bay
        const bay = { size, dock: container, position: vec3.clone(hull.translation), rotation: quat.clone(hull.rotation),
            exit: null, camera: null };
        const camera = FindLocator(hull.ownedLocatorSets, `${size}_dock_camera_transition_points`);
        if (camera)
        {
            bay.camera = vec3.transformQuat(vec3.create(), camera.position, bay.rotation); // alloc: kept by the bay
            vec3.add(bay.camera, bay.camera, bay.position);
        }
        return this._Place(bay);
    }

    /**
     * Moves a bay from hangar space into world space.
     * @param {object} bay Mutable bay record.
     * @returns {object}
     */
    _Place(bay)
    {
        const world = this.hangar.wrapped.worldTransform;
        const { quat_0 } = TnyHangar.scratch;
        const rotation = mat4.getRotation(quat_0, world);
        vec3.transformMat4(bay.position, bay.position, world);
        quat.multiply(bay.rotation, rotation, bay.rotation);
        if (bay.camera) vec3.transformMat4(bay.camera, bay.camera, world);
        return bay;
    }

    /**
     * Gives each bay its exit point: the parent hulls' `small_dock_exit_points`
     * and `medium_dock_exit_points` sit beside the bay locators, one per bay,
     * paired here by distance (DERIVED; the sets do not share an order). The
     * docker's `docking_cs` `exit_point` takes the bay-local vector to it and
     * its length (TriValueBindings feed them to the undock yaw).
     * @param {object[]} bays Bay records to update.
     * @param {object[]} containers Authored layout containers.
     */
    _PairExits(bays, containers)
    {
        for (const size of Object.keys(BAY_PLACEMENTS))
        {
            const exits = [];
            for (const hull of containers)
            {
                if (hull.name !== "Hull") continue;
                const set = (hull.ownedLocatorSets ?? []).find(each => each.name === `${size}_dock_exit_points`);
                if (!set) continue;
                for (const locator of set.locators)
                {
                    const point = vec3.transformQuat(vec3.create(), locator.position, hull.rotation); // alloc: one per exit, at load
                    vec3.add(point, point, hull.translation);
                    exits.push(vec3.transformMat4(point, point, this.hangar.wrapped.worldTransform));
                }
            }
            const free = exits.slice();
            for (const bay of bays.filter(each => each.size === size))
            {
                if (!free.length) break;
                let best = 0;
                for (let i = 1; i < free.length; i++)
                    if (vec3.distance(free[i], bay.position) < vec3.distance(free[best], bay.position)) best = i;
                const { vec3_0, quat_0 } = TnyHangar.scratch;
                vec3.subtract(vec3_0, free.splice(best, 1)[0], bay.position);
                vec3.transformQuat(vec3_0, vec3_0, quat.invert(quat_0, bay.rotation));
                bay.exit = [ vec3_0[0], vec3_0[1], vec3_0[2], vec3.length(vec3_0) ];
            }
        }
    }

    /**
     * Deathless and AIR hangars keep `*_dock_camera_transition_points` on the
     * hangar's own hull, several locators per set, rather than one on each
     * bay; a bay without its own takes the nearest (DERIVED pairing).
     * @param {object[]} bays Bay records to update.
     */
    _PairCameras(bays)
    {
        const root = this.hangar.wrapped;
        for (const bay of bays)
        {
            if (bay.camera) continue;
            const set = (root.locatorSets ?? []).find(each => each.name === `${bay.size}_dock_camera_transition_points`);
            let best = null, distance = Infinity;
            for (const locator of set ? set.locators : [])
            {
                const { vec3_0 } = TnyHangar.scratch;
                vec3.transformMat4(vec3_0, locator.position, root.worldTransform);
                const d = vec3.distance(vec3_0, bay.position);
                if (d < distance)
                {
                    distance = d;
                    best = locator;
                }
            }
            if (best) bay.camera = vec3.transformMat4(vec3.create(), best.position, root.worldTransform); // alloc: kept by the bay
        }
    }

    /**
     * Ours: a free bay of the ship's size class, else any free bay, else the first of its size.
     * @param {TnyShip} ship Ship wrapper being placed.
     * @returns {number}
     */
    _ChooseBay(ship)
    {
        if (this._bays.length === 1) return 0;
        const sphere = ship.GetBoundingSphere();
        const radius = sphere ? sphere.radius : 0;
        const size = radius < TnyHangar.smallShipRadius ? "small" : "medium";
        const fits = this._bays.filter(bay => bay.size === size);
        const pick = fits.find(bay => !bay.ship) ?? this._bays.find(bay => !bay.ship) ?? fits[0] ?? this._bays[0];
        return pick.index;
    }

    /**
     * Takes over the ship's curves and starts the effect that animates it.
     * Layout and capital bays: the docker writes the ship's
     * `translationCurve.curves[1]` (bay-local) and `modelRotationCurve`; ours
     * is a Tr2CurveCombiner of the bay's position and that offset, which a
     * Tr2TranslationAdapter turns by the bay's rotation (its rotationOffset).
     * Other hangars: me_generic writes `modelTranslationCurve`.
     *
     * Known limit: an attached Destiny ball is detached before the bay saves the ship's curves, so `_Release` gives
     * the ship back without its ball, and the ball cannot be recovered from the bay or the wrapper.
     * @param {object} bay Mutable bay record.
     * @param {TnyShip} ship Ship wrapper being placed.
     * @param {string} entry Entry animation mode.
     * @returns {Promise<void>} Completion of the operation.
     */
    async _Seat(bay, ship, entry)
    {
        const native = ship.wrapped;
        if (ship._ball) ship.SetBall(null);
        bay.saved = { translationCurve: native.translationCurve, rotationCurve: native.rotationCurve,
            modelRotationCurve: native.modelRotationCurve, modelTranslationCurve: native.modelTranslationCurve };
        bay.ship = ship;

        const library = cjs;
        if (this.kind === "origin")
        {
            native.translationCurve = null;
            native.rotationCurve = null;
            native.modelTranslationCurve = new Tr2TranslationAdapter();
            const effect = bay.effect = await library.Fetch(TnyHangar.hangarEffect);
            bay.dockerMachine = TnyHangar.dockerMachine(effect);
            effect.SetParameter("ship", native);
            effect.SetParameter("Hangar", this.hangar.wrapped);
            effect.SetParameter("PostProcess", this.wrapped.postprocess);
            const hangarType = HangarType(effect, this.hangar.identity);
            if (hangarType !== null) effect.SetControllerVariable("HangarType", hangarType);
            effect.SetControllerVariable("skipNextEntryAnimation", entry === "dock" ? 0 : 1);
        }
        else
        {
            const base = new Tr2TranslationAdapter();
            vec3.copy(base.value, bay.position);
            const offset = new Tr2TranslationAdapter();
            quat.copy(offset.rotationOffset, bay.rotation);
            const translation = new Tr2CurveCombiner();
            translation.curves.Append(base);
            translation.curves.Append(offset);
            const rotation = new Tr2CurveConstant();
            quat.copy(rotation.value, bay.rotation);
            native.translationCurve = translation;
            native.rotationCurve = rotation;
            native.modelRotationCurve = new Tr2CurveConstant();
            quat.identity(native.modelRotationCurve.value);

            const { docker: path = TnyHangar.docker } = TnyHangar.defaults[this.hangar.identity.hull] ?? {};
            const effect = bay.effect = await library.Fetch(path);
            bay.dockerMachine = TnyHangar.dockerMachine(effect);
            effect.SetParameter("docking_ship", native);
            effect.SetParameter("docking_dock", bay.dock);
            const docking = effect.curveSets.find(set => set.name === "docking_cs") ?? null;
            if (bay.exit)
            {
                const exit = docking ? docking.curves.find(curve => curve.name === "exit_point") : null;
                if (exit) exit.value.set(bay.exit);
            }
            // Ours: the docker's Y is `input(0)*input(1)+input1+input2+input(2)+input(3)*0`:
            // input(3), the authored lift ShipOffsetY = (radius.y - centre.y) * pi/4 of the
            // ship's shape ellipsoid, is multiplied by 0, and input3 (shapeEllipsoidRadius.y)
            // is not read, so the ship's origin sits on the pad and its lower half sinks.
            // That lift goes on the model translation, which nothing in the docker writes.
            const lift = new Tr2TranslationAdapter();
            vec3.set(lift.value, 0, (native.shapeEllipsoidRadius[1] - native.shapeEllipsoidCenter[1]) * Math.PI / 4, 0);
            native.modelTranslationCurve = lift;
            effect.SetControllerVariable("isCapital", bay.size === "capital" ? 1 : 0);
            effect.SetControllerVariable("docked", entry === "dock" ? 0 : 1);
            if (entry === "appear") effect.SetControllerVariable("skinChange", 1);
        }
        if (bay.ship !== ship) return;
        this.wrapped.objects.Append(bay.effect);
        bay.effect.StartControllers();
    }

    /**
     * Takes a ship out of its bay. Dissolving, the docker runs `materialize` 0
     * and, after the docker's `dematerializationDuration`, the ship leaves the
     * scene if this hangar added it; otherwise it leaves the bay at once. A
     * ship that stays has its own curves back. Given `onReleased`, the release
     * calls it once done, in place of taking the ship out of the scene: a skin
     * change ends the ship there.
     * @param {object} bay Mutable bay record.
     * @param {boolean} dissolve Whether to remove the ship after its dissolve animation.
     * @param {Function|null} [onReleased=null] Called once the ship has left the bay, instead of RemoveObject.
     * @returns {void} Completion of the operation.
     */
    _Release(bay, dissolve, onReleased = null)
    {
        const { ship, effect, saved } = bay;
        bay.ship = bay.effect = bay.dockerMachine = bay.saved = null;
        bay.undockPending = bay.undocking = bay.leftDock = false;
        const finish = () =>
        {
            if (effect) this.wrapped.objects.DestructItem(effect);
            Object.assign(ship.wrapped, saved);
            if (onReleased !== null) onReleased();
            else if (dissolve && this._objects.includes(ship)) this.RemoveObject(ship);
        };
        const seconds = dissolve && effect ? GetVariable(effect.controllers, "dematerializationDuration") : null;
        if (seconds === null || this.kind === "origin") return finish();
        effect.SetControllerVariable("materialize", 0);
        const timer = setTimeout(() =>
        {
            this._timers.delete(timer);
            finish();
        }, seconds * 1000);
        this._timers.set(timer, finish);
    }

    /**
     * The skin-change overlays: none for a ship in a bay, whose change is the docker's; else as in space.
     * @param {TnyShip} old The ship being changed.
     * @returns {Promise<import("../trinity/eve/overlays/EveMeshOverlayEffect.js").EveMeshOverlayEffect[]>} The copies.
     */
    _FetchSkinChangeOverlays(old)
    {
        if (this._bays.some(record => record.ship === old)) return Promise.resolve([]);
        return super._FetchSkinChangeOverlays(old);
    }

    /**
     * A skin change in a bay is the docker's: the old ship dissolves out of its bay (`_Release`) while the new one
     * is seated in the same bay and fades in (`SetShip`, entry "appear", the docker's `skinChange`). The old ship
     * ends as soon as its release has given it back its own curves, in the same call, so it never shows with them;
     * the change completes once the new ship is seated too. If seating fails, the new ship leaves the bay and the
     * change fails; the old ship still dissolves, and its wrapper is destructed once its release has ended it. A
     * ship in no bay changes as it would in space.
     *
     * @param {TnyShip} old The ship being changed.
     * @param {TnyShip} next The new ship, in this scene and hidden.
     * @param {import("../trinity/eve/overlays/EveMeshOverlayEffect.js").EveMeshOverlayEffect[]} copies The overlay
     *   copies for the space transition; none for a seated ship.
     * @param {Function} finish Completes the change.
     * @param {function(Error): void} fail Fails the change: ends the new ship and calls onError.
     */
    _StartSkinChange(old, next, copies, finish, fail)
    {
        const bay = this._bays.find(record => record.ship === old);
        if (!bay)
        {
            super._StartSkinChange(old, next, copies, finish, fail);
            return;
        }
        const display = old.wrapped.display;
        const released = new Promise(resolve => this._Release(bay, true, () =>
        {
            this._DestructObject(old.wrapped);
            resolve();
        }));
        const seated = this.SetShip(next, { bay: bay.index, entry: "appear" }).then(() =>
        {
            next.wrapped.display = display;
            next.wrapped.OnModified("display");
        });
        Promise.all([ released, seated ]).then(() => finish(), error =>
        {
            if (bay.ship === next) this._Release(bay, false);
            // The old ship's dissolve runs on, and its release ends the native; its wrapper goes with it.
            released.then(() =>
            {
                const index = this._objects.indexOf(old);
                if (index !== -1) this._objects.splice(index, 1);
                old.Destruct();
            });
            fail(error);
        });
    }

    /**
     * Builds a hangar from its DNA and its scene, and finds its bays.
     *
     * @param {object} options
     * @param {string} options.dna The hangar's DNA (hangars have graphicIDs, no typeIDs).
     * @param {string} [options.scene] A scene path; omitted, the hull's default, else an empty sunless scene.
     * @param {boolean} [options.awaitResources=false] Resolve once the hangar's resources have loaded.
     * @returns {Promise<TnyHangar>} The hangar scene.
     */
    static async fetch({ dna, scene, awaitResources = false } = {})
    {
        const library = cjs;
        const hangar = await FetchHangar(dna, awaitResources);
        const path = scene ?? (TnyHangar.defaults[hangar.identity.hull] ?? {}).scene ?? null;
        const result = TnyHangar.fromWrapped(path ? await library.Fetch(path) : TnyHangar.createSunlessScene());
        result._AddHangar(hangar);
        return result;
    }

    /**
     * Builds a hangar from its DNA into a space scene the caller already
     * draws, and finds its bays: fetch's work without a scene of its own. The
     * scene's values (sun, ambient, environment maps, post process) stay as
     * the caller set them; `TnyHangar.defaults[hull].scene` names the
     * hangar's own. Destruct takes out only what the hangar added.
     *
     * @param {EveSpaceScene} scene The caller's live scene.
     * @param {object} options
     * @param {string} options.dna The hangar's DNA (hangars have graphicIDs, no typeIDs).
     * @param {boolean} [options.awaitResources=false] Resolve once the hangar's resources have loaded.
     * @returns {Promise<TnyHangar>} The hangar, over the caller's scene.
     * @throws {TypeError} When the scene is no live EveSpaceScene.
     */
    static async fetchInto(scene, { dna, awaitResources = false } = {})
    {
        const result = TnyHangar.fromWrapped(scene);
        result._AddHangar(await FetchHangar(dna, awaitResources));
        return result;
    }

    /**
     * Adds the hangar object to the scene and finds its bays.
     * @param {TnyStationary} hangar The hangar object.
     */
    _AddHangar(hangar)
    {
        this.hangar = hangar;
        this.AddObject(hangar);
        this._FindBays();
    }

    /**
     * An empty space scene with the sun off: the hangar's own lights light it.
     * @returns {EveSpaceScene}
     */
    static createSunlessScene()
    {
        const scene = new EveSpaceScene();
        scene.Initialize(Tr2RenderContext_GetMainThreadRenderContext());
        vec3.set(scene.sunDiffuseColor, 0, 0, 0);
        vec3.set(scene.sunDiffuseColorWithDynamicLights, 0, 0, 0);
        return scene;
    }

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnyHangar";

    /**
     * The known hangars by hull: a display name, the SDE graphic and the DNA
     * it gives, the hangar's own scene and, for Deathless, its docker. A hull
     * not listed gets an empty sunless scene and `docker`. Which Upwell scene
     * goes with which Upwell hangar, and which Deathless scene with which hull,
     * are client choices (DERIVED here).
     * @type {object}
     */
    static defaults = {
        ah1: { name: "Amarr Hangar", graphicID: 24407, dna: "ah1:amarrbase:amarr:layout?hangar_announcements",
            scene: "res:/dx9/model/hangar/amarr/ah1/ah1_scene.black" },
        ch1: { name: "Caldari Hangar", graphicID: 24408, dna: "ch1:caldaribase:caldari:layout?hangar_announcements",
            scene: "res:/dx9/model/hangar/caldari/ch1/ch1_scene.black" },
        gh1: { name: "Gallente Hangar", graphicID: 24409, dna: "gh1:gallentebase:gallente:layout?hangar_announcements",
            scene: "res:/dx9/model/hangar/gallente/gh1/gh1_scene.black" },
        mh1: { name: "Minmatar Hangar", graphicID: 24410, dna: "mh1:minmatarbase:minmatar:layout?hangar_announcements",
            scene: "res:/dx9/model/hangar/minmatar/mh1/mh1_scene.black" },
        chjita: { name: "Jita Hangar", graphicID: 24525, dna: "chjita:caldarinavy:caldari:layout?hangar_announcements",
            scene: "res:/dx9/model/hangar/caldari/chjita/chjita_scene.black" },
        airh1: { name: "AIR Hangar", graphicID: 25044, dna: "airh1:air:caldari:layout?hangar_announcements",
            scene: "res:/dx9/model/hangar/air/airh1/airh1_scene.black" },
        airh2: { name: "AIR Hangar 2", graphicID: 33091, dna: "airh2:air_interior:generic:layout?library_generic",
            scene: "res:/dx9/model/hangar/air/airh2/airh2_scene.black" },
        gensh1_t1a: { name: "Generic Hangar", graphicID: 24411, dna: "gensh1_t1a:upwell:generic",
            scene: "res:/dx9/model/hangar/generic/standard/gensh1/gensh1_scene.black" },
        gench1_t1a: { name: "Generic Capital Hangar", graphicID: 24412, dna: "gench1_t1a:upwell:generic",
            scene: "res:/dx9/model/hangar/generic/capital/gench1/gench1_scene.black" },
        mgenh_ow01: { name: "Upwell Hangar", graphicID: 25235, dna: "mgenh_ow01:upwell_interior:generic:layout?upwell_hangar;hangar_announcements",
            scene: "res:/dx9/model/hangar/modular/scene/upwell_hangar_scene_01a.black" },
        mgenh_ch01: { name: "Upwell Capital Hangar", graphicID: 25568, dna: "mgenh_ch01:upwell_interior:generic:layout?upwell_capitalhangar",
            scene: "res:/dx9/model/hangar/modular/scene/upwell_hangar_scene_01a.black" },
        mdeha01: { name: "Deathless Hangar", graphicID: 26303, dna: "mdeha01:deathless:angel:layout?deathless_hangar",
            scene: "res:/dx9/model/hangar/modular/scene/deathless_hangar_scene_01.black",
            docker: "res:/dx9/model/hangar/shared/docker/multieffect_docker_01a_deathless.black" },
        mdeha03: { name: "Deathless Hangar 2", graphicID: 26356, dna: "mdeha03:deathless:minmatar:layout?deathless_hangar",
            scene: "res:/dx9/model/hangar/modular/scene/deathless_hangar_scene_02.black",
            docker: "res:/dx9/model/hangar/shared/docker/multieffect_docker_01a_deathless.black" }
    };

    /**
     * The docker for a layout-built or capital hangar whose hull lists none.
     * @type {string}
     */
    static docker = "res:/dx9/model/hangar/shared/docker/multieffect_docker_01a.black";

    /**
     * The effect that animates a ship in a hangar without bays.
     * @type {string}
     */
    static hangarEffect = "res:/dx9/model/hangar/shared/fx/me_generic_hangar_vfx_01a.black";

    /**
     * Ours: when SetShip is given no bay, a ship whose bounding sphere is
     * smaller than this takes a small bay, otherwise a medium one. Nothing in
     * Carbon or the content chooses a bay by size; the client does.
     * @type {number}
     */
    static smallShipRadius = 100;

    /**
     * Reusable synchronous math scratch; callers must not retain its values.
     * @type {object}
     */
    static scratch = { vec3_0: vec3.create(), quat_0: quat.create() };

}

/**
 * Builds a hangar object from its DNA through the library and wraps it. A hangar is no type, so its identity comes
 * from the DNA alone, with no service lookup.
 * @param {string} dna The hangar's DNA.
 * @param {boolean} awaitResources Resolve once its resources have loaded.
 * @returns {Promise<TnyStationary>} The hangar object.
 */
async function FetchHangar(dna, awaitResources)
{
    return TnyStationary.fromWrapped(await cjs.Fetch(dna, { awaitResources }), { dna });
}

/**
 * The first locator of a named set, or null.
 * @param {object[]|null} sets Authored locator sets.
 * @param {string} name Member or registration name.
 * @returns {object|null}
 */
function FindLocator(sets, name)
{
    const set = (sets ?? []).find(each => each.name === name);
    return set ? set.locators[0] ?? null : null;
}

/**
 * A controller variable's value, or null when no controller has it.
 * @param {object[]} controllers Native controllers to inspect.
 * @param {string} name Member or registration name.
 * @returns {number|null}
 */
function GetVariable(controllers, name)
{
    for (const controller of controllers)
    {
        const variable = controller.variables.find(each => each.name === name);
        if (variable) return variable.value;
    }
    return null;
}

/**
 * me_generic's `HangarType` for a hangar, from the variable's own
 * `enumValues` ("Default = 0, AmarrBase = 1, ..., AirBase = 7, ..."): the
 * entry named after the hangar's faction, or its faction or race plus "Base"
 * (amarrbase → AmarrBase, air → AirBase, caldari → CaldariBase). Only the
 * light-rig loader tells the racial values apart. Null when none matches,
 * leaving the default.
 * @param {object} effect Multi-effect supplying hangar controller variables.
 * @param {object} identity Explicit identity and provenance for the operation.
 * @returns {number|null}
 */
function HangarType(effect, identity)
{
    let enumValues = "";
    for (const controller of effect.controllers)
    {
        const variable = controller.variables.find(each => each.name === "HangarType");
        if (variable) enumValues = variable.enumValues;
    }
    const entries = new Map(parseEnumValues(enumValues).map(({ name, value }) => [ name.toLowerCase(), value ]));
    for (const candidate of [ identity.faction, identity.faction && `${identity.faction}base`, identity.race && `${identity.race}base` ])
        if (candidate && entries.has(candidate.toLowerCase())) return entries.get(candidate.toLowerCase());
    return null;
}
