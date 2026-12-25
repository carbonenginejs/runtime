import { BeClasses } from "#exposure/registry";
import { meta, type } from "#schema";
import { ClassInfo } from "#exposure/ClassInfo";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { INotify } from "#exposure/interfaces/INotify";
import { Copier } from "#exposure/Copier";
import { cjs } from "../../core/CjsLibrary.js";
import { EveTurretSet } from "../../trinity/eve/attachment/turrets/EveTurretSet.js";
import { EveSpaceObject2 } from "../../trinity/eve/spaceObject/EveSpaceObject2.js";

/** Weapon locators by family, as Graphene's fitting groups them: `locator_turret_3a` is turret slot 3. */
const LOCATOR = /^locator_(turret|launcher|missile|xl|atomic|chain|bomb)_(\d+)[a-z]$/i;
const FAMILIES = { turret: "turrets", launcher: "launchers", missile: "launchers", xl: "xlTurrets", atomic: "atomics", chain: "chains", bomb: "bombs" };

/**
 * One weapon slot on a mobile object: the authored locators of one family and
 * number (`locator_turret_1a`, `locator_turret_1b`, ...). Ours, after ccpwgl's
 * TnySlot and Graphene's TrinityFitting (our own code in both). Writing
 * `resPath` mounts or (with "") unmounts; the actions are methods.
 */
@meta.define({
  name: "TnySlot",
  interfaces: [ INotify ],
  members: [
    [ meta.ATTR, "family", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "number", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "mounts", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "locatorName", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "resPath", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "faction", meta.READWRITE | meta.NOTIFY | meta.PERSIST ]
  ]
})
export class TnySlot extends ICjsGraphRoot
{

    /**
     * "turrets", "launchers", "xlTurrets", "atomics", "chains" or "bombs".
     * @type {string|null}
     */
    @type.string
    family = "";

    /**
     * The slot number in its family.
     * @type {number|null}
     */
    @type.int32
    number = 0;

    /**
     * How many locators (turret mounts) the slot has.
     * @type {number|null}
     */
    @type.int32
    mounts = 0;

    /**
     * The locator name prefix the turret set binds to (`locator_turret_`).
     * @type {string|null}
     */
    @type.string
    locatorName = "";

    /**
     * The mounted EveTurretSet's resource path; "" when empty. Writing it mounts or unmounts.
     * @type {string|null}
     */
    @type.string
    resPath = "";

    /**
     * A SOF faction for the weapon's colours; "" paints it with the ship's DNA.
     * @type {string|null}
     */
    @type.string
    faction = "";

    /**
     * The TnyMobile this slot belongs to.
     * @type {TnyMobile|null}
     */
    owner = null;

    /**
     * Called with a member's name once the slot handled a change; set by a UI.
     * @type {Function|null}
     */
    _onModified = null;

    /**
     * The slot's EveTurretSet; an empty, hidden one reserves the slot's place.
     * @type {object|null}
     */
    _set = null;

    /**
     * The path actually mounted.
     * @type {string}
     */
    _mounted = "";

    /**
     * Increases on each mount or unmount, so a slower earlier mount does not land.
     * @type {number}
     */
    _generation = 0;

    /** Resource path of the current acquisition, including one still loading. @type {string} */
    _requested = "";

    /** Faction selected by Mount, separate from a pending editor write. @type {string} */
    _faction = "";

    /** Acquisition or repaint completion shared by repeated mounts. @type {Promise<boolean>|null} */
    _promise = null;

    /**
     * `resPath` or `faction` changed: mount, remount or unmount, and tell the
     * UI once that has finished. A failed replacement leaves the slot empty
     * and announces the cleared resource path.
     *
     * @param {string} name The member.
     * @returns {boolean} True.
     * @adapted the graph root's OnModified dispatches to this per-member body.
     */
    _OnNotifyMember(name)
    {
        if (name !== "resPath" && name !== "faction")
        {
            if (this._onModified) this._onModified(name);
            return true;
        }
        const work = this.resPath ? this.Mount(this.resPath, this.faction) : Promise.resolve(this.Unmount());
        work.then(mounted =>
        {
            if (this._onModified) this._onModified(mounted === false ? "resPath" : name);
        }, error =>
        {
            console.error(`TnySlot ${this.locatorName}${this.number} mount failed`, error);
            this.resPath = this._mounted;
            if (this._onModified) this._onModified("resPath");
        });
        return true;
    }

