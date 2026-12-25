import { BeClasses } from "#exposure/registry";
import { ClassInfo } from "#exposure/ClassInfo";
import { meta, type } from "#schema";
import { BlueList } from "#blue";
import { VarEntry } from "#exposure/VarEntry";
import { EDITFLAGS, VARTYPE } from "#consts/blue";
import { vec4 } from "#math/vec4";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { INotify } from "#exposure/interfaces/INotify";
import { cjs } from "../../core/CjsLibrary.js";
import { EveSpaceObject2 } from "../../trinity/eve/spaceObject/EveSpaceObject2.js";
import { Tr2ExternalParameter } from "../../trinity/core/binding/Tr2ExternalParameter.js";
import { EveSOFDNA } from "../../sof/EveSOFDNA.js";
import { blue } from "../../blue/index.js";
import { TnyControllers } from "./TnyControllers.js";
import { TnyOverlays } from "./TnyOverlays.js";
import { TnyExternalParameter } from "./TnyExternalParameter.js";
import { TnyControllerVariable } from "./TnyControllerVariable.js";
import { TnySpaceObjectIdentity } from "./TnySpaceObjectIdentity.js";
import { Tny } from "../services/Tny.js";

/**
 * What a fetch builds and sets: exactly one of `dna`, `resPath` or `typeID` (with `skinID` when given).
 * @typedef {object} TnyFetchOptions
 * @property {string} [dna] SOF DNA.
 * @property {string} [resPath] Object resource path.
 * @property {number} [typeID] Type ID, resolved to its DNA through the client's API service.
 * @property {number} [skinID] Skin ID, with `typeID` only.
 * @property {boolean|Function} [awaitResources=false] Wait for resources, optionally reporting progress.
 * @property {string} [name] The user's name for it.
 * @property {object} [values] Saved values set before the controllers start; scalar members only.
 */

/**
 * What `fromWrapped` takes for a live object.
 * @typedef {object} TnyWrapOptions
 * @property {string|null} [name=null] The user's name for it.
 * @property {string|null} [dna=null] The DNA it was built from.
 * @property {object|null} [record=null] The API service's record for it (`TnySpaceObject.resolve`).
 * @property {object|null} [values=null] Saved values set before the controllers start; scalar members only.
 */

/**
 * The dirt level for weeks since a ship was last cleaned. Ours, client
 * behaviour as found in ccpwgl (EveSpaceObject2.getDirtLevelFromWeeks); Carbon
 * only consumes m_dirtLevel. Moved here from Graphene's TrinityShipAge.
 *
 * @param {number} weeks Weeks since the last clean.
 * @returns {number} The dirt level, never below 0.
 */
export function dirtLevelFromWeeks(weeks)
{
    return Math.max(0.7 - 1 / (Math.pow(Math.max(weeks, 0), 0.65) + 1 / 2.7), 0);
}

/** Members a UI writes and the wrapper hears, as a member flag set. */
const VALUE = meta.READWRITE | meta.NOTIFY | meta.PERSIST;

/**
 * A schema member's edit facts as Carbon's EDITFLAGS bitmask, for the type info.
 * @param {object|null} edit Schema member edit flags, or null.
 * @returns {number}
 */
/** A row's edit flags a UI is told: its access, notify, hidden and persist bits, of Carbon's macro and ours. */
const EDIT_BITS = EDITFLAGS.READ | EDITFLAGS.WRITE | EDITFLAGS.NOTIFY | EDITFLAGS.HIDDEN | EDITFLAGS.PERSIST | EDITFLAGS.RPERSIST;

/** The string member types EveChildSocket::AddParameterForExternal gives a socket string parameter (EveChildSocket.cpp:107-111). */
const STRING_TYPES = new Set([ VARTYPE.STDSTRING, VARTYPE.STDWSTRING, VARTYPE.CHARARRAY, VARTYPE.CSTRING, VARTYPE.WCSTRING ]);

/**
 * The controller variables EveSpaceObject2 sets itself from its own data (EveSpaceObject2.cpp:224-230); they make no
 * controller variable item.
 */
const CARBON_VARIABLES = new Set([ "DirtLevel", "ActivationStrength", "ShieldDamage", "ArmorDamage", "HullDamage", "ClipSphereFactor", "ClipSphereFactor2" ]);

/** Every row origin, ours as well as Carbon's. */
const ALL_ROWS = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;

