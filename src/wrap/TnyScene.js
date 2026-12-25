import { BeClasses } from "#exposure/registry";
import { ClassInfo } from "#exposure/ClassInfo";
import { meta, type } from "#schema";
import { VarEntry } from "#exposure/VarEntry";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { INotify } from "#exposure/interfaces/INotify";
import { mat4 } from "#math/mat4";
import { blue } from "../blue/index.js";
import { cjs } from "../core/CjsLibrary.js";
import { EveSpaceScene } from "../trinity/eve/scene/EveSpaceScene.js";
import { ContinueOnMainThread } from "../trinity/core/continueOnMainThread.js";
import { TnySpaceObject } from "./objects/TnySpaceObject.js";
import { TnyMobile } from "./objects/TnyMobile.js";
import { TnyShip } from "./objects/TnyShip.js";
import { TnyStationary } from "./objects/TnyStationary.js";
import { TnyOverlays } from "./objects/TnyOverlays.js";
import { Tr2PostProcess2 } from "../trinity/postProcess/Tr2PostProcess2.js";

/** The prefix of the skin-change overlay's bindings that drive the old ship; the rest drive the new one. */
const OLD = "old_";

/** Every row origin, ours as well as Carbon's. */
const ALL_ROWS = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

/**
 * Where a skin change finds its new object: a type in one of its skins, resolved through the client's API service,
 * or a DNA.
 * @typedef {{typeID: number, skinID: number}|{dna: string}} TnySkinSource
 */

/**
 * Application wrapper over an existing space scene: its membership, post
 * process and values. A graph class like the object wrappers: `GetValues`,
 * `SetValues`, `GetTypeInfo`, and `_onModified(name)` after a change.
 */
@meta.define({
  name: "TnyScene",
  interfaces: [ INotify ],
  members: [
    [ meta.ATTR, "ballpark", meta.READWRITE | meta.NOTIFY ]
  ]
})
export class TnyScene extends ICjsGraphRoot
{

    /**
     * EveSpaceScene.ballpark (IEveBallpark): the scene shifts its origin by
     * the ballpark's reference point each frame (EveUpdateContext.UpdateOrigin),
     * so the world moves past the ego ball. Null when unset; the host owns the
     * park (the runtime never imports Destiny).
     * @adapted Tny reads the native EveSpaceScene READWRITE member without saving it.
     * @returns {object|null} The host's ballpark.
     */
    @type.object.ref("IEveBallpark")
    get ballpark()
    {
        return this.wrapped === null ? null : this.wrapped.ballpark;
    }

    /**
     * Changes the borrowed scene's live ballpark link.
     * @adapted Tny forwards the native EveSpaceScene READWRITE member.
     * @param {object|null} value The host's ballpark.
     */
    set ballpark(value)
    {
        this.wrapped.ballpark = value;
    }

    /**
     * Existing scene graph; native lists retain their own admission and notifications.
     * @type {EveSpaceScene|null}
     */
    wrapped = null;

    /**
     * Why each unsupported value is unavailable, by name; absent when it is available.
     * @type {Map}
     */
    _unavailable = new Map();

    /**
     * The UI's change handler, called with a member's name; null when none.
     * @type {Function|null}
     */
    _onModified = null;

    /**
     * The UI's type-info change handler; null when none.
     * @type {Function|null}
     */
    _onTypeInfoModified = null;

    /**
     * The wrappers added through AddObject.
     * @type {Array}
     */
    _objects = [];

    /**
     * The template SetPostProcess loaded, or null while the authored one is in use.
     * @type {object|null}
     */
    postProcessPath = null;

    /**
     * The post process captured on the first SetPostProcess call; null is a valid authored value.
     * @type {object|null}
     */
    _authoredPostProcess = null;

    /**
     * Whether SetPostProcess has captured the authored value.
     * @type {boolean}
     */
    _hasAuthoredPostProcess = false;

    /**
     * The wrappers whose skin change is running; a second change of one is refused.
     * @type {Set<TnySpaceObject>}
     */
    _changing = new Set();