    /**
     * Mounts a weapon, sharing acquisition for the same path. A different path
     * first unmounts the old weapon; a failed replacement leaves the slot empty.
     * Same-path faction changes repaint without loading another turret set;
     * a failed repaint keeps the set and does not undo partial material changes.
     * Follows ccpwgl TnySlot.Mount, awaiting this backend's firing and SOF work
     * before completion. A superseded operation answers false.
     *
     * @param {string} resPath Resource path, or an empty string to unmount.
     * @param {string} [faction=this.faction] Faction override; empty uses the owner's DNA.
     * @returns {Promise<boolean>} Whether the requested weapon became active.
     */
    async Mount(resPath, faction = this.faction)
    {
        const factionChanged = this._faction !== faction;
        this.faction = this._faction = faction;
        if (!resPath)
        {
            this.Unmount();
            return false;
        }
        if (this._requested === resPath && !factionChanged && this._promise) return this._promise;

        const replacing = this._requested !== resPath;
        let work;
        if (replacing)
        {
            this.Unmount();
            this.resPath = this._requested = resPath;
            work = this._Mount(resPath);
        }
        else
        {
            const generation = this._generation;
            work = Promise.resolve(this._promise).then(async () =>
            {
                if (generation !== this._generation || this._mounted !== resPath) return false;
                await this._Paint(this._set, faction);
                return generation === this._generation;
            });
        }

        const generation = this._generation;
        const promise = work.catch(error =>
        {
            if (generation === this._generation)
            {
                if (replacing) this.Unmount();
                else if (this._promise === promise) this._promise = null;
                console.error(`TnySlot ${this.locatorName}${this.number} mount failed`, error);
            }
            return false;
        });
        this._promise = promise;
        return promise;
    }

    /**
     * Mounts a turret set: loads it and its firing effect through the library,
     * gives the ship its own copies, paints it with a faction or the ship's
     * DNA through the SOF, and binds it to this slot's locators.
     *
     * @returns {Promise<boolean>} False when a later change superseded this one.
     * @param {string} resPath Resource path to acquire.
     */
    async _Mount(resPath)
    {
        const library = cjs;
        const generation = this._generation;
        const set = await this._Load(library, resPath, EveTurretSet);
        if (generation !== this._generation) return false;
        if (set.firingEffectResPath) set.SetFiringEffect(await this._Load(library, set.firingEffectResPath));
        if (generation !== this._generation) return false;
        await this._Paint(set, this.faction);
        if (generation !== this._generation) return false;

        this._Place(set);
        this._mounted = resPath;
        set.EnterStateIdle();
        return true;
    }

    /**
     * Takes the weapon off and invalidates pending acquisition/repainting,
     * leaving a hidden native set so later slots keep their positions.
     */
    Unmount()
    {
        ++this._generation;
        this.resPath = this._requested = "";
        this._promise = null;
        if (!this._mounted) return;
        this._set.EnterStateIdle();
        const empty = new EveTurretSet();
        empty.display = false;
        this._Place(empty);
        this._mounted = "";
    }

    /**
     * Paints a turret through the existing SOF doors.
     * @param {EveTurretSet} set Turret set to paint.
     * @param {string} faction Faction override; empty uses the owner's DNA.
     * @returns {Promise<void>} Material preparation completion.
     */
    async _Paint(set, faction)
    {
        const dna = this.owner.identity ? this.owner.identity.dna : null;
        if (faction) await cjs.sof.SetupTurretMaterialFromFaction(set, faction);
        else if (dna) await cjs.sof.SetupTurretMaterialFromDNA(set, dna);
    }

    /**
     * Aims the weapon at an object, or at a point near the ship when none is
     * given (Graphene's preview aims at a point eight radii out).
     *
     * @param {import("./TnySpaceObject.js").TnySpaceObject|null} [target=null] What to aim at.
     */
    SetTarget(target = null)
    {
        const set = this._Mounted();
        const aim = target ? target.wrapped : this._Point();
        if (aim === this.owner.wrapped) throw new Error("A weapon cannot target its own ship.");
        if (!set.SetTargetObject(aim)) throw new Error("The object cannot be targeted.");
        set.EnterStateTargeting();
    }