/** Wrappers made so far; each takes the next as its id. */
let wrapperCount = 0;

/**
 * Sits between a live space object and a UI: declares what the object
 * exposes, holds the values, and pushes writes down to the native owners. A UI
 * reads only the wrapper: its type info, its values and its notifications.
 * Ours, after ccpwgl's TnySpaceObject (our own code there).
 *
 * Scalar defaults are concrete; object links can be null. Existing unsupported
 * writes can still set a scalar to null. Hull facts are discovered once, after
 * the object is built.
 */
@meta.define({
  name: "TnySpaceObject",
  interfaces: [ INotify ],
  members: [
    [ meta.ATTR, "name", VALUE ],
    [ meta.ATTR, "dna", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "identity", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "age", VALUE ],
    [ meta.ATTR, "activationStrength", VALUE ],
    [ meta.ATTR, "shield", VALUE ],
    [ meta.ATTR, "armor", VALUE ],
    [ meta.ATTR, "hull", VALUE ],
    [ meta.ATTR, "cloak", VALUE ],
    [ meta.ATTR, "externalParameters", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "controllerVariables", meta.READ | meta.PERSIST ]
  ]
})
export class TnySpaceObject extends ICjsGraphRoot
{

    /**
     * The user's name for the object, written to the native `name` too.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * The wrapped object's authored SOF DNA, read directly from its native owner.
     * @adapted Tny forwards EveSpaceObject2's READ | PERSIST dna member without a setter.
     * @returns {string} The native DNA, or the empty default before wrapping.
     * @carbon EveSpaceObject2_Blue.cpp:211
     */
    @type.string
    get dna()
    {
        return this.wrapped === null ? "" : this.wrapped.dna;
    }

    /**
     * What the object is, filled in by the library (TnySpaceObjectIdentity), read-only.
     * @type {TnySpaceObjectIdentity|null}
     */
    @type.object.ref("TnySpaceObjectIdentity")
    identity = null;

    /**
     * Weeks since the last clean, written to the native dirtLevel (which is
     * not a value here). Ours, client behaviour as found in ccpwgl; Graphene's
     * TrinityShipAge. Its range is Graphene's editor limit, five years.
     * @type {number|null}
     */
    @type.float32
    @meta.ui({
      min: 0,
      max: 260
    })
    age = 0;

    /**
     * EveSpaceObject2.activationStrength.
     * @type {number}
     */
    @type.float32
    @meta.ui({
      min: 0,
      max: 1
    })
    activationStrength = 1;

    /**
     * Shield left, 1 full to 0 gone: SetImpactDamageState's `shield`, which
     * drives the core damage overlays and the ShieldDamage controller variable
     * (Carbon gives that variable what remains, despite its name).
     * @type {number}
     */
    @type.float32
    @meta.ui({
      min: 0,
      max: 1
    })
    shield = 1;

    /**
     * Armour left, 1 to 0 (SetImpactDamageState `armor`).
     * @type {number}
     */
    @type.float32
    @meta.ui({
      min: 0,
      max: 1
    })
    armor = 1;

    /**
     * Hull left, 1 to 0 (SetImpactDamageState `hull`).
     * @type {number}
     */
    @type.float32
    @meta.ui({
      min: 0,
      max: 1
    })
    hull = 1;

    /**
     * The client's cloak: res:/fisfx/cloaking/cloaking(_skinned).black as an overlay (TnyOverlays).
     * @type {boolean}
     */
    @type.boolean
    cloak = false;

    /**
     * The object's path external parameters (banner images and the rest), one item per name in the object's order,
     * bound at discovery from EveSpaceObject2's `externalParameters` (EveSpaceObject2_Blue.cpp:596).
     * @type {TnyExternalParameter[]}
     */
    @type.list("TnyExternalParameter")
    externalParameters = new BlueList();

    /**
     * The controller variables the object's content declares, one item per name, found at discovery from the
     * object's own, overlay and container-child controllers. Discovery sets nothing; a change to an item's value
     * calls EveSpaceObject2's SetControllerVariable (EveSpaceObject2.cpp:4263-4286).
     *
     * Discovery reaches only those controllers, once they have loaded (a Tr2ControllerReference loads
     * asynchronously), and again only when the wrapper rediscovers. Carbon's SetControllerVariable also reaches child
     * references, plugs and sockets, turret effects, instance containers and smart lights, whose variables make no
     * item here.
     * @type {TnyControllerVariable[]}
     */
    @type.list("TnyControllerVariable")
    controllerVariables = new BlueList();