    /**
     * @adapted Tny lists every row of its chain in walk order, a later row of a name replacing the earlier, and includes its live ballpark accessor.
     * Carbon's type info shape for this scene: class `TnyScene`, its Tny layers
     * as interfaces, and its members.
     *
     * @returns {Array<object>} `[classInfo, interfaces, members, methods]`.
     */
    GetTypeInfo()
    {
        const className = ClassInfo.exposeToBlue(this.constructor).classId;
        const classInfo = { module: "tny", classname: className, description: "", autovar: 0, signatures: {} };
        // The class id of every class on the prototype chain with its own record, root first.
        const interfaces = {};
        const names = [];
        for (let type = this.constructor; typeof type === "function"; type = Object.getPrototypeOf(type))
        {
            const info = ClassInfo.getData(type);
            if (info && info.classId.startsWith("Tny") && !names.includes(info.classId)) names.unshift(info.classId);
        }
        for (const name of names) interfaces[name] = 0;
        const members = {};
        const ballpark = ClassInfo.exposeToBlue(TnyScene).memberTable.find(member => member.key === "ballpark");
        const rows = ClassInfo.exposeToBlue(this.constructor).GetEntries(ClassInfo.allEditFlags, ALL_ROWS);
        // Every row of the chain; ballpark, the one property listed, joins them when no row has its name.
        const visibleRows = rows.some(member => member.name === ballpark.name) ? rows : [ ballpark, ...rows ];
        for (const member of visibleRows)
        {
            if (member.role === "property" && member !== ballpark) continue;
            const reason = this._unavailable.get(member.key) ?? null;
            const { min = null, max = null } = member.ui ?? {};
            members[member.name] = { type: VarEntry.typeNameOf(member), iid_name: "", iid_ver: 0, description: "",
                editflags: meta.READWRITE | meta.NOTIFY, min, max, choosers: null,
                available: reason === null, reason };
        }
        return [ classInfo, interfaces, members, {} ];
    }

    /**
     * A value changed: ignore it when unavailable, clamp it, push it to the scene, then tell the UI.
     * @adapted Tny forwards live scene writes and tells its UI listener.
     * @param {string} name Member or registration name.
     * @returns {boolean}
     * @adapted the graph root's OnModified dispatches to this per-member body.
     */
    _OnNotifyMember(name)
    {
        if (this._unavailable.has(name))
        {
            this[name] = null;
            return true;
        }
        if (typeof this[name] === "number") this[name] = TnySpaceObject.clamp(this.constructor, name, this[name]);
        if (name === "ballpark") this.wrapped.ballpark = this.ballpark;
        if (this._onModified) this._onModified(name);
        return true;
    }

    /**
     * Acquires a space object, wraps it in the most specific wrapper, starts
     * its controllers and adds it to this scene unless requested as a preload.
     *
     * @param {object} options `TnySpaceObject.fetch` options: one of `dna`, `resPath` or `typeID` (with `skinID`),
     *   and `awaitResources`, `name`, `values`.
     * @param {Function|null} [onProgress=null] Resource progress callback; implies waiting.
     * @param {boolean} [doNotAdd=false] Return the wrapper without changing scene membership.
     * @returns {Promise<TnySpaceObject>} The acquired wrapper.
     * @throws {TypeError} When the object is no space object.
     */
    async Fetch(options = {}, onProgress = null, doNotAdd = false)
    {
        const acquired = await TnySpaceObject.acquire(options, onProgress);
        const Wrapper = TnyScene.wrappers.find(Candidate => BeClasses.DynamicCast(acquired.object, Candidate.wrappedClass));
        if (!Wrapper) throw new TypeError("TnyScene.Fetch requires a live EveSpaceObject2.");
        const wrapper = Wrapper.fromWrapped(acquired.object, acquired.options);
        if (!doNotAdd) this.AddObject(wrapper);
        return wrapper;
    }