    /**
     * Fires one volley at the current target (EveTurretSet.EnterStateFiring),
     * targeting a point first if there is none.
     *
     * @returns {boolean} Whether the set entered firing.
     */
    Fire()
    {
        const set = this._Mounted();
        if (!set.GetTargetObject()) this.SetTarget();
        return set.EnterStateFiring();
    }

    /**
     * Returns the weapon to idle.
     */
    Idle()
    {
        this._Mounted().EnterStateIdle();
    }

    /**
     * Plays the reload state.
     */
    Reload()
    {
        this._Mounted().EnterStateReloading();
    }

    /**
     * Packs the weapon away.
     */
    Deactivate()
    {
        this._Mounted().EnterStateDeactive();
    }

    /**
     * The actions that work on this slot now, with signatures: only Mount by
     * value when empty, the weapon's actions when one is mounted.
     *
     * @returns {object} Method names to signatures.
     */
    GetMethods()
    {
        return this._mounted ? { SetTarget: "(target)", Fire: "()", Idle: "()", Reload: "()", Deactivate: "()" } : {};
    }

    /**
     * Detaches the UI.
     * @param {object} [options] What Destruct was given.
     */
    OnDestruct(options)
    {
        this._onModified = null;
    }

    /**
     * The mounted set, or an error when the slot is empty.
     * @returns {EveTurretSet|null}
     */
    _Mounted()
    {
        if (!this._mounted) throw new Error(`Slot ${this.locatorName}${this.number} has no weapon.`);
        return this._set;
    }

    /**
     * Loads a resource and returns this ship's own copy (resMan shares the loaded one).
     * @param {object} library The library (`cjs`), used for resource acquisition.
     * @param {string} path Resource or collection path.
     * @param {Function|null} [Type] Required native class, or null to accept the loaded type.
     * @returns {Promise<object>}
     */
    async _Load(library, path, Type = null)
    {
        const loaded = await library.Fetch(path);
        if (Type && !BeClasses.DynamicCast(loaded, Type)) throw new TypeError(`${path} is not an ${ClassInfo.exposeToBlue(Type).classId}.`);
        return new Copier().CloneTo(loaded);
    }

    /**
     * Puts a set in this slot's place in the ship's turretSets, reserving
     * every slot first so clearing one never moves a later weapon (native
     * non-turret mounting assigns slots by order; Graphene's Reserve).
     * @param {EveTurretSet} set Turret set to place in the reserved slot.
     */
    _Place(set)
    {
        const ship = this.owner.wrapped;
        for (const slot of this.owner.slots) if (!slot._set) slot._Reserve();
        set.locatorName = this.locatorName;
        set.slotNumber = this.number;
        const index = ship.turretSets.indexOf(this._set);
        ship.turretSets.Replace(index, set);
        this._set = set;
        ship.RebuildTurretPositions();
    }

    /**
     * Adds an empty, hidden set for this slot.
     */
    _Reserve()
    {
        const set = new EveTurretSet();
        set.display = false;
        set.locatorName = this.locatorName;
        set.slotNumber = this.number;
        this.owner.wrapped.turretSets.Append(set);
        this._set = set;
    }

    /**
     * A point near the ship to aim at when no target is given.
     * @returns {EveSpaceObject2}
     */
    _Point()
    {
        const ship = this.owner.wrapped, point = new EveSpaceObject2();
        const position = point.worldPosition;
        ship.GetWorldPosition(position);
        position[0] += Math.max(ship.GetRadius() * 8, 1000);
        point.modelWorldPosition.set(position);
        point.worldTransform.set([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, position[0], position[1], position[2], 1 ]);
        return point;
    }

    /**
     * Groups an object's weapon locators into slots, ordered by family and number.
     *
     * @param {import("./TnyMobile.js").TnyMobile} owner The wrapper.
     * @returns {TnySlot[]} The slots.
     */
    static discover(owner)
    {
        const slots = new Map();
        for (const locator of owner.wrapped.locators)
        {
            const match = LOCATOR.exec(locator.GetName());
            if (!match) continue;
            const id = `locator_${match[1]}_${match[2]}`;
            if (!slots.has(id)) slots.set(id, Object.assign(new TnySlot(), { owner, family: FAMILIES[match[1].toLowerCase()], number: Number(match[2]), locatorName: `locator_${match[1]}_` }));
            slots.get(id).mounts++;
        }
        return [ ...slots.values() ].sort((a, b) => a.family.localeCompare(b.family) || a.number - b.number);
    }

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnySlot";

}