    /**
     * The borrowed native object; a UI never reads it.
     * @type {EveSpaceObject2|null}
     */
    wrapped = null;

    /**
     * This wrapper's id, kept for its life. A skin change (TnyScene.ChangeSkin) makes a new wrapper with a new id.
     * @type {number}
     */
    id = 0;

    /**
     * Called with a member's name after the wrapper handled a change to it; set by a UI.
     * @type {Function|null}
     */
    _onModified = null;

    /**
     * Called when this wrapper's type info changes (a ship's ball attached or detached); set by a UI.
     * @type {Function|null}
     */
    _onTypeInfoModified = null;

    /**
     * Members discovery found supported.
     * @type {Set}
     */
    _supported = new Set();

    /**
     * Tr2ExternalParameter bindings by target and attribute, built on first write.
     * @type {Map}
     */
    _bindings = new Map();

    /**
     * The object's controllers (TnyControllers); built on first use.
     * @type {TnyControllers|null}
     */
    _controllers = null;

    /**
     * The object's overlays (TnyOverlays); built on first use.
     * @type {TnyOverlays|null}
     */
    _overlays = null;

    /**
     * The JS constructor is the no-argument one; wrap a live object with `fromWrapped`.
     */
    constructor()
    {
        super();
        this.id = ++wrapperCount;
    }

    /**
     * The object's world-space bounding sphere, through the native bounds
     * (`UpdateWorldBounds`, `GetBoundingSphere`), or null while it has none.
     * For the host's camera framing.
     *
     * @returns {{centre: number[], radius: number}|null} The sphere.
     */
    GetBoundingSphere()
    {
        this.wrapped.UpdateWorldBounds();
        const { vec4_0 } = TnySpaceObject.scratch;
        if (!this.wrapped.GetBoundingSphere(vec4_0, 0)) return null;
        return { centre: [ vec4_0[0], vec4_0[1], vec4_0[2] ], radius: vec4_0[3] };
    }

    /**
     * What the object's controllers expose (TnyControllers).
     * @returns {TnyControllers}
     */
    get controllers()
    {
        return this._controllers ??= new TnyControllers(this);
    }

    /**
     * The object's mesh overlays beyond its core damage ones (TnyOverlays).
     * @returns {TnyOverlays}
     */
    get overlays()
    {
        return this._overlays ??= new TnyOverlays(this);
    }

    /**
     * Discovers what the object supports and takes its current values. Hull
     * facts are found once here; a skin change wraps the new object in a new wrapper (TnyScene.ChangeSkin).
     *
     * @param {string|null} dna The DNA it was built from.
     * @param {object|null} [record=null] The API service's record for what it was built from, or null.
     * @adapted Tny keeps object damage values present independently of overlay content.
     */
    _Discover(dna, record = null)
    {
        const object = this.wrapped;
        this._supported.clear();
        const take = (member, value) =>
        {
            this._supported.add(member);
            this[member] = value;
        };

        take("name", object.name ?? "");
        take("age", 0);
        take("activationStrength", object.activationStrength);
        take("cloak", false);
        // Carbon sends damage state to controller variables even without an impact overlay.
        for (const member of [ "shield", "armor", "hull" ]) take(member, 1);
        // EveChildSocket::Initialize binds, then propagates (EveChildSocket.cpp:185-190).
        this.BindParameters(object);
        this.Propogate();
        this._BindControllerVariables(object);
        this.identity = this._Identity(dna, record);
    }

    /**
     * Binds the object's external parameters to `externalParameters`: each item drops its bindings and keeps its
     * path, then each native parameter binds to the first item that takes it, or makes a new one, as
     * EveChildSocket::BindParameters (EveChildSocket.cpp:142-172).
     * @param {EveSpaceObject2} object The live object.
     */
    BindParameters(object)
    {
        for (const item of this.externalParameters) item.ClearBindings();
        for (const externalParameter of object.externalParameters)
        {
            if (this.externalParameters.some(item => item.BindToExternalParameter(externalParameter))) continue;
            this.AddParameterForExternal(externalParameter);
        }
    }