    /**
     * Adds a space object through the native scene list, once. The scene owns registration.
     * @param {TnySpaceObject} object Object to add.
     * @returns {boolean} True when newly added; false when already present.
     */
    AddObject(object)
    {
        this._ValidateObject(object);
        const objects = this.wrapped.objects;
        if (objects.indexOf(object.wrapped) !== -1) return false;
        if (!objects.Append(object.wrapped)) throw new TypeError("The scene rejected the object.");
        this._objects.push(object);
        return true;
    }

    /**
     * Removes membership without destroying the object or its resources.
     * @param {TnySpaceObject} object Object to remove.
     * @returns {boolean} Whether the ship was present and removed.
     */
    RemoveObject(object)
    {
        this._ValidateObject(object);
        const objects = this.wrapped.objects;
        const index = objects.indexOf(object.wrapped);
        // BlueList.Remove(-1) clears the list, so absence must never reach it.
        if (index === -1 || !objects.Remove(index)) return false;
        // An object put in the scene some other way was never one of this wrapper's.
        const own = this._objects.indexOf(object);
        if (own !== -1) this._objects.splice(own, 1);
        return true;
    }

    /**
     * Changes a ship's skin: builds a new ship from the source, sets the old ship's state on it, plays the
     * transition and ends the old ship. The new ship gets a new wrapper, with a fresh identity, handed to
     * `onCompleted`; the old wrapper is destructed. While one change of a ship runs, a second is refused with
     * `onError`. A failure calls `onError` and ends the new ship; one before the transition starts leaves the old
     * ship as it was.
     *
     * The new object waits for its resources in this scene, hidden. Once its geometry is good it takes the old
     * object's controller variables and banner paths, then is wrapped with the old wrapper's class, its name and
     * the rows of `skinChangeValues`, and its weapon slots mount what the old ones held. `_StartSkinChange` then
     * plays the transition.
     *
     * Ours: Carbon has no skin change. It is built from Carbon's doors: SetControllerVariable,
     * Tr2ExternalParameter, AddOverlayEffect, TriCurveSet.StopAfterWithCallback and ContinueOnMainThread.
     *
     * @param {TnyShip} ship The ship to change, in this scene.
     * @param {TnySkinSource} source What to build.
     * @param {function(TnyShip): void} onCompleted Called with the new ship once the old one has ended.
     * @param {function(Error): void} onError Called when the change is refused or fails.
     */
    ChangeSkin(ship, source, onCompleted, onError)
    {
        if (this._changing.has(ship))
        {
            onError(new Error("TnyScene.ChangeSkin: the ship's skin is already changing."));
            return;
        }
        this._changing.add(ship);

        let next = null;
        const fail = error =>
        {
            this._changing.delete(ship);
            if (next !== null)
            {
                // Motion the new ship shares with the old one leaves it before DestructItem ends what it owns.
                next.wrapped.translationCurve = null;
                next.wrapped.rotationCurve = null;
                this._DestructObject(next.wrapped);
                this._objects.splice(this._objects.indexOf(next), 1);
                next.Destruct();
            }
            onError(error);
        };
        this._LoadSkin(ship, source).then(loaded =>
        {
            next = loaded.next;
            this._objects.push(next);
            const finish = () => this._CompleteSkinChange(ship, next, onCompleted);
            this._StartSkinChange(ship, next, loaded.copies, finish, fail);
        }).catch(fail);
    }