    /**
     * Sets every item's path on its bound parameters, as EveChildSocket::Propogate (EveChildSocket.cpp:174-183).
     */
    Propogate()
    {
        for (const item of this.externalParameters) item.Propagate();
    }

    /**
     * Makes an item for a valid native parameter whose destination is a path string, named after it and holding
     * its value, as EveChildSocket::AddParameterForExternal (EveChildSocket.cpp:53-140) makes a file path parameter.
     * @adapted only path strings make an item, Tny's one external parameter type; Carbon makes one per value type and logs the rest.
     * @param {Tr2ExternalParameter} externalParameter The native parameter.
     * @returns {boolean} Whether an item was added.
     */
    AddParameterForExternal(externalParameter)
    {
        const destination = externalParameter.GetDestinationEntry();
        if (!destination || !STRING_TYPES.has(destination.type) || !destination.name.toLowerCase().includes("path")) return false;

        const item = new TnyExternalParameter();
        item.name = externalParameter.GetName();
        item.BindToExternalParameter(externalParameter);
        item.SetValueToDefault();
        this.externalParameters.Append(item);
        return true;
    }

    /**
     * Gives every controller variable item the object to write to, then makes an item for each variable the
     * controllers declare that has none yet, taking its type and current value from the first declaration; the
     * variables EveSpaceObject2 sets itself make none. Items survive rediscovery, as EveChildSocket::BindParameters
     * keeps its parameters (EveChildSocket.cpp:142-172). Nothing is set on the object.
     * @param {EveSpaceObject2} object The live object.
     */
    _BindControllerVariables(object)
    {
        for (const item of this.controllerVariables) item.SetDestinationObject(object);
        for (const controller of this.controllers.Controllers())
        {
            for (const variable of controller.variables)
            {
                if (CARBON_VARIABLES.has(variable.name) || this.controllerVariables.some(item => item.name === variable.name)) continue;
                const item = new TnyControllerVariable();
                item.name = variable.name;
                item.variableType = variable.variableType;
                item.value = variable.GetValue();
                item.SetDestinationObject(object);
                this.controllerVariables.Append(item);
            }
        }
    }

    /**
     * What the object is: its type (typeID, typeName, graphicID) from the API service's record, and its hull, faction
     * and race from its DNA through the SOF's own parser. Without a record the type keeps its unknown defaults.
     * @param {string|null} dna SOF DNA, or null when unknown.
     * @param {object|null} [record=null] The API service's record for it (`TnyServiceAPI.FindByDna`, `FindByType`), or null.
     * @returns {TnySpaceObjectIdentity}
     * @adapted Tny identity strings retain empty unknown values.
     */
    _Identity(dna, record = null)
    {
        const identity = new this.constructor.identityClass();
        if (record !== null)
        {
            identity.typeID = record.typeID;
            identity.typeName = record.typeName;
            identity.graphicID = record.graphicID;
        }
        if (!dna) return identity;
        identity.dna = dna;
        // The names the DNA gives, read by the SOF's DNA grammar (EveSOFDNA.parse); no catalogue is asked.
        const parsed = EveSOFDNA.parse(dna);
        if (parsed.parseError === null)
        {
            identity.hull = parsed.hullNames[0] ?? "";
            identity.faction = parsed.factionName;
            identity.race = parsed.raceName;
        }
        return identity;
    }

    /**
     * A member changed (set or commitValues): ignore it when unsupported,
     * clamp it to its range, push it down to the native owner, then tell the UI.
     *
     * @param {string} name The member.
     * @returns {boolean} True.
     * @adapted the graph root's OnModified dispatches to this per-member body.
     */
    _OnNotifyMember(name)
    {
        if (!this._supported.has(name))
        {
            this[name] = null;
            return true;
        }
        if (typeof this[name] === "number") this[name] = TnySpaceObject.clamp(this.constructor, name, this[name]);
        this._Push(name);
        if (this._onModified) this._onModified(name);
        return true;
    }

    /**
     * Writes one supported member to its native owner.
     * @param {string} name Member or registration name.
     * @adapted Tny stores object data; impact actions are not persisted rows.
     */
    _Push(name)
    {
        const object = this.wrapped;
        switch (name)
        {
            case "name": object.name = this.name; return;
            case "activationStrength": this._Bind(object, name).SetValue(this[name]); return;
            case "age": this._Bind(object, "dirtLevel").SetValue(dirtLevelFromWeeks(this.age)); return;
            case "shield": case "armor": case "hull":
                object.SetImpactDamageState(this.shield, this.armor, this.hull, true);
                return;
            case "cloak": this._SetCloak(this.cloak); return;
        }
    }

    /**
     * Adds or removes the cloak overlay; a load failure is logged and the value restored.
     * @param {boolean} on Whether the cloak overlay should be present.
     */
    _SetCloak(on)
    {
        const path = this._CloakPath();
        const change = on ? (this.overlays.Has(path) ? Promise.resolve() : this.overlays.Add(path)) : Promise.resolve(this.overlays.Remove(path));
        change.catch(error =>
        {
            console.error(`${ClassInfo.exposeToBlue(this.constructor).classId} cloak failed`, error);
            this.cloak = false;
            if (this._onModified) this._onModified("cloak");
        });
    }

    /**
     * The cloak overlay for this hull: the skinned one when the hull is animated, which the SOF sets from the DNA's
     * hull (EveSpaceObject2.IsAnimated; EveSOF.cpp:708).
     * @returns {string}
     */
    _CloakPath()
    {
        return `res:/fisfx/cloaking/${this.wrapped.IsAnimated() ? "cloaking_skinned" : "cloaking"}.black`;
    }

    /**
     * A Carbon Tr2ExternalParameter on one member, whose SetValue converts and
     * notifies the owner (Tr2ExternalParameter.cpp:137-163), as Graphene's
     * editor writes these members.
     * @param {object|null} target Target consumed by the operation; null clears it where supported.
     * @param {string} attribute Exposed destination attribute name.
     * @returns {Tr2ExternalParameter}
     */
    _Bind(target, attribute)
    {
        let byAttribute = this._bindings.get(target);
        if (!byAttribute) this._bindings.set(target, byAttribute = new Map());
        let binding = byAttribute.get(attribute);
        if (!binding)
        {
            binding = new Tr2ExternalParameter();
            binding.SetName(attribute);
            binding.SetDestinationObject(target);
            binding.SetDestinationAttribute(attribute);
            binding.Initialize();
            byAttribute.set(attribute, binding);
        }
        return binding;
    }

    /**
     * @adapted Tny retains its compiled row projection and includes the saved DNA accessor.
     * Carbon's GetTypeInfo shape (blueexposure/TypeInfo.cpp:70-195), made up by
     * this wrapper for this instance: never the native class's. The class name
     * carries the wrapper's id so nothing caches one object's answer as a
     * class's. Interfaces are the Tny layers and capabilities it has; members
     * only what it supports; methods only the actions that work on it.
     *
     * @returns {Array<object>} `[classInfo, interfaces, members, methods]`.
     */
    GetTypeInfo()
    {
        const className = ClassInfo.exposeToBlue(this.constructor).classId;
        const classInfo = { module: "tny", classname: `${className}_${this.id}`, description: this._Description(), autovar: 0, signatures: {} };
        const interfaces = {};
        for (const name of this._Interfaces()) interfaces[name] = 0;
        const members = {};
        // The saved DNA accessor joins the original stored-row projection. A later row of a name, in walk
        // order, replaces the earlier.
        for (const member of ClassInfo.exposeToBlue(this.constructor).GetEntries(ClassInfo.allEditFlags, ALL_ROWS))
        {
            if ((member.role === "property" && member.key !== "dna")
                || (this[member.key] === null && member.key !== "identity")) continue;
            const { min = null, max = null } = member.ui ?? {};
            members[member.name] = { type: VarEntry.typeNameOf(member), iid_name: "", iid_ver: 0, description: "",
                editflags: member.editFlags & EDIT_BITS, min, max,
                choosers: this._Choices(member.key) };
        }
        return [ classInfo, interfaces, members, this._Methods() ];
    }

    /**
     * The Tny layers and capabilities this instance has: the class id of every
     * class on its prototype chain that has its own record, root first.
     * @returns {string[]}
     */
    _Interfaces()
    {
        const names = [];
        for (let type = this.constructor; typeof type === "function"; type = Object.getPrototypeOf(type))
        {
            const info = ClassInfo.getData(type);
            if (info && info.classId.startsWith("Tny") && !names.includes(info.classId)) names.unshift(info.classId);
        }
        return names;
    }