    /**
     * Builds, loads and wraps the new object for ChangeSkin, and fetches the transition overlays. The object goes
     * into this scene hidden before anything waits on it; any failure ends it there, with its wrapper and the overlay
     * copies when they exist, and rejects.
     *
     * @param {TnyShip} old The ship being changed.
     * @param {TnySkinSource} source What to build.
     * @returns {Promise<{next: TnyShip, copies: import("../trinity/eve/overlays/EveMeshOverlayEffect.js").EveMeshOverlayEffect[]}>}
     *   The new ship, and the overlay copies `_FetchSkinChangeOverlays` gave.
     */
    async _LoadSkin(old, source)
    {
        const acquired = await TnySpaceObject.acquire(source);
        const native = acquired.object;
        native.display = false;
        this.wrapped.objects.Append(native);
        let next = null, copies = [];
        try
        {
            [ , copies ] = await Promise.all([ blue.resMan.Watch(native), this._FetchSkinChangeOverlays(old) ]);
            if (!native.mesh.GetGeometryResource().IsGood())
                throw new Error("TnyScene.ChangeSkin: the new ship's geometry did not load.");

            TnyScene._CarrySkin(old.wrapped, native);
            const values = {};
            for (const key of TnyScene.skinChangeValues) if (old[key] !== null) values[key] = old[key];
            next = old.constructor.fromWrapped(native, { ...acquired.options, name: old.name, values });

            const mounts = [];
            for (const slot of old.slots)
            {
                if (!slot.resPath) continue;
                const target = next.slots.find(each => each.locatorName === slot.locatorName && each.number === slot.number);
                if (target) mounts.push(target.Mount(slot.resPath, slot.faction));
            }
            await Promise.all(mounts);
            return { next, copies };
        }
        catch (error)
        {
            this._DestructObject(native);
            if (next !== null) next.Destruct();
            // The copies are held by nothing yet; each ends itself.
            for (const copy of copies) copy.Destruct();
            throw error;
        }
    }

    /**
     * The skin-change overlays `_StartSkinChange` plays: two copies, for the old and the new ship, of
     * `res:/fisfx/skinchange/skin_change.black`, or of `skin_change_skinned.black` for an animated hull.
     * TnyHangar answers none for a seated ship.
     *
     * @param {TnyShip} old The ship being changed.
     * @returns {Promise<import("../trinity/eve/overlays/EveMeshOverlayEffect.js").EveMeshOverlayEffect[]>} The copies.
     */
    _FetchSkinChangeOverlays(old)
    {
        const path = `res:/fisfx/skinchange/${old.wrapped.IsAnimated() ? "skin_change_skinned" : "skin_change"}.black`;
        return Promise.all([ TnyOverlays.FetchCopy(path), TnyOverlays.FetchCopy(path) ]);
    }

    /**
     * Plays the skin-change transition in space: the new ship shares the old one's motion (its Destiny ball, else
     * its translation and rotation curves) and takes its world transform; each ship gets one copy of the skin-change
     * overlay, whose `old_` bindings drive the old ship and the rest the new; the new ship is shown. When the new
     * ship's copy has run its longest curve, both overlays end, the new ship takes its carried activationStrength
     * and clip factors of 0, the shared motion is taken off the old ship, the old ship ends, and `finish` runs.
     * TnyHangar overrides it for a seated ship.
     *
     * @param {TnyShip} old The ship being changed.
     * @param {TnyShip} next The new ship, in this scene and hidden.
     * @param {import("../trinity/eve/overlays/EveMeshOverlayEffect.js").EveMeshOverlayEffect[]} copies The overlay
     *   copies for the old and the new ship.
     * @param {Function} finish Completes the change.
     * @param {function(Error): void} _fail Fails the change; a throw here reaches it through ChangeSkin.
     */
    _StartSkinChange(old, next, copies, finish, _fail)
    {
        const from = old.wrapped, to = next.wrapped;
        if (old._ball) next.SetBall(old._ball);
        else
        {
            to.translationCurve = from.translationCurve;
            to.rotationCurve = from.rotationCurve;
        }
        mat4.copy(to.worldTransform, from.worldTransform);

        const owners = [ from, to ];
        for (let i = 0; i < owners.length; i++)
        {
            const overlay = copies[i];
            for (const binding of overlay.curveSet.bindings)
            {
                binding.SetDestinationObject(binding.name.startsWith(OLD) ? from : to);
                binding.Initialize();
            }
            owners[i].AddOverlayEffect(overlay);
            overlay.curveSet.ApplyTime(0);
            overlay.PlayCurveSet(overlay.curveSet.name);
        }
        to.display = from.display;
        to.OnModified("display");

        // Set after PlayCurveSet, which destroys a stop callback (TriCurveSet.cpp:230).
        const curveSet = copies[1].curveSet;
        curveSet.StopAfterWithCallback(curveSet.GetMaxCurveDuration(), () =>
        {
            // The callback runs inside the new ship's overlay update, within the scene's object pass; changing the
            // overlay and object lists there would skip the next entry. Carbon's deferral door runs the work at the
            // scene's drain, after both object passes (ContinueOnMainThread.cpp:14-18; EveSpaceScene.cpp:624).
            ContinueOnMainThread(() =>
            {
                // Carbon's RemoveOverlayEffect drops the last reference to the copy (EveSpaceObject2.cpp:3310-3317).
                blue.desMan.DestructItem({ parent: from, member: "overlayEffects", item: copies[0] });
                blue.desMan.DestructItem({ parent: to, member: "overlayEffects", item: copies[1] });
                next.OnModified("activationStrength");
                to.clipSphereFactor = 0;
                to.clipSphereFactor2 = 0;
                to.OnModified("clipSphereFactor");
                // Shared entries leave the old ship before DestructItem ends what it owns.
                from.translationCurve = null;
                from.rotationCurve = null;
                this._DestructObject(from);
                finish();
            });
        });
    }