    /**
     * The actions that work on this instance, with signatures: Destruct, and
     * Trigger with the content's actions (TnyControllers.GetActions).
     * @returns {object}
     */
    _Methods()
    {
        const actions = this.controllers.GetActions().map(action => action.name);
        return { Destruct: "()", ...(actions.length ? { Trigger: `(action: ${actions.join("|")})` } : {}) };
    }

    /**
     * Runs one of the content's actions (a controller event, or a trigger
     * variable the content resets): TnyControllers.Trigger.
     *
     * @param {string} action The action's name.
     * @returns {boolean} Whether it was an action.
     */
    Trigger(action)
    {
        return this.controllers.Trigger(action);
    }

    /**
     * Reads back what the content changes by itself and announces it; the space object has nothing to read.
     */
    Sync()
    {
    }

    /**
     * A member's choices, `[[value, name], ...]`, or null.
     * @param {string} _name Member name reserved for subclass choices.
     * @returns {Array|null}
     */
    _Choices(_name)
    {
        return null;
    }

    /**
     * A one-line description for the type info.
     * @returns {string}
     */
    _Description()
    {
        return this.identity ? this.identity.dna ?? "" : "";
    }

    /**
     * Detaches the UI and this wrapper; the native object is the library's.
     * @param {object} [options] What Destruct was given.
     */
    OnDestruct(options)
    {
        this._onModified = null;
        this._onTypeInfoModified = null;
    }

    /**
     * Acquires a fresh object through the library and wraps it in this class.
     * The library owns DNA hydration; its resource manager reports loading progress.
     *
     * @param {TnyFetchOptions} options What to fetch.
     * @param {Function|null} [onProgress=null] Resource progress callback; overrides a callback in awaitResources.
     * @returns {Promise<TnySpaceObject>} An instance of the class it was called on.
     */
    static async fetch(options = {}, onProgress = null)
    {
        const acquired = await TnySpaceObject.acquire(options, onProgress);
        return this.fromWrapped(acquired.object, acquired.options);
    }

    /**
     * Wraps a live object: discovers what it supports and fills its identity, sets the saved values, then starts its
     * controllers once.
     *
     * @param {object} object The live object.
     * @param {TnyWrapOptions} [options] What it was built from, and what to set on it.
     * @returns {TnySpaceObject} The wrapper.
     * @throws {TypeError} When the object is not this class's native class, or the values carry a list member.
     */
    static fromWrapped(object, { name = null, dna = null, record = null, values = null } = {})
    {
        const className = ClassInfo.exposeToBlue(this).classId;
        if (!BeClasses.DynamicCast(object, this.wrappedClass))
            throw new TypeError(`${className} requires a live ${ClassInfo.exposeToBlue(this.wrappedClass).classId}.`);
        const wrapper = new this();
        wrapper.wrapped = object;
        wrapper._Discover(dna, record);
        // Discovery comes first, so the values reach the members it found supported, and both come before the
        // controllers start, so the controller variables the object's own rows set (shield, armor, hull,
        // activationStrength and the like) apply before the start: a state machine's Start follows every transition
        // they allow (Tr2StateMachine.cpp:153-167).
        if (values !== null) wrapper._SetSavedValues(values);
        object.StartControllers();
        if (name !== null)
        {
            wrapper.name = name;
            wrapper.OnModified("name");
        }
        return wrapper;
    }

    /**
     * Sets saved values on a newly wrapped object. `dna` and `identity` are the load's, filled from what was built, so
     * saved ones are left out: SetValues writes every persisted member, and would replace the identity and write the
     * read-only `dna`. Only scalar members load for now: `GetValues` output carries the list members
     * (externalParameters, controllerVariables, and slots on mobiles), which cannot yet be matched to the items
     * discovery made, so a list member throws and that output cannot be loaded as is.
     * @param {object} values Saved values: the scalar members of what `GetValues` gives.
     * @throws {TypeError} When the values carry a list member.
     */
    _SetSavedValues(values)
    {
        const { dna: _dna, identity: _identity, ...rest } = values;
        const info = ClassInfo.exposeToBlue(this.constructor), rows = info.GetEntries(ClassInfo.allEditFlags, ALL_ROWS);
        for (const key of Object.keys(rest))
        {
            if (rows.some(row => row.key === key && row.collection === "list"))
                throw new TypeError(`${info.classId} cannot load the saved list ${key} yet.`);
        }
        this.SetValues(rest);
    }

    /**
     * Validates fetch options, resolves them and acquires the object through the library.
     *
     * @param {TnyFetchOptions} options See `fetch`.
     * @param {Function|null} [onProgress=null] Resource progress callback; implies waiting.
     * @returns {Promise<{object: object|null, options: TnyWrapOptions}>} The live object, and what `fromWrapped`
     *   takes for it.
     */
    static async acquire({ dna = null, resPath = null, typeID = null, skinID = null, awaitResources = false, name = null,
        values = null, ...unknown } = {}, onProgress = null)
    {
        const className = ClassInfo.exposeToBlue(this).classId;
        const library = cjs;
        const extra = Object.keys(unknown);
        if (extra.length) throw new TypeError(`${className}.fetch does not take ${extra.join(", ")}.`);
        if (name !== null && typeof name !== "string") throw new TypeError(`${className} name must be a string.`);

        const resolved = await this.resolve({ dna, resPath, typeID, skinID });

        const progress = onProgress ?? (typeof awaitResources === "function" ? awaitResources : null);
        const object = await library.Fetch(resolved.dna ?? resolved.resPath, { awaitResources: progress ? false : awaitResources });
        if (progress) await blue.resMan.Watch(object, progress);
        return { object, options: { name, dna: resolved.dna, record: resolved.record, values } };
    }

    /**
     * Turns what a caller names into what the library builds, and the client's API service's record for it: a type,
     * or a type in one of its skins, resolves to its DNA and record (`FindByType`); a DNA is looked up for its record
     * (`FindByDna`), which is null when no service is registered or the type is not known; a resource path is built as
     * it is, with no record.
     *
     * @param {object} options One source.
     * @param {string|null} [options.dna=null] SOF DNA.
     * @param {string|null} [options.resPath=null] Object resource path.
     * @param {number|null} [options.typeID=null] Type ID.
     * @param {number|null} [options.skinID=null] Skin ID, with `typeID` only.
     * @returns {Promise<{dna: string|null, resPath: string|null, record: object|null}>} The DNA or the resource path,
     *   and the record.
     * @throws {TypeError} Unless exactly one source is given.
     * @throws {Error} For a type when the client has no API service.
     */
    static async resolve({ dna = null, resPath = null, typeID = null, skinID = null } = {})
    {
        const className = ClassInfo.exposeToBlue(this).classId;
        const service = Tny.instance ? Tny.instance.GetApiService() : null;
        if (typeID !== null)
        {
            if (dna !== null || resPath !== null) throw new TypeError(`${className} takes exactly one of dna, resPath or typeID.`);
            if (service === null) throw new Error(`${className} needs the client's API service to resolve a typeID.`);
            const record = await service.FindByType({ typeID, skinID });
            return { dna: record.dna, resPath: null, record };
        }
        if (skinID !== null) throw new TypeError(`${className} takes a skinID only with a typeID.`);
        const source = dna ?? resPath;
        if (typeof source !== "string" || !source || (dna !== null && resPath !== null))
            throw new TypeError(`${className} takes exactly one of dna, resPath or typeID.`);
        if (resPath !== null) return { dna: null, resPath, record: null };
        return { dna, resPath: null, record: service === null ? null : await service.FindByDna(dna) };
    }

    /**
     * A number held to its member's `meta.ui` minimum and maximum, from the row of that key the type info lists; a
     * member with neither keeps the value.
     * @param {Function} type The wrapper class.
     * @param {string} key The member's JavaScript key.
     * @param {number} value Its value.
     * @returns {number} The value, clamped.
     */
    static clamp(type, key, value)
    {
        const row = ClassInfo.exposeToBlue(type).GetEntries(ClassInfo.allEditFlags, ALL_ROWS).find(entry => entry.key === key);
        if (!row || !row.ui) return value;
        const { ui } = row;
        return Math.min(ui.max ?? Infinity, Math.max(ui.min ?? -Infinity, value));
    }

    /**
     * The native class this wrapper borrows.
     * @type {Function}
     */
    static wrappedClass = EveSpaceObject2;

    /**
     * Reusable synchronous math scratch; callers must not retain its values.
     * @type {object}
     */
    static scratch = { vec4_0: vec4.create() };

    /**
     * The identity class this layer fills in.
     * @type {Function}
     */
    static identityClass = TnySpaceObjectIdentity;

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnySpaceObject";

}