    /**
     * Completes a skin change once the old ship has ended: drops and destructs its wrapper, cloaks the new ship
     * when the old one was cloaked, and hands the new ship to `onCompleted`.
     *
     * @param {TnyShip} old The ship changed.
     * @param {TnyShip} next The new ship.
     * @param {function(TnyShip): void} onCompleted Called with the new ship.
     */
    _CompleteSkinChange(old, next, onCompleted)
    {
        const index = this._objects.indexOf(old);
        if (index !== -1) this._objects.splice(index, 1);
        const cloak = old.cloak;
        old.Destruct();
        if (cloak)
        {
            next.cloak = true;
            next.OnModified("cloak");
        }
        this._changing.delete(old);
        onCompleted(next);
    }

    /**
     * Ends an object in this scene's `objects` through the destruction manager.
     * @param {import("../trinity/eve/spaceObject/EveSpaceObject2.js").EveSpaceObject2} native The object.
     */
    _DestructObject(native)
    {
        blue.desMan.DestructItem({ parent: this.wrapped, member: "objects", item: native });
    }

    /**
     * The scene's default post process (Carbon's m_sceneDefaultPostProcess)
     * from a shipped environment template, replacing the authored one; null
     * restores the authored one. The scene merges it with any post-process
     * volumes itself.
     *
     * @param {string|null} source A template name under
     *   `res:/dx9/postprocess/environmenttemplate/`, a resource path, or null.
     * @returns {Promise<string|null>} The path now in use, or null for the authored one.
     */
    async SetPostProcess(source)
    {
        if (!this._hasAuthoredPostProcess)
        {
            this._authoredPostProcess = this.wrapped.postprocess;
            this._hasAuthoredPostProcess = true;
        }
        if (source === null)
        {
            this.wrapped.postprocess = this._authoredPostProcess;
            this.postProcessPath = null;
            this._PostChanged();
            return null;
        }
        if (typeof source !== "string" || !source) throw new TypeError("TnyScene.SetPostProcess requires a template name, a path or null.");

        const path = source.includes("/") ? source : `${TnyScene.postProcessTemplates}${source}.black`;
        const postProcess = await cjs.Fetch(path);
        if (!BeClasses.DynamicCast(postProcess, Tr2PostProcess2)) throw new TypeError(`${path} is not a Tr2PostProcess2.`);
        this.wrapped.postprocess = postProcess;
        this.postProcessPath = path;
        this._PostChanged();
        return path;
    }

    /**
     * Another post process is in use; the UI can refresh its type information.
     * @adapted Tny tells its existing UI listener after replacing the native post process.
     */
    _PostChanged()
    {
        if (this._onTypeInfoModified) this._onTypeInfoModified();
    }

    /**
     * Lets each wrapper read back what the content changed by itself this frame (TnySpaceObject.Sync).
     */
    Sync()
    {
        for (let i = 0; i < this._objects.length; i++) this._objects[i].Sync();
    }

    /**
     * @returns {TnySpaceObject[]} The wrappers this scene added, in order.
     */
    GetObjects()
    {
        return this._objects.slice();
    }

    /**
     * Rejects incompatible wrappers before mutating the native list.
     * @param {TnySpaceObject} object Wrapper to validate before changing scene membership.
     */
    _ValidateObject(object)
    {
        if (!BeClasses.DynamicCast(object, TnySpaceObject))
            throw new TypeError("TnyScene requires a TnySpaceObject.");
    }

    /**
     * Acquires an authored space scene, preserving acquisition and type failures.
     * @param {string} path Scene resource path.
     * @param {object} [options={}] Passed unchanged to the library.
     * @returns {Promise<TnyScene>} Wrapper over the acquired scene.
     */
    static async fetch(path, options = {})
    {
        if (typeof path !== "string" || !path) throw new TypeError("TnyScene requires a scene resource path.");
        return TnyScene.fromWrapped(await cjs.Fetch(path, options));
    }

    /**
     * Adapts an existing space scene without acquiring or initializing it again.
     * @adapted Tny borrows the native scene and its live ballpark link.
     * @param {EveSpaceScene} scene Borrowed native scene.
     * @returns {TnyScene}
     */
    static fromWrapped(scene)
    {
        if (!BeClasses.DynamicCast(scene, EveSpaceScene)) throw new TypeError("TnyScene requires a live EveSpaceScene.");
        const wrapper = new this();
        wrapper.wrapped = scene;
        wrapper.ballpark = scene.ballpark;
        return wrapper;
    }

    /**
     * Sets an old object's state that lives on the native object on a new one, before it is wrapped: its controller
     * variable table replayed through SetControllerVariable (EveSpaceObject2.cpp:4263-4287), and on each of its
     * external parameters the value of the old object's first parameter of the same name (Tr2ExternalParameter.cpp:
     * 137-169). The first is the one that counts: wrapping sets each name's first value on every parameter of that
     * name (TnySpaceObject.BindParameters, Propogate). A name the old object lacks keeps the new object's value.
     *
     * @param {import("../trinity/eve/spaceObject/EveSpaceObject2.js").EveSpaceObject2} from The old object.
     * @param {import("../trinity/eve/spaceObject/EveSpaceObject2.js").EveSpaceObject2} to The new object.
     */
    static _CarrySkin(from, to)
    {
        for (const [ name, value ] of Object.entries(from.GetControllerVariables())) to.SetControllerVariable(name, value);

        for (const parameter of to.externalParameters)
        {
            const source = from.externalParameters.find(each => each.GetName() === parameter.GetName());
            if (source) parameter.SetValue(source.GetValue());
        }
    }

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnyScene";

    /**
     * The scalar rows a skin change carries from the old wrapper to the new one, set as saved values before its
     * controllers start; a row the old wrapper holds as null is left out. `name` goes through `fromWrapped`'s own
     * option. `speed` is not here: it follows the Destiny ball the new ship shares.
     * @type {string[]}
     */
    static skinChangeValues = [ "age", "activationStrength", "shield", "armor", "hull", "killCount", "maxSpeed", "mass",
        "agility", "alwaysOn", "alwaysOnIntensity", "warpIntensity", "staticTrailLength" ];

    /**
     * The wrapper classes `Fetch` chooses from, most specific first: the first
     * whose native class the object is wins (ccpwgl's TnyScene.EVE_CLASS).
     * @type {Array}
     */
    static wrappers = [ TnyShip, TnyMobile, TnyStationary, TnySpaceObject ];

    /**
     * Where shipped environment post-process templates live.
     * @type {string}
     */
    static postProcessTemplates = "res:/dx9/postprocess/environmenttemplate/";

}
