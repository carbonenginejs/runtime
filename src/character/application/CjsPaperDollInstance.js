import { blue } from "#blue";
import { CjsGraph } from "../../global/graph/CjsGraph.js";

import { TriBatchType } from "#consts/graphics";
import { CjsCharacterPartBuilder } from "../library/CjsCharacterPartBuilder.js";
import { Tr2SkinnedModel } from "../trinity/trinityCore/Tr2SkinnedModel.js";
import { Tr2Effect } from "../../trinity/shader/Tr2Effect.js";
import { Tr2MeshArea } from "../../trinity/core/mesh/Tr2MeshArea.js";
import { TriTextureParameter } from "../../trinity/shader/parameter/TriTextureParameter.js";
import { meta } from "#schema";
import { CjsCharacterAppearanceResolver } from "../model/resolution/CjsCharacterAppearanceResolver.js";
import { CjsPaperDollDefinition } from "./CjsPaperDollDefinition.js";
import { CjsCharacterLibraryManager } from "../library/CjsCharacterLibraryManager.js";
import { PaperDollTarget } from "./paperDollOrder.js";
import { TriGeometryRes } from "../../trinity/resources/geometry/TriGeometryRes.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { CjsPaperDollCompositor } from "./compositor/CjsPaperDollCompositor.js";

/**
 * One built paper doll character: what was made from a definition. It owns
 * its target bindings (the prepared compositions, their targets and effects),
 * the skinned objects drawn for it, and the captured settings each target was
 * last built from. Nothing an instance builds is shared with another instance:
 * characters own their state until sharing is proven.
 *
 * `Update` decides what each target bakes and calls that target's binding only when it changed: it collects the
 * target's parts in bake order (`GetLayerOrder`), applies the bake rules (suppression, below) and hands the binding a
 * ready capture: each part's settings, `lists` (the ready lists the composition draws, `order` and for the head
 * `brow`), `suppressed` and `cyclic`. The compositor draws only those lists. The head's capture also carries
 * `headOccluded`: whether a worn item occludes the foundation's generic head (its `occludesModifiers` name `head` or a
 * folder above it), so the host hides the head as it hides a suppressed hair part. A target re-captures whenever the
 * suppression or the occlusion targets change, whichever target's part changed them. Bindings are synchronous and run
 * outside a render pass.
 *
 * An application class; no Carbon
 * donor.
 */
@meta.define("CjsPaperDollInstance")
export class CjsPaperDollInstance
{

    _bindings = null;

    /** Garment slots owned by this instance, by definition member. */
    _garments = new Map();

    /** Required foundation carriers, including pending preparation and retirement. */
    _browAttachments = new Set();

    /** Mesh-dependant version groups, including their pending loads and retirement. */
    _drapeAttachments = new Set();

    /** Fur-shell areas attached to borrowed face meshes. */
    _beardAttachments = new Set();

    /** The aggregate retirement fence, retained when repeated disposal finds no registered slots. @type {?Promise<void>} */
    _garmentCleanup = null;

    /** Morph registrations grouped by the native model whose lifetime owns them. */
    _morphEntries = new Map();

    _appliedFoundation = null;

    _applied = new Map();

    _targetDirty = 0;

    _applying = false;

    /** The part each exclusive group last wore, by group index (`exclusiveParts`). */
    _exclusiveWorn = new Map();

    /** The last update's suppression walk: the suppressed parts and the parts a cycle kept active. */
    _suppression = { suppressed: [], cyclic: [] };

    /** The skinned objects drawn for this character, added to a scene by its manager. */
    objects = [];

    /**
     * Attaches the instance to its target bindings and drawn objects; construction is inert.
     * @param {{error: Function, foundation: Function, skin: Function, surface: Function, eyes: Function, head: Function, body: Function}} bindings
     *   Prepared synchronous bindings, one per target: each receives that target's capture (the foundation binding the
     *   resolved foundation); and `error`, required, which receives the message of a failure the instance meets outside a
     *   target (a held part whose option fails to resolve, `holdParts`).
     * @param {object[]} [objects=[]] The skinned objects drawn for this character.
     * @throws {TypeError} For bindings without an `error` function.
     * @returns {CjsPaperDollInstance} This instance.
     */
    Initialize(bindings, objects = [])
    {
        if (typeof bindings.error !== "function") throw new TypeError("CjsPaperDollInstance needs an error binding");
        this._bindings = bindings;
        this.objects = objects;
        return this;
    }

    /**
     * Rebuilds the head target on the next `Update`, for a prepared layer whose
     * inputs finished loading after its option was selected.
     * @returns {void}
     */
    RebuildHead()
    {
        this.RebuildTargets(PaperDollTarget.HEAD);
    }

    /**
     * Rebuilds targets on the next `Update`, for an option whose inputs finished
     * loading after it was selected (options load on first selection).
     * @param {number} targets The targets to rebuild, as `PaperDollTarget` bits.
     * @returns {void}
     */
    RebuildTargets(targets)
    {
        this._targetDirty |= targets;
    }

    /**
     * Compares only fields which can affect a part's output: its scalars, and
     * the colours of the areas it uses.
     * @param {object} state A part's capture now.
     * @param {object|undefined} previous Its capture at the last build.
     * @returns {boolean} Whether the part's output would differ.
     */
    _Changed(state, previous)
    {
        if (!previous) return true;
        for (const key in state) if (key !== "colors" && key !== "colorAreas" && state[key] !== previous[key]) return true;
        return state.colorAreas.length !== previous.colorAreas.length
            || state.colorAreas.some((area, index) => area !== previous.colorAreas[index]
                || state.colors[area - 1].some((value, channel) => value !== previous.colors[area - 1][channel]));
    }

    /**
     * Collects the definition's edits once, then applies the foundation and
     * each target in `targetOrder`, calling a target's binding only when its captured
     * settings changed. Successful targets are acknowledged independently;
     * failed targets retry. Edits made during a binding remain dirty for the
     * following Update.
     *
     * Applies caller-supplied character rules; Carbon has no paper-doll application.
     *
     * @param {import("./CjsPaperDollDefinition.js").CjsPaperDollDefinition} definition The settings to build from.
     * @param {string[][]} exclusiveGroups The current exclusive part groups supplied by the caller; an empty array applies none.
     * @returns {boolean} Whether any output was rebuilt.
     * @throws {Error} Whatever a binding throws; the failed targets are rebuilt on the next Update.
     */
    Update(definition, exclusiveGroups)
    {
        if (this._applying || this._GarmentsPending(definition)) return false;
        let excluded = [ ...this._garments ].filter(([ name, slot ]) => slot.skipped(definition[name].option)).map(([ name ]) => name);
        const archetype = definition.archetype;
        const foundationPending = archetype.IsDirty();
        const foundation = foundationPending ? archetype.Resolve() : this._appliedFoundation;
        // A geometry-only strength edit must not rebuild skin or cosmetic maps.
        const forced = definition.IsForced();
        const dirtyTargets = definition.GetDirtyTargets() | this._targetDirty;
        CjsPaperDollInstance.exclusiveParts(definition, this._exclusiveWorn, exclusiveGroups, excluded);
        for (const [ name, resolving ] of CjsPaperDollInstance.holdParts(definition, excluded))
            resolving.catch(error => this._bindings.error(name + " could not be held on: " + error.message));
        if (this._GarmentsPending(definition)) return false;
        excluded = [ ...this._garments ].filter(([ name, slot ]) => slot.skipped(definition[name].option)).map(([ name ]) => name);
        // A failed former occluder can reveal another protected part; all such slots have now been prepared.
        for (const [ name, resolving ] of CjsPaperDollInstance.holdParts(definition, excluded))
            resolving.catch(error => this._bindings.error(name + " could not be held on: " + error.message));
        const suppression = this._suppression = CjsPaperDollInstance.suppress(definition, excluded);
        const plans = [];
        let changedTargets = 0;
        for (const { target, binding, whenSelected, reads } of CjsPaperDollInstance.targetOrder)
        {
            const names = definition.GetLayerOrder(target);
            const previous = this._applied.get(target) ?? null;
            // A shape-dependent part (a tattoo baked from the morphed face) rebuilds on any foundation edit.
            const reshaped = foundationPending && names.some(name => definition[name].constructor.shapeDependent && definition[name].enabled && definition[name].option !== "");
            const passForced = forced || reshaped || (dirtyTargets & target) !== 0 || (changedTargets & reads) !== 0;
            // Another target's part can change what this one hides (a robe resolving its occludes hides the hair and head).
            const occlusionChanged = previous !== null && (suppression.suppressed.join() !== previous.suppressed.join()
                || definition.GetOccluded(excluded).join() !== previous.occluded.join());
            const pending = passForced || !previous || occlusionChanged || names.some(name => definition[name].IsDirty());
            const state = pending ? CjsPaperDollInstance.ready(definition, target, names, suppression, excluded) : previous;
            // No archetype selected resolves no foundation, and so no generic head to occlude.
            if (pending && target === PaperDollTarget.HEAD) state.headOccluded = foundation !== null && CjsPaperDollDefinition.occludes(state.occluded, foundation.genericHead);
            const selected = !whenSelected || names.some(name => state[name].option || (previous !== null && previous[name].option));
            const changed = pending && selected && (passForced || !previous || state.lists.order.join() !== previous.lists.order.join() || state.occluded.join() !== previous.occluded.join() || state.suppressed.join() !== previous.suppressed.join() || names.some(name => this._Changed(state[name], previous[name])));
            if (changed) changedTargets |= target;
            plans.push({ target, binding, names, state, changed });
        }

        definition.ClearDirty();
        this._targetDirty = 0;
        this._applying = true;
        try
        {
            if (foundationPending) this._bindings.foundation(foundation);
            this._appliedFoundation = foundation;
            for (const plan of plans)
            {
                if (plan.changed)
                {
                    for (const [ name, slot ] of this._garments)
                        if (slot.privateTarget & plan.target)
                        {
                            const capture = plan.state[name];
                            slot.show(capture && !plan.state.suppressed.includes(name) ? capture.option : null, capture);
                        }
                    this._bindings[plan.binding](plan.state);
                }
                this._applied.set(plan.target, plan.state);
            }
        }
        catch (error)
        {
            if (foundationPending && this._appliedFoundation !== foundation) archetype.Rebuild();
            // Do not discard a later target's pending edits if an earlier apply fails.
            for (const plan of plans) if (this._applied.get(plan.target) !== plan.state)
            {
                this._applied.delete(plan.target);
                for (const name of plan.names) definition[name].Rebuild();
            }
            throw error;
        }
        finally { this._applying = false; }
        return foundationPending || changedTargets !== 0;
    }

    /**
     * The last update's suppression walk, for the mesh side (fitting, carriers): the suppressed parts and the parts a
     * cycle kept active, by member name.
     * @returns {{ suppressed: string[], cyclic: string[] }}
     */
    GetSuppression()
    {
        return this._suppression;
    }

    /**
     * Keeps at most one part of each group worn (on with an option): when two are, the one switched on last stays and
     * the others are switched off. With no earlier state (a restored character wearing both), the later part in the
     * group stays.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python. The library holds the groups
     * (`CjsCharacterLibraryManager.GetExclusiveParts`); this applies them.
     *
     * Excludes failed contributions without changing requested selections.
     *
     * @param {import("./CjsPaperDollDefinition.js").CjsPaperDollDefinition} definition The settings.
     * @param {Map<number, ?string>} last The part each group wore at the previous call, by group index; updated.
     * @param {string[][]} groups The groups, each its definition members.
     * @returns {string[]} The parts switched off.
     * @param {string[]} [excluded] Failed optional parts omitted from the effective outfit.
     */
    static exclusiveParts(definition, last, groups, excluded = [])
    {
        const off = [];
        for (const [ index, group ] of groups.entries())
        {
            const worn = group.filter(name => !excluded.includes(name) && definition[name].enabled && definition[name].option !== "");
            const keep = worn.length > 1 ? worn.findLast(name => name !== last.get(index)) : worn[0] ?? null;
            for (const name of worn) if (name !== keep) { definition[name].enabled = false; definition[name].OnModified("enabled"); off.push(name); }
            last.set(index, keep);
        }
        return off;
    }

    /**
     * Holds the parts that are not overridable (`CjsPaperDollComponent.overridable`): a part
     * switched off while no part that is still worn (on, resolved, and not itself suppressed: `suppress` over the parts as
     * they are) occludes it is switched back on, and its option resolved if it is not. Coverage is decided once, before the
     * held parts return, so holding and suppressing do not loop; an occluder still removes a held part from every bake
     * (`suppress`, run after). The host's switch only reflects this. `Update` reports a failed
     * resolution through the host's `error` binding.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python.
     *
     * Excludes failed contributions without changing requested selections.
     *
     * @param {import("./CjsPaperDollDefinition.js").CjsPaperDollDefinition} definition The settings.
     * @returns {Array<[ string, Promise<*> ]>} Each held part whose option is resolving, and the resolution.
     * @param {string[]} [excluded] Failed optional parts omitted from the effective outfit.
     */
    static holdParts(definition, excluded = [])
    {
        const resolving = [];
        for (const name of CjsPaperDollInstance.heldParts(definition, excluded))
        {
            const resolution = definition[name].SwitchOn();
            if (resolution) resolving.push([ name, resolution ]);
        }
        return resolving;
    }

    /**
     * The disabled protected parts the current outfit's hold rule would enable.
     *
     * Shared by readiness and the existing hold operation so hidden parts acquire no new prerequisites.
     *
     * @param {CjsPaperDollDefinition} definition The requested outfit.
     * @param {string[]} [excluded] Failed optional parts.
     * @returns {string[]} Parts that would be switched on.
     */
    static heldParts(definition, excluded = [])
    {
        // What is actually worn: the worn parts the suppression walk leaves.
        const { suppressed } = CjsPaperDollInstance.suppress(definition, excluded), held = [];
        const worn = CjsPaperDollInstance._Worn(definition, excluded).filter(item => !suppressed.includes(item.name));
        for (const name of CjsPaperDollDefinition.parts)
        {
            const part = definition[name];
            if (excluded.includes(name) || part.overridable || part.enabled || part.option === "") continue;
            const option = part.GetOptions().find(value => value.id === part.option);
            if (option === undefined) continue;
            const target = { name, category: CjsCharacterLibraryManager.partCategory(name), path: option.path ?? CjsCharacterLibraryManager.partCategory(name) };
            if (worn.some(by => CjsPaperDollInstance._Occludes(by, target))) continue;
            held.push(name);
        }
        return held;
    }

    /**
     * The worn parts (on, with an option, resolved): each one's name, category, path (its option's content path, else its
     * category) and what it occludes.
     *
     * Excludes failed contributions without changing requested selections.
     *
     * @param {import("./CjsPaperDollDefinition.js").CjsPaperDollDefinition} definition The settings.
     * @returns {Array<{ name: string, category: string, path: string, occludes: string[] }>}
     * @param {string[]} [excluded] Failed optional parts omitted from the effective outfit.
     */
    static _Worn(definition, excluded = [])
    {
        return CjsPaperDollDefinition.parts.filter(name =>
        {
            const part = definition[name];
            return !excluded.includes(name) && part.enabled && part.option !== "" && part.IsResolved(part.option);
        }).map(name =>
        {
            const part = definition[name], option = part.GetOptions().find(value => value.id === part.option);
            return { name, category: CjsCharacterLibraryManager.partCategory(name), path: option.path ?? CjsCharacterLibraryManager.partCategory(name), occludes: option.occludes ?? [] };
        });
    }

    /**
     * Whether a worn part occludes another: one of its occludes names the other's category, or its path or a folder above.
     * @param {{ name: string, occludes: string[] }} by The occluding part.
     * @param {{ name: string, category: string, path: string }} target The other part.
     * @returns {boolean}
     */
    static _Occludes(by, target)
    {
        return by.name !== target.name && by.occludes.some(path => path === target.category || CjsPaperDollDefinition.occludes([ path ], target.path));
    }

    /**
     * Which parts are suppressed: runtime's suppression walk (`CjsCharacterAppearanceResolver.resolveSuppressions`)
     * over every active part whose option is resolved, an edge where one's `occludesModifiers` names another's category
     * or option path. Suppression runs from the roots; a cycle stays active. An unresolved option is not walked until its
     * resolution rebuilds the part, as the earlier walks took only resolved items. A suppressed part leaves every
     * target's bake (`ready`): occlusion drops, everywhere.
     *
     * A part's path is its option's content path where the option states one (decals, garments, hair, beard,
     * accessories), else its category: the colourised parts, eyes, skin and tattoos, which the content's occluders name
     * only by category or a folder above it (`makeup`, `makeup/eyebrows`, `tattoo`). What a part occludes is its
     * option's `occludesModifiers`, none where the option states none: no colourised, eye, skin or tattoo metadata names
     * any (content, resource index of build 3670638).
     *
     * Excludes failed contributions without changing requested selections.
     *
     * @param {import("./CjsPaperDollDefinition.js").CjsPaperDollDefinition} definition The settings.
     * @returns {{ suppressed: string[], cyclic: string[] }} The suppressed parts and the parts a cycle kept active.
     * @param {string[]} [excluded] Failed optional parts omitted from the effective outfit.
     */
    static suppress(definition, excluded = [])
    {
        const worn = CjsPaperDollInstance._Worn(definition, excluded);
        const edges = new Map();
        for (const target of worn) for (const by of worn)
        {
            if (by === target || !CjsPaperDollInstance._Occludes(by, target)) continue;
            if (!edges.has(target)) edges.set(target, []);
            edges.get(target).push({ owner: by, rules: new Set([ "occludesModifiers" ]) });
        }
        const { cyclic, applied } = CjsCharacterAppearanceResolver.resolveSuppressions(worn, edges);
        return { suppressed: [ ...new Set([ ...excluded, ...[ ...applied.keys() ].map(item => item.name) ]) ].sort(), cyclic: cyclic.map(item => item.name) };
    }

    /**
     * Whether a body carrier is shown: not while a worn item fills its category (a shoe is a `feet` option, as
     * `feet_nude` is) or occludes its category or path (`bottomouter/spacesuit_01` occludes `bottominner`; jackets
     * the sleeves); and a garment's own body piece (`garment`, from the library's `garmentDependants`) only while a
     * worn item names it among its dependants.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python.
     * @param {{ part: string, category: string, path: string, garment: boolean }} carrier The carrier: its lower-case
     *   part path, its category and the path occlusions are matched against.
     * @param {Array<{ category: string, occludes: string[], dependants: string[] }>} worn The worn items.
     * @returns {boolean} Whether it is shown.
     */
    static carrierShown(carrier, worn)
    {
        if (carrier.garment && !worn.some(item => item.dependants.some(path => path.toLowerCase() === carrier.part))) return false;
        return !worn.some(item => item.category === carrier.category
            || item.occludes.some(target => target === carrier.category || CjsPaperDollDefinition.occludes([ target ], carrier.path)));
    }

    /**
     * Each drawn dependant mesh's state for one update, by the library's entries
     * (`CjsCharacterLibraryManager.FetchMeshDependants`): shown while its owner is worn with an option, not suppressed,
     * its resolved garment lists the dependant, and no worn garment's own occludes remove it (`dependantMeshShown`);
     * its diffuse supplier must also be worn and unsuppressed. An empty diffuseOwner uses the requesting owner.
     * Its version is the owner's state field while shown, or 0 without a state field.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python. The library holds the entries; this applies them.
     * @param {Array<{ path: string, owner: string, diffuseOwner: string, state: string, diffuseSize: number[] }>} entries The library's entries.
     * @param {object} value The definition's values as the update applies them (`value[member].option` and the state field).
     * @param {Set<string>} suppressed The suppressed members (`suppress`).
     * @param {(member: string, option: string) => string[]} dependantsOf The resolved garment's dependants.
     * @param {string[][]} ownOccludes The worn, unsuppressed garments' own occludes (`dependantMeshShown`).
     * @returns {Array<{ path: string, owner: string, diffuseOwner: string, shown: boolean, state: number }>} One per entry, in order.
     */
    static meshDependantStates(entries, value, suppressed, dependantsOf, ownOccludes)
    {
        return entries.map(entry =>
        {
            const owner = value[entry.owner];
            const diffuseOwner = entry.diffuseOwner || entry.owner;
            const diffuse = value[diffuseOwner];
            const shown = owner.option !== "" && !suppressed.has(entry.owner) && dependantsOf(entry.owner, owner.option).includes(entry.path)
                && diffuse.option !== "" && !suppressed.has(diffuseOwner)
                && CjsPaperDollInstance.dependantMeshShown(entry.path, ownOccludes);
            return { path: entry.path, owner: entry.owner, diffuseOwner, shown, state: shown && entry.state ? owner[entry.state] : 0 };
        });
    }

    /**
     * Sets one area's effect to the values the library resolved for it (`CjsCharacterLibraryManager.FetchModelAreas`,
     * an area's `setup`): each texture through `SetResourceTexture2D`, each parameter through `SetParameter__Vector4`.
     * The library has resolved and merged them, leaving out what the area already holds; this sets them.
     *
     * Modelled on: the per-area half of EveSOF::FillMeshAreaVector (EveSOF.cpp:816-883), which adds the generic
     * shader's textures and parameters to an effect it has just created.
     * @adapted a parameter is set as a dynamic Vector4 that replaces the authored one: Carbon adds a constant parameter
     *   (`AddParameterVector4`, Tr2Effect.cpp:484-497, checking only constants, :1611-1623) beside an authored dynamic one,
     *   and a paper doll area's `.black` authors its `TransformUV0`, which must take the area's placement.
     * @param {object} effect The area's `Tr2Effect`.
     * @param {import("../library/CjsCharacterLibraryManager.js").CjsCharacterAreaValues} setup The area's setup.
     * @returns {void}
     */
    static applyAreaSetup(effect, setup)
    {
        for (const [ name, path ] of Object.entries(setup.textures)) effect.SetResourceTexture2D(name, path);
        for (const [ name, value ] of Object.entries(setup.parameters)) effect.SetParameter__Vector4(name, value);
    }

    /**
     * Loads one required body carrier, prepares its geometry and library-resolved areas, and hands the same model
     * to the caller. The caller moves its meshes into the combined body and owns that assembly; resMan owns reads.
     * This deliberately does not rebuild the carrier's cache before its meshes move.
     * @param {{modelPath: string, category: string, skeleton: string}} facts The library carrier and foundation paths.
     * @param {{Ready: function(Promise<*>): Promise<*>}} build Cancellation-aware build waits.
     * @returns {Promise<object>} The loaded carrier model, not attached or disposed here.
     * @adapted Moves required carrier preparation from Graphene without introducing a selected garment lifetime.
     */
    static async PrepareBodyCarrier({ modelPath, category, skeleton }, build)
    {
        const carrier = await this._PrepareSkinnedModel(modelPath, skeleton, build, false, false, "body carrier");
        for (const { effect, setup } of await this.ResolveModelAreas(carrier, modelPath, category, build))
        {
            await build.Ready(blue.resMan.Ready(effect.effectResource));
            this.applyAreaSetup(effect, setup);
        }
        return carrier;
    }

    /**
     * Prepares the supplied carriers and installs their same mesh references in the destination body model.
     * The destination list changes only after preparation and classification; its cache is then rebuilt once.
     * @param {object} model The destination body model, whose existing mesh array is updated in place.
     * @param {string} skeleton The supplied foundation skeleton path.
     * @param {object} data Resolved carrier records and shell, backing-cutout and mesh-copy rules from the library.
     * @param {{Ready: function(Promise<*>): Promise<*>}} build Cancellation-aware preparation waits.
     * @returns {Promise<object[]>} Carrier records with their original mesh references and resolved replacement records.
     * @adapted Moves the existing paper-doll assembly sequence from Graphene; partial source mutations and rebuild failures retain their existing behavior.
     */
    static async PrepareBodyCarrierAssembly(model, skeleton, data, build)
    {
        const carriers = [], meshes = [];
        for (const { path: part, category, garment, model: modelPath, occludes, shapes } of data.carriers)
        {
            const carrier = await this.PrepareBodyCarrier({ modelPath, category, skeleton }, build);
            if (garment) for (const mesh of carrier.meshes) mesh.display = false;
            carriers.push({ part, category, path: part, garment, meshes: [ ...carrier.meshes ], occludes, utility: shapes, shown: !garment });
            meshes.push(...carrier.meshes);
        }
        for (const carrier of carriers)
        {
            carrier.shells = new Set(carrier.garment ? [] : this.carrierShells(carrier.meshes, data.cutMaskClip));
            if (!data.shells.draw) for (const mesh of carrier.shells) mesh.display = false;
            this.clearBackingCutout(carrier.meshes, data.backingCutout);
        }
        for (const dependant of carriers.filter(carrier => carrier.garment))
            dependant.replaces = carriers.filter(part => !part.garment && this.meshReplacesWhole(dependant.meshes, part.meshes, data.meshCopy.positionScale));
        model.meshes.length = 0;
        model.meshes.push(...meshes);
        model.RebuildCachedData();
        return carriers;
    }

    /**
     * Prepares a foundation body or generic head, including its skeleton and cached mesh data.
     * Area setup is separate: the generic head borrows its eye-wet effect after this call.
     * @param {string} path The library-selected model path.
     * @param {string} skeleton The foundation skeleton path.
     * @param {{Ready: function(Promise<*>): Promise<*>}} build Cancellation-aware build waits.
     * @returns {Promise<object>} The same resMan-owned model, ready for host material binding.
     * @adapted Moves active foundation model preparation from Graphene into the existing instance owner.
     */
    static PrepareFoundationModel(path, skeleton, build)
    {
        return this._PrepareSkinnedModel(path, skeleton, build, true, true, "skinned model");
    }

    /**
     * Prepares each supplied body area's shader, binds its input maps, then waits for its current texture resources.
     * Areas remain ordered; each area's resource waits run together after its native texture parameters are updated.
     * @param {object[]} areas The body mesh areas in their existing preparation order.
     * @param {Record<string, string>} bindings The supplied resource names and paths, applied in entry order.
     * @param {{Ready: function(Promise<*>): Promise<*>}} build Cancellation-aware waits before binding and before the next area.
     * @returns {Promise<void>} Resolves when every area's current resources have finished preparing.
     * @adapted Moves initial paper-doll body material application from Graphene, preserving native parameter creation and partial bindings on failure.
     */
    static async PrepareBodyAreaMaterials(areas, bindings, build)
    {
        for (const area of areas)
        {
            const effect = area.effect;
            await build.Ready(blue.resMan.Ready(effect.effectResource));
            for (const [ name, path ] of Object.entries(bindings)) effect.SetResourceTexture2D(name, path);
            await build.Ready(Promise.all(effect.resources.map(parameter => parameter.GetResource()).filter(Boolean).map(resource => blue.resMan.Ready(resource))));
        }
    }

    /**
     * Gives the supplied head area the exact effect of the library-selected reference area.
     * Both models and the shared effect retain their existing owners; this operation creates no attachment.
     * @param {object} head The prepared generic head model.
     * @param {{head: {mesh: string, batchType: number, area: number}, reference: {model: string, mesh: string, batchType: number, area: number}}} borrow The library-resolved area addresses.
     * @param {{Ready: function(Promise<*>): Promise<*>}} build Cancellation-aware build waits.
     * @returns {Promise<object>} The head's eye-wet mesh, with its selected area updated.
     * @throws {Error} If the reference cannot be loaded or either addressed area is absent.
     * @adapted Moves the existing paper-doll eye-wet borrow into application code; Carbon exposes the area's effect pointer but no such preparation sequence.
     */
    static async PrepareEyeWetMaterial(head, borrow, build)
    {
        const wet = head.meshes.find(mesh => mesh.name === borrow.head.mesh);
        const bakedReference = await build.Ready(blue.resMan.LoadObject(borrow.reference.model));
        if (!bakedReference) throw Error("Cannot load the eye-wet reference " + borrow.reference.model);
        const wetReference = bakedReference.visualModel.meshes.find(mesh => mesh.name === borrow.reference.mesh);
        const wetArea = wet?.GetAreas(borrow.head.batchType)?.[borrow.head.area], referenceArea = wetReference?.GetAreas(borrow.reference.batchType)?.[borrow.reference.area];
        if (!wetArea || !referenceArea) throw Error("Missing authored eye-wetness material");
        wetArea.effect = referenceArea.effect;
        return wet;
    }

    /**
     * Selects generic-head meshes by the library's sex-specific names, requiring exactly one mesh per name.
     * The returned groups retain mesh references when the host moves them into the shared skinned model.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python.
     * @param {{ meshes: object[] }} model The prepared generic head.
     * @param {{ headSkinMeshes: string[], headEyeMeshes: string[], headLashMeshes: string[] }} facts The library's sex facts.
     * @returns {{ skin: object[], eyes: object[], lashes: object[] }} Mesh references in each authored list's order.
     */
    static ResolveHeadMeshes(model, facts)
    {
        const resolve = names => names.map(name =>
        {
            const matches = model.meshes.filter(mesh => mesh.name === name);
            if (matches.length !== 1) throw new Error("Expected one head mesh named " + name + ", found " + matches.length);
            return matches[0];
        });
        return { skin: resolve(facts.headSkinMeshes), eyes: resolve(facts.headEyeMeshes), lashes: resolve(facts.headLashMeshes) };
    }

    /**
     * Pairs the library's resolved area records with a loaded model by mesh position and per-batch ordinal.
     * This does not apply setup: the host can first replace a borrowed eye-wet effect.
     * @param {object} model The loaded model.
     * @param {string} path Its library model path.
     * @param {string} category The library area category.
     * @param {{Ready: function(Promise<*>): Promise<*>}} build Cancellation-aware build waits.
     * @returns {Promise<object[]>} Area, effect, region and setup records in library order.
     */
    static async ResolveModelAreas(model, path, category, build)
    {
        const listed = await build.Ready(blue.characterLibrary.FetchModelAreas(path, category));
        const areas = [];
        for (const [ position, mesh ] of model.meshes.entries())
        {
            const counts = new Map();
            for (const record of listed.meshes[position].areas)
            {
                const ordinal = counts.get(record.batchType) ?? 0;
                counts.set(record.batchType, ordinal + 1);
                if (!record.shader) continue;
                const area = mesh.GetAreas(record.batchType)[ordinal];
                areas.push({ mesh, area, effect: area.effect, region: record.region, setup: record.setup });
            }
        }
        return areas;
    }

    /** Shared resource sequence for required carriers and foundation models; only the latter rebuilds its cache. */
    static async _PrepareSkinnedModel(path, skeleton, build, waitSkeleton, rebuild, label)
    {
        const model = await build.Ready(blue.resMan.LoadObject(path));
        if (!model) throw new Error("Cannot load " + label + " " + path);
        model.geometryResPath = skeleton;
        model.Initialize();
        for (const mesh of model.meshes) mesh.InitializeGeometryResource();
        await build.Ready(Promise.all([
            ...(waitSkeleton ? [ blue.resMan.Ready(model.geometryRes) ] : []),
            ...model.meshes.map(mesh => blue.resMan.Ready(mesh.GetGeometryResource()))
        ]));
        if (rebuild) model.RebuildCachedData();
        return model;
    }

    static scratch = { vec3_0: vec3.create(), vec4_0: vec4.create() };

    /** Each garment mesh's share of vertices on a carrier mesh, by garment mesh then carrier mesh (`meshCopyShare`). */
    static _copyShares = new WeakMap();

    /**
     * A nude carrier's cut-mask shells, by the library's `cutMaskClip` rule: the meshes whose every area is transparent
     * with the rule's influence parameter above its threshold (`torso_nude`'s `Torso5Shape`, `BridgeShape` and
     * `Torso4Shape`). Whether they draw is the library's `shells.draw`.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python.
     * @param {object[]} meshes The carrier's `Tr2Mesh`es.
     * @param {{ influence: string, above: number }} rule The library's `cutMaskClip`.
     * @returns {object[]} The shells, in the given order.
     */
    static carrierShells(meshes, rule)
    {
        return meshes.filter(mesh => !mesh.opaqueAreas.length && !mesh.decalAreas.length && mesh.transparentAreas.length > 0
            && mesh.transparentAreas.every(area =>
            {
                const influence = area.effect.FindParameterByName(rule.influence);
                return influence !== null && influence.GetValue() > rule.above;
            }));
    }

    /**
     * Sets the backing areas' cutout weight by the library's `backingCutout` rule: each opaque and decal area of the
     * meshes whose cutout colour parameter has a weight above the rule's keeps its colour with the rule's weight, so it
     * draws the composite instead of darkening towards its cutout colour.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python.
     * @param {object[]} meshes A carrier's `Tr2Mesh`es.
     * @param {{ parameter: string, alpha: number }} rule The library's `backingCutout`.
     * @returns {void}
     */
    static clearBackingCutout(meshes, rule)
    {
        const { vec4_0 } = CjsPaperDollInstance.scratch;
        for (const mesh of meshes) for (const area of [ ...mesh.opaqueAreas, ...mesh.decalAreas ])
        {
            const cutout = area.effect.FindParameterByName(rule.parameter);
            if (cutout === null || cutout.value[3] <= rule.alpha) continue;
            cutout.SetValue(vec4.set(vec4_0, cutout.value[0], cutout.value[1], cutout.value[2], rule.alpha));
        }
    }

    /**
     * A mesh's bind-pose vertex positions as keys at a position scale (`meshCopy.positionScale`: 10000 keys them to
     * 0.1 mm), from its geometry's resident CPU payload.
     *
     * Ours (no Carbon counterpart).
     * @param {object} mesh A loaded `Tr2Mesh`.
     * @param {number} scale The position scale.
     * @returns {Set<string>} The position keys.
     */
    static meshPositionKeys(mesh, scale)
    {
        const { vec3_0 } = CjsPaperDollInstance.scratch;
        const positions = TriGeometryRes.getMeshPositions(mesh.GetGeometryResource().RequireIntersectionMeshes()[mesh.meshIndex]);
        const keys = new Set();
        for (let index = 0; index < TriGeometryRes.getPositionCount(positions); index++)
            if (TriGeometryRes.copyPosition(vec3_0, positions, index)) keys.add(Math.round(vec3_0[0] * scale) + "," + Math.round(vec3_0[1] * scale) + "," + Math.round(vec3_0[2] * scale));
        return keys;
    }

    /**
     * The share of a garment mesh's bind-pose vertices that sit on a carrier mesh's (`meshPositionKeys`), cached per
     * pair. A garment mesh of a carrier mesh's name is the carrier's copy at the library's `meshCopy.share` or above.
     *
     * Ours (no Carbon counterpart).
     * @param {object} copy The garment's `Tr2Mesh`.
     * @param {object} mesh The carrier's `Tr2Mesh`.
     * @param {number} scale The position scale (`meshCopy.positionScale`).
     * @returns {number} From 0 to 1.
     */
    static meshCopyShare(copy, mesh, scale)
    {
        let byMesh = CjsPaperDollInstance._copyShares.get(copy);
        if (!byMesh) CjsPaperDollInstance._copyShares.set(copy, byMesh = new WeakMap());
        if (!byMesh.has(mesh))
        {
            const keys = CjsPaperDollInstance.meshPositionKeys(mesh, scale), own = CjsPaperDollInstance.meshPositionKeys(copy, scale);
            let on = 0;
            for (const key of own) if (keys.has(key)) on++;
            byMesh.set(mesh, own.size ? on / own.size : 0);
        }
        return byMesh.get(mesh);
    }

    /**
     * Whether a garment's body piece replaces a whole nude carrier: one of its meshes has a carrier mesh's name and
     * every one of its vertices on that mesh's (the collar's `Torso4Shape` is `torso_nude`'s). The carrier was cut down
     * to make it, so it hides while the piece shows.
     *
     * Ours (no Carbon counterpart).
     * @param {object[]} pieceMeshes The garment piece's `Tr2Mesh`es.
     * @param {object[]} carrierMeshes The nude carrier's `Tr2Mesh`es.
     * @param {number} scale The position scale (`meshCopy.positionScale`).
     * @returns {boolean} Whether it replaces the carrier.
     */
    static meshReplacesWhole(pieceMeshes, carrierMeshes, scale)
    {
        return pieceMeshes.some(copy =>
        {
            const original = carrierMeshes.find(mesh => mesh.name === copy.name);
            if (!original) return false;
            const keys = CjsPaperDollInstance.meshPositionKeys(original, scale);
            return [ ...CjsPaperDollInstance.meshPositionKeys(copy, scale) ].every(key => keys.has(key));
        });
    }

    /**
     * Whether a carrier mesh draws: its carrier is shown (`carrierShown`) and not replaced whole by a shown garment
     * piece (`meshReplacesWhole`); it is not a shell while shells do not draw (`carrierShells`, `shells.draw`); and a
     * nude carrier's mesh is not copied by a shown garment model (`meshCopyShare` at `meshCopy.share` or above). A
     * garment's own body piece draws whole.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python.
     * @param {{ shown: boolean, garment: boolean, replaced: boolean, shell: boolean, copyShares: number[] }} mesh The
     *   mesh's facts: its carrier's state, whether it is a shell, and each same-named shown garment mesh's share.
     * @param {{ meshCopy: { share: number }, shells: { draw: boolean } }} carriers The library's body carriers.
     * @returns {boolean} Whether it draws.
     */
    static carrierMeshDrawn(mesh, carriers)
    {
        if (!mesh.shown || mesh.replaced) return false;
        if (mesh.shell && !carriers.shells.draw) return false;
        return mesh.garment || !mesh.copyShares.some(share => share >= carriers.meshCopy.share);
    }

    /**
     * Applies the existing carrier visibility rules to the supplied meshes in order.
     * All carrier states settle before replacement lookup; earlier mesh updates remain if a later operation fails.
     * @param {object[]} carriers Prepared carriers with their mesh, shell and replacement references.
     * @param {object[]} worn The caller's already-selected worn items.
     * @param {object[]} garmentMeshes Shown garment meshes whose same-named copies may replace carrier meshes.
     * @param {{meshCopy: {positionScale: number, share: number}, shells: {draw: boolean}}} rules The library's carrier rules.
     * @returns {Array<{name: string, share: number}>} Copy-share evidence in encounter order, without display formatting.
     * @adapted Moves ordered paper-doll mesh visibility application from Graphene; Carbon exposes mesh display but no carrier-selection sequence.
     */
    static ApplyBodyCarrierVisibility(carriers, worn, garmentMeshes, rules)
    {
        const shares = [];
        const copyShares = mesh => garmentMeshes.filter(copy => copy.name === mesh.name).map(copy =>
        {
            const share = this.meshCopyShare(copy, mesh, rules.meshCopy.positionScale);
            shares.push({ name: copy.name, share });
            return share;
        });
        for (const carrier of carriers) carrier.shown = this.carrierShown(carrier, worn);
        const replacedParts = new Set(carriers.filter(carrier => carrier.garment && carrier.shown).flatMap(carrier => carrier.replaces));
        for (const carrier of carriers) for (const mesh of carrier.meshes)
            mesh.display = this.carrierMeshDrawn({ shown: carrier.shown, garment: carrier.garment, replaced: replacedParts.has(carrier),
                shell: carrier.shells.has(mesh), copyShares: carrier.shown && !carrier.garment ? copyShares(mesh) : [] }, rules);
        return shares;
    }

    /**
     * The nude carrier area effects the composed cut mask clips, by the library's rule
     * (`CjsCharacterLibraryManager.FetchBodyCarriers(sex)`, its `cutMaskClip`): those holding the rule's mask resource whose
     * influence parameter is above its threshold. The caller sets the rule's clip parameter on them and passes only
     * nude carriers' areas: a garment's own body piece is the garment's, and its mask would cut it away.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python. The library holds the rule; this applies it.
     * @param {object[]} effects The nude carriers' area effects (`Tr2Effect`).
     * @param {{ resource: string, influence: string, above: number }} rule The library's `cutMaskClip`.
     * @returns {object[]} The effects to clip, in the given order.
     */
    static cutMaskClipEffects(effects, rule)
    {
        return effects.filter(effect =>
        {
            const influence = effect.FindParameterByName(rule.influence);
            return effect.GetResourceByName(rule.resource) !== null && influence !== null && influence.GetValue() > rule.above;
        });
    }

    /**
     * The utility shapes a worn garment's dependants add to its fitting (the tuck rule). Every dependant brings its
     * metadata's utility-shape requests, for the garment, and its occlusions, which protect no owner:
     * `dependants/boottucking/standard` suppresses its own garment's boot pinch as well as any other's, and
     * `standard/v1` the boots' trouser tucks; a weighted one sets its morph (`resolveUtilityShapes`), exactly as
     * authored, with no filtering by kind or target: what the garments' metadata says is done exactly. `hidesBootShin` does not select them; both directions set it differently. The result goes to
     * `resolveUtilityShapes` with the worn items' own requests and occlusions. Every entry a dependant's metadata
     * states has a rule or throws: a request that names no utility shape and a
     * utility shape that does not decode throw; an occlude outside `utilityshapes/` is the owner's (`dependantOccludes`).
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python. The library stores the metadata; this applies it.
     * @param {Array<{ path: string, shapes: { requests: object[], occlusions: object[] } }>} dependants The garment's
     *   dependants as the library hands them out, decoded (`CjsCharacterLibraryManager.FetchDependantPart`).
     * @returns {{ requests: object[], occlusions: Array<{ modifierPath: string, targetName: string, weight: ?number,
     *   protectedOwner: null }> }} The shapes to add; the caller sets each request's owner and each weighted occlusion's.
     * @throws {Error} For an entry no rule reads, naming the dependant kind, the entry and the file.
     */
    static dependantShapes(dependants)
    {
        return { requests: dependants.flatMap(dependant => dependant.shapes.requests), occlusions: dependants.flatMap(dependant => dependant.shapes.occlusions) };
    }

    /**
     * What a worn item's dependants occlude, for the suppression walk: every entry of each dependant's
     * `occludesModifiers` outside `utilityshapes/` (those are `dependantShapes`'), cut to its path as the owner's own
     * occludes are. The owner occludes them as if it stated them: `outer/vanguardf01` v6 brings
     * `accessories/masks/mask_big_f`, whose metadata occludes `accessories/chin`, `accessories/lips` and
     * `accessories/nose`, so the suit with that mask suppresses those piercings: every instruction the content
     * gives is followed.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python. The library stores the metadata; this applies it.
     * @param {Array<{ occludes: string[] }>} dependants The dependants as the library hands them out, decoded (`FetchDependantPart`).
     * @returns {string[]} The occluded paths, each once, in order.
     */
    static dependantOccludes(dependants)
    {
        return [ ...new Set(dependants.flatMap(dependant => dependant.occludes)) ];
    }

    /**
     * Which of a worn garment's dependants are there for the tuck rule (`dependantShapes`): the same ones whose mesh
     * draws (`dependantMeshShown`), those no worn, unsuppressed garment's own `occludesModifiers` remove. A dependant is
     * there or not as a whole, mesh and shapes together: what is and is not visible is resolved first. Dropping the shapes of a drape that still draws left `pushdrapeshape` unset, so a waistband (a
     * bottom whose `dependants/waisttucking/standard` occludes `dependants/drape`) cut through it. The conflicts its
     * shapes meet (the drape's `pinchleftlowerhipsshape#0.2` against the waist tuck's `#2.0`) resolve by layer
     * (`CjsCharacterAppearanceResolver.resolveUtilityShapes`).
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python. The library stores the metadata; this applies it.
     * @template {{ path: string }} T
     * @param {T[]} dependants The garment's dependants, each with its lower-case modifier path.
     * @param {string[][]} ownOccludes Each worn, unsuppressed garment's own occludes (its option's `ownOccludes`).
     * @returns {T[]} The dependants no list removes, in order.
     */
    static shownDependants(dependants, ownOccludes)
    {
        return dependants.filter(dependant => CjsPaperDollInstance.dependantMeshShown(dependant.path, ownOccludes));
    }

    /**
     * Whether a dependant's mesh draws (the drape a top lists): only a worn, unsuppressed garment's own
     * `occludesModifiers` remove it (`armorsuitcf01` lists `dependants/drape`). A dependant's occlusion of it (a
     * bottom's `dependants/waisttucking/standard`) cancels only its shapes (`shownDependants`), so a tucked tank top
     * over trousers keeps its lower part.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python. The library stores the metadata; this applies it.
     * @param {string} path The dependant's modifier path (`dependants/drape/standard`).
     * @param {string[][]} ownOccludes Each worn, unsuppressed garment's own occludes (its option's `ownOccludes`).
     * @returns {boolean} True while no garment's own metadata occludes it.
     */
    static dependantMeshShown(path, ownOccludes)
    {
        return !ownOccludes.some(list => CjsPaperDollDefinition.occludes(list, path));
    }

    /**
     * Labels one worn item's own and promoted utility shapes for the fitting walk. Its own occlusions protect no
     * owner; promoted dependant occlusions keep their decoded protection. No source record is mutated.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python.
     * @param {string} owner The wearing member or carrier part.
     * @param {string} category The item's category.
     * @param {{ path: string, occludes: string[], utility: { requests: object[], occlusions: object[] } }} record The selected option or carrier.
     * @param {?{ requests: object[], occlusions: object[] }} [promoted] Shown dependant shapes.
     * @returns {{ owner: string, category: string, path: string, occludes: string[], requests: object[], occlusions: object[] }} The fitting item.
     */
    static CreateFittingItem(owner, category, record, promoted = null)
    {
        return {
            owner,
            category,
            path: record.path,
            occludes: record.occludes,
            requests: [ ...record.utility.requests, ...(promoted ? promoted.requests : []) ].map(request => ({ ...request, owner })),
            occlusions: [
                ...record.utility.occlusions.map(occlusion => ({ ...occlusion, protectedOwner: null, owner })),
                ...(promoted ? promoted.occlusions : []).map(occlusion => ({ ...occlusion, owner }))
            ]
        };
    }

    /**
     * Projects one resolved garment's shown dependant shapes into its fitting item.
     * @param {string} member The wearing paper-doll member, whose category the library supplies.
     * @param {object} option Resolved garment facts with own utility shapes and promoted dependants.
     * @param {string[][]} ownOccludes The active garments' own occlusion lists.
     * @returns {object} The annotated fitting item with the option's original dependant-path array.
     * @adapted Moves the host's existing garment fitting projection beside its dependant visibility and item annotation rules.
     */
    static CreateGarmentFittingItem(member, option, ownOccludes)
    {
        const kept = CjsPaperDollInstance.shownDependants(option.fitting.promoted.dependants, ownOccludes);
        const shapes = { requests: kept.flatMap(dependant => dependant.requests), occlusions: kept.flatMap(dependant => dependant.occlusions) };
        return { ...CjsPaperDollInstance.CreateFittingItem(member, CjsCharacterLibraryManager.partCategory(member),
            { ...option, utility: option.fitting.utility }, shapes), dependants: option.dependants };
    }

    /**
     * The fitting of the worn items (garments, the shown body carriers, hair and accessories): every item is active
     * unless the suppression walk suppressed its owner (a shown carrier is never occluded by an active item, so never
     * suppressed). The active items' utility shapes resolve by `resolveUtilityShapes`: an occluded shape is dropped,
     * and a conflict between weighted settings goes to the paper doll part in the higher layer (`GetLayer`); a body
     * carrier has no layer. Differing weights left unresolved apply nothing.
     *
     * Ours (no Carbon counterpart): the client's paper doll is Python.
     * @param {import("./CjsPaperDollDefinition.js").CjsPaperDollDefinition} definition The settings.
     * @param {Array<{ owner: string, requests: object[], occlusions: object[] }>} items The worn items, each with its
     *   owner (a paper doll part or a carrier) and its decoded utility-shape requests and occlusions.
     * @param {{ suppressed: string[], cyclic: string[] }} suppression The suppression walk (`GetSuppression`).
     * @returns {{ weights: Object<string, number>, suppressed: string[], conflicts: string[], inactive: string[],
     *   cyclic: string[] }} The morph weights by lower-case target name, the modifier paths with suppressed requests,
     *   the paths in conflict, the suppressed items' owners and the walk's cyclic parts.
     */
    static fitting(definition, items, suppression)
    {
        const { suppressed, cyclic } = suppression;
        const active = items.filter(item => !suppressed.includes(item.owner));
        const layer = owner => CjsPaperDollDefinition.parts.includes(owner) ? definition.GetLayer(owner) : null;
        const groups = CjsCharacterAppearanceResolver.resolveUtilityShapes(active.flatMap(item => item.requests), active.flatMap(item => item.occlusions), layer);
        const weights = {};
        for (const group of groups) if (!group.conflict) for (const request of group.retained) weights[request.targetName.toLowerCase()] = request.weight;
        return {
            weights,
            suppressed: groups.filter(group => group.suppressed.length).map(group => group.modifierPath),
            conflicts: groups.filter(group => group.conflict).map(group => group.modifierPath),
            inactive: items.filter(item => suppressed.includes(item.owner)).map(item => item.owner),
            cyclic
        };
    }


    /**
     * A target's ready capture: each part's settings (`CaptureTarget`), the suppression walk, and the ready lists the
     * composition draws. `order` is the bake order without the suppressed parts: an occluded part leaves every target's
     * bake. The head's `brow` list is the parts after the eyebrows: what covers the brows on the
     * face covers them on the brow mesh.
     *
     * Excludes failed contributions without changing requested selections.
     *
     * @param {import("./CjsPaperDollDefinition.js").CjsPaperDollDefinition} definition The settings.
     * @param {number} target The target, a `PaperDollTarget` bit.
     * @param {string[]} [names] Its parts in bake order; `GetLayerOrder`'s by default.
     * @param {{ suppressed: string[], cyclic: string[] }} [suppression] The walk; `suppress`'s by default.
     * @returns {object} The capture: each part's settings by name, `order` (the ready order), `lists`, `suppressed`,
     *   `cyclic` and `occluded`.
     * @param {string[]} [excluded] Failed optional parts omitted from the effective outfit.
     */
    static ready(definition, target, names = definition.GetLayerOrder(target), suppression = CjsPaperDollInstance.suppress(definition), excluded = [])
    {
        const state = definition.CaptureTarget(target, names);
        state.occluded = definition.GetOccluded(excluded);
        for (const name of excluded) if (state[name]) state[name].option = "";
        const order = names.filter(name => !suppression.suppressed.includes(name));
        const brow = order.indexOf("eyebrows");
        state.order = order;
        state.lists = target === PaperDollTarget.HEAD ? { order, brow: brow === -1 ? [] : order.slice(brow + 1) } : { order };
        state.suppressed = suppression.suppressed;
        state.cyclic = suppression.cyclic;
        return state;
    }

    /**
     * Attaches an already-prepared beard fur effect to borrowed face ranges. The application owns only the
     * appended transparent areas; the host, source ranges, effects and composed texture remain with their owners.
     * The caller decides whether a selected beard has fur, and passes null for a baked-only or suppressed beard.
     *
     * Carbon has no paper doll; this is the application seam for Graphene's existing fur-shell attachment.
     *
     * @param {object} options Borrowed host and face meshes, diagnostic area name, build signal and publication fence.
     * @returns {{apply: function(?object): void, dispose: function(): Promise<void>}} The owned attachment.
     */
    CreateBeardAttachment({ host, faceMeshes, areaName = "", signal, retireMaterials })
    {
        signal.throwIfAborted();
        if (this._beardAttachments.size) throw new Error("Beard attachment already exists");
        if (typeof retireMaterials !== "function") throw new TypeError("Beard attachment needs a retirement fence");
        // Snapshot before inserting anything: newly appended shells must never become source ranges.
        const ranges = [];
        for (const mesh of new Set(faceMeshes))
            for (const batch of [ TriBatchType.TRIBATCHTYPE_OPAQUE, TriBatchType.TRIBATCHTYPE_DECAL,
                TriBatchType.TRIBATCHTYPE_TRANSPARENT ])
                for (const source of mesh.GetAreas(batch))
                    ranges.push({ mesh, index: source.index, count: source.count });
        const owned = [], effects = new Set();
        let closed = false, cleanup = null;
        const batch = TriBatchType.TRIBATCHTYPE_TRANSPARENT;
        const detach = pairs =>
        {
            let changed = false;
            const errors = [];
            for (const { mesh, area } of pairs)
            {
                area.display = false;
                area.effect = null;
                try
                {
                    // RemoveArea guards a missing identity. BlueList.Remove(-1) would clear the entire list.
                    if (mesh.RemoveArea(batch, area)) changed = true;
                }
                catch (error) { errors.push(error); }
            }
            return { changed, errors };
        };
        const attachment = {
            /** The areas actually appended, for the host's existing diagnostic report. */
            describe: () => owned.map(({ mesh, area }) => ({ mesh: mesh.name, index: area.index, count: area.count })),
            apply: effect =>
            {
                signal.throwIfAborted();
                if (closed) throw new Error("Beard attachment is disposed");
                if (effect && !owned.length && ranges.length)
                {
                    const inserted = [];
                    try
                    {
                        for (const { mesh, index, count } of ranges)
                        {
                            const area = new Tr2MeshArea();
                            area.name = areaName;
                            area.index = index;
                            area.count = count;
                            area.effect = effect;
                            area.display = true;
                            // A list notification may throw after insertion; retain that area for rollback too.
                            try
                            {
                                if (!mesh.AddArea(batch, area)) throw new Error("Cannot attach beard area");
                            }
                            catch (error)
                            {
                                if (mesh.transparentAreas.FindKey(area) >= 0) inserted.push({ mesh, area });
                                else CjsGraph.finalDelete(area);
                                throw error;
                            }
                            inserted.push({ mesh, area });
                        }
                        host.ResetAnimationBindings();
                    }
                    catch (error)
                    {
                        const rollback = detach(inserted);
                        if (rollback.changed)
                            try { host.ResetAnimationBindings(); }
                            catch (failure) { rollback.errors.push(failure); }
                        for (const pair of inserted)
                        {
                            if (pair.area.GetOwnerMeshes().length) owned.push(pair);
                            else CjsGraph.finalDelete(pair.area);
                        }
                        if (owned.length) effects.add(effect);
                        if (rollback.errors.length)
                        {
                            closed = true; // Failed rollback keeps its owned areas for disposal; no retry may duplicate them.
                            throw new AggregateError([ error, ...rollback.errors ], "Beard attachment rollback failed");
                        }
                        throw error;
                    }
                    owned.push(...inserted);
                }
                if (effect && owned.length) effects.add(effect);
                for (const { area } of owned)
                {
                    area.effect = effect;
                    area.display = !!effect;
                }
            },
            dispose: () =>
            {
                if (cleanup) return cleanup;
                closed = true;
                signal.removeEventListener("abort", aborted);
                cleanup = (async () =>
                {
                    const detached = detach(owned), errors = detached.errors;
                    if (detached.changed)
                        try { host.ResetAnimationBindings(); }
                        catch (error) { errors.push(error); }
                    // Keep the area objects alive until the prior draw's material publication has retired.
                    let retired = false;
                    try { await retireMaterials([ ...effects ]); retired = true; }
                    catch (error) { errors.push(error); }
                    if (retired)
                    {
                        const retained = [];
                        for (const pair of owned)
                        {
                            if (pair.area.GetOwnerMeshes().length)
                            {
                                retained.push(pair);
                                errors.push(new Error("Beard area remains attached to a mesh"));
                            }
                            else try { CjsGraph.finalDelete(pair.area); }
                                catch (error) { retained.push(pair); errors.push(error); }
                        }
                        owned.splice(0, owned.length, ...retained);
                    }
                    if (!owned.length)
                    {
                        ranges.length = 0;
                        effects.clear();
                        this._beardAttachments.delete(attachment);
                    }
                    if (errors.length) throw new AggregateError(errors, "Beard attachment retirement failed");
                })();
                cleanup.catch(() => {}); // The returned cleanup still reports a failed retirement.
                return cleanup;
            }
        };
        const aborted = () => { attachment.dispose().catch(() => {}); };
        signal.addEventListener("abort", aborted, { once: true });
        this._beardAttachments.add(attachment);
        return attachment;
    }

    /**
     * Owns a dependant's version models, lazy switching and native retirement. Library versions and composed
     * materials are inputs; this operation creates no wardrobe selection or material target.
     * @adapted Application drape ownership uses native meshes and binding resets; Carbon has no paper-doll manager.
     * @param {object} entry The actual library mesh-dependant entry, including its ordered versions.
     * @param {object} foundation The resolved skeleton and support bindings.
     * @param {object} options Host, shared surface consumers, signal, retirement fence and host callbacks.
     * @returns {Promise<object>} Prepared initial model and explicit morph, state and lifetime operations.
     */
    async CreateDrapeAttachment(entry, foundation, { host, surface, signal, retireMaterials, onReady, onError })
    {
        signal.throwIfAborted();
        if (typeof retireMaterials !== "function") throw new TypeError("Drape attachment needs a retirement fence");
        const facts = structuredClone(entry), base = structuredClone(foundation);
        const states = facts.versions.map((version, index) => ({ name: version.name, index, value: null, loading: null }));
        const owners = new Set();
        let closed = false, cleanup = null, listener = null, diffuse = null, current = 0, shown = null, visible = false;
        const active = () => { signal.throwIfAborted(); if (closed) throw new Error("Drape attachment is disposed"); };
        const wait = async resource =>
        {
            if (!resource) throw new Error("Drape attachment resource is unavailable");
            await blue.resMan.Ready(resource);
            active();
        };
        const bindDiffuse = owner =>
        {
            if (diffuse) for (const effect of owner.effects) effect.GetResourceByName("DiffuseMap").SetResource(diffuse);
        };
        const move = (owner, join) =>
        {
            if (join)
            {
                owner.model.meshes.length = 0;
                for (const mesh of owner.meshes) if (!host.meshes.includes(mesh)) host.meshes.push(mesh);
            }
            else
            {
                for (const mesh of owner.meshes)
                {
                    const index = host.meshes.indexOf(mesh);
                    if (index !== -1) host.meshes.splice(index, 1);
                    if (!owner.model.meshes.includes(mesh)) owner.model.meshes.push(mesh);
                }
            }
            for (const mesh of owner.meshes) mesh.display = join;
        };
        const retire = owner =>
        {
            if (owner.retirement) return owner.retirement;
            owner.retirement = (async () =>
            {
                // These are raw preparation/morph operations, never their handlers which request retirement.
                await Promise.allSettled([ owner.work, owner.morphWork ]);
                const errors = [];
                let changed = false;
                for (const mesh of owner.meshes)
                {
                    mesh.display = false;
                    const index = host.meshes.indexOf(mesh);
                    if (index !== -1)
                        try { host.meshes.splice(index, 1); changed = true; }
                        catch (error) { errors.push(error); }
                }
                if (changed)
                    try { host.ResetAnimationBindings(); }
                    catch (error) { errors.push(error); }
                for (const effect of owner.registered)
                {
                    const index = surface.indexOf(effect);
                    if (index !== -1) surface.splice(index, 1);
                }
                owner.registered.length = 0;
                if (owner.model)
                    try { this.RemoveMorphEntries(owner.model); }
                    catch (error) { errors.push(error); }
                if (shown === owner) shown = null;
                if (owner.state.value === owner) owner.state.value = null;
                let retired = false;
                try { await retireMaterials([ ...owner.effects ]); retired = true; }
                catch (error) { errors.push(error); }
                if (owner.meshes.some(mesh => host.meshes.includes(mesh))) errors.push(new Error("Drape remains attached to host"));
                else if (retired)
                {
                    try
                    {
                        for (const effect of owner.effects) CjsGraph.finalDelete(effect);
                        for (const mesh of owner.meshes) CjsGraph.finalDelete(mesh);
                        if (owner.model) CjsGraph.finalDelete(owner.model);
                        owners.delete(owner);
                    }
                    catch (error) { errors.push(error); }
                }
                if (errors.length) throw new AggregateError(errors, "Drape state retirement failed");
            })();
            owner.retirement.catch(() => {});
            return owner.retirement;
        };
        const morph = owner =>
        {
            if (owner.morphStarted) return owner.morphWork;
            owner.morphStarted = true;
            // Retain the fence before invoking the listener: it may close the character synchronously.
            let resolve, reject;
            const work = new Promise((done, failed) => { resolve = done; reject = failed; });
            owner.morphWork = work.then(() =>
            {
                active();
                for (const effect of owner.effects)
                {
                    surface.push(effect);
                    owner.registered.push(effect);
                }
                owner.ready = true;
            });
            try { Promise.resolve(listener(owner.model)).then(resolve, reject); }
            catch (error) { reject(error); }
            return owner.morphWork;
        };
        const load = state =>
        {
            if (state.loading) return state.loading;
            active();
            const owner = { state, model: null, meshes: [], effects: new Set(), areas: [], registered: [],
                ready: false, morphStarted: false, morphWork: Promise.resolve(), work: null, retirement: null };
            owners.add(owner);
            owner.work = Promise.resolve().then(async () =>
            {
                active();
                const input = await blue.characterLibrary.FetchMeshDependantInput(facts, state.index, base);
                active();
                const part = CjsCharacterPartBuilder.Build(input);
                if (!part.model) throw new Error("Required drape state model is unavailable");
                owner.model = new Tr2SkinnedModel();
                try { CjsGraph.copy(part.model, owner.model); }
                finally
                {
                    owner.meshes.push(...owner.model.meshes);
                    for (const mesh of owner.meshes) for (const area of CjsPaperDollInstance.garmentAreas(mesh))
                        if (area.effect) owner.effects.add(area.effect);
                }
                active();
                await wait(owner.model.geometryRes);
                for (const mesh of owner.meshes)
                {
                    mesh.InitializeGeometryResource();
                    await wait(mesh.GetGeometryResource());
                    mesh.display = false;
                }
                owner.model.RebuildCachedData();
                if (!owner.model.GetSkeleton()) throw new Error("Drape skeleton is unavailable");
                for (let position = 0; position < owner.meshes.length; position++)
                {
                    const mesh = owner.meshes[position], counts = new Map();
                    for (const record of input.meshes[position].areas)
                    {
                        const ordinal = counts.get(record.batchType) || 0;
                        counts.set(record.batchType, ordinal + 1);
                        if (!record.shader) continue;
                        const effect = mesh.GetAreas(record.batchType)[ordinal].effect;
                        await wait(effect.effectResource);
                        for (const [ name, path ] of Object.entries(input.supportBindings))
                            if (effect.GetResourceByName(name)) effect.SetResourceTexture2D(name, path);
                        if (diffuse) effect.GetResourceByName("DiffuseMap").SetResource(diffuse);
                        owner.areas.push({ state: state.name, mesh: mesh.name, shader: effect.effectFilePath,
                            authoredUV: record.authoredUV, setup: record.setup });
                        for (const parameter of effect.resources)
                        {
                            const texture = CjsGraph.cast(parameter, TriTextureParameter), resource = texture?.GetResource();
                            if (resource && resource !== diffuse) await wait(resource);
                        }
                    }
                }
                if (listener) await morph(owner);
                active();
                bindDiffuse(owner);
                state.value = owner;
            });
            const operation = owner.work.catch(async error =>
            {
                try { await retire(owner); }
                catch (failure) { throw new AggregateError([ error, failure ], "Drape preparation and retirement failed"); }
                throw error;
            });
            state.loading = operation;
            operation.then(() => { if (state.loading === operation) state.loading = null; },
                () => { if (state.loading === operation) state.loading = null; });
            return operation;
        };
        const attachment = {
            states: states.map(state => state.name),
            models: () => states.flatMap(state => state.value ? [ state.value.model ] : []),
            meshes: () => states.flatMap(state => state.value ? state.value.meshes : []),
            shownMeshes: () => shown ? shown.meshes : [],
            describe: () => ({ states: states.map(state => state.name),
                areas: structuredClone(states.flatMap(state => state.value ? state.value.areas : [])),
                visible, state: states[current]?.name }),
            setModelListener: value =>
            {
                active();
                if (typeof value !== "function") throw new TypeError("Drape morph listener is required");
                listener = value;
                return Promise.all(states.filter(state => state.value).map(state =>
                {
                    const owner = state.value;
                    return morph(owner).catch(async error =>
                    {
                        try { await retire(owner); }
                        catch (failure) { throw new AggregateError([ error, failure ], "Drape morph and retirement failed"); }
                        throw error;
                    });
                }));
            },
            setDiffuse: resource =>
            {
                active();
                diffuse = resource;
                for (const state of states) if (state.value)
                    for (const effect of state.value.effects) effect.GetResourceByName("DiffuseMap").SetResource(resource);
            },
            show: (value, index = 0) =>
            {
                active();
                const state = states[index];
                if (!state) throw new RangeError("No drape tuck state " + index);
                if (!state.value && !state.loading)
                    load(state).then(() => { active(); return onReady(); }).catch(error =>
                    {
                        if (!closed && !signal.aborted) onError(error);
                    });
                const previous = current;
                if (state.value?.ready && index !== current)
                {
                    bindDiffuse(state.value);
                    current = index;
                }
                const next = value && states[current].value?.ready ? states[current].value : null;
                if (shown !== next)
                {
                    try
                    {
                        if (shown) move(shown, false);
                        if (next) move(next, true);
                        host.ResetAnimationBindings();
                    }
                    catch (error)
                    {
                        current = previous;
                        try
                        {
                            if (next) move(next, false);
                            if (shown) move(shown, true);
                            host.ResetAnimationBindings();
                        }
                        catch (failure) { throw new AggregateError([ error, failure ], "Drape switch and rollback failed"); }
                        throw error;
                    }
                    shown = next;
                }
                visible = value;
            },
            dispose: () =>
            {
                if (cleanup) return cleanup;
                closed = true;
                signal.removeEventListener("abort", aborted);
                cleanup = Promise.allSettled([ ...owners ].map(retire)).then(results =>
                {
                    const errors = results.filter(result => result.status === "rejected").map(result => result.reason);
                    if (errors.length) throw new AggregateError(errors, "Drape attachment retirement failed");
                    this._drapeAttachments.delete(attachment);
                });
                cleanup.catch(() => {});
                return cleanup;
            }
        };
        const aborted = () => { attachment.dispose().catch(() => {}); };
        this._drapeAttachments.add(attachment);
        signal.addEventListener("abort", aborted, { once: true });
        try
        {
            if (!states.length) throw new RangeError("No drape tuck state 0");
            await load(states[0]);
            active();
            return attachment;
        }
        catch (error)
        {
            try { await attachment.dispose(); }
            catch (failure) { throw new AggregateError([ error, failure ], "Drape preparation and retirement failed"); }
            throw error;
        }
    }


    /**
     * Prepares one required foundation carrier and owns its later attachment and retirement. The library
     * supplies inert facts; composed brow outputs remain borrowed. Initial bulk morph preparation may finish
     * before attach(), while a later foundation supplies its awaited model hook to that operation.
     * @adapted Application-owned foundation geometry uses native graph/resource lifetimes; Carbon has no brow application.
     * @param {object} foundation The actual resolved foundation, including its dependency closure.
     * @param {object} options Host, borrowed diffuse/material resources, build signal and material retirement fence.
     * @returns {Promise<object>} Prepared carrier with explicit morph-before-join and disposal operations.
     */
    async CreateBrowAttachment(foundation, { host, diffuse, material, signal, retireMaterials })
    {
        signal.throwIfAborted();
        if (typeof retireMaterials !== "function") throw new TypeError("Brow attachment needs a retirement fence");
        const meshes = [], effects = new Set(), areas = [];
        let input = null, model = null, closed = false, attached = false, selected = false;
        let preparation = null, morphWork = Promise.resolve(), joining = null, cleanup = null;
        const active = () => { signal.throwIfAborted(); if (closed) throw new Error("Brow attachment is disposed"); };
        const wait = async resource =>
        {
            if (!resource) throw new Error("Brow attachment resource is unavailable");
            await blue.resMan.Ready(resource);
            active();
        };
        const attachment = {
            get model() { return model; },
            meshes,
            get part() { return input.part; },
            describe: () => ({ path: input.modelPath, dependency: structuredClone(input.dependencies),
                areas: structuredClone(areas) }),
            bindMaterial: values =>
            {
                active();
                for (const effect of effects) for (const [ name, resource ] of Object.entries(values))
                    effect.GetResourceByName(name).SetResource(resource);
            },
            attach: (onModel = null) =>
            {
                active();
                if (attached) return Promise.resolve();
                if (joining) return joining;
                // Capture an already-running initial morph promise before cancellation can retire this owner.
                // Disposal waits the raw work, not the rejection handler that itself requests disposal.
                try { morphWork = Promise.resolve(onModel ? onModel(model) : null); }
                catch (error) { morphWork = Promise.reject(error); }
                joining = morphWork.then(() =>
                {
                    active();
                    model.meshes.length = 0;
                    for (const mesh of meshes) host.meshes.push(mesh);
                    host.ResetAnimationBindings();
                    attached = true;
                }).catch(async error =>
                {
                    try { await attachment.dispose(); }
                    catch (failure) { throw new AggregateError([ error, failure ], "Brow attachment and retirement failed"); }
                    throw error;
                });
                return joining;
            },
            select: (value, enabled) =>
            {
                active();
                selected = value;
                for (const mesh of meshes) mesh.display = selected && enabled;
            },
            apply: capture =>
            {
                active();
                const visible = selected && !!capture.eyebrows.option && !CjsPaperDollDefinition.occludes(capture.occluded, input.part);
                for (const mesh of meshes) mesh.display = visible;
            },
            dispose: () =>
            {
                if (cleanup) return cleanup;
                closed = true;
                signal.removeEventListener("abort", aborted);
                cleanup = (async () =>
                {
                    await Promise.allSettled([ preparation, morphWork ]);
                    const errors = [];
                    let changed = false;
                    for (const mesh of meshes)
                    {
                        mesh.display = false;
                        const index = host.meshes.indexOf(mesh);
                        if (index !== -1)
                            try { host.meshes.splice(index, 1); changed = true; }
                            catch (error) { errors.push(error); }
                    }
                    if (changed)
                        try { host.ResetAnimationBindings(); }
                        catch (error) { errors.push(error); }
                    if (model) this.RemoveMorphEntries(model);
                    let retired = false;
                    try { await retireMaterials([ ...effects ]); retired = true; }
                    catch (error) { errors.push(error); }
                    if (meshes.some(mesh => host.meshes.includes(mesh)))
                        errors.push(new Error("Brow carrier remains attached to the host"));
                    else if (retired)
                    {
                        try
                        {
                            for (const effect of effects) CjsGraph.finalDelete(effect);
                            for (const mesh of meshes) CjsGraph.finalDelete(mesh);
                            if (model) CjsGraph.finalDelete(model);
                            this._browAttachments.delete(attachment);
                        }
                        catch (error) { errors.push(error); }
                    }
                    attached = false;
                    if (errors.length) throw new AggregateError(errors, "Brow attachment retirement failed");
                })();
                cleanup.catch(() => {});
                return cleanup;
            }
        };
        const aborted = () => { attachment.dispose().catch(() => {}); };
        this._browAttachments.add(attachment);
        signal.addEventListener("abort", aborted, { once: true });
        preparation = Promise.resolve().then(async () =>
        {
            active();
            input = await blue.characterLibrary.FetchBrowCarrierInput(foundation);
            active();
            const part = CjsCharacterPartBuilder.Build(input);
            if (!part.model) throw new Error("Required brow carrier model is unavailable");
            model = new Tr2SkinnedModel();
            try { CjsGraph.copy(part.model, model); }
            finally
            {
                meshes.push(...model.meshes);
                for (const mesh of meshes) for (const area of CjsPaperDollInstance.garmentAreas(mesh))
                    if (area.effect) effects.add(area.effect);
            }
            active();
            await wait(model.geometryRes);
            for (const mesh of meshes)
            {
                mesh.InitializeGeometryResource();
                await wait(mesh.GetGeometryResource());
                mesh.display = false;
            }
            model.RebuildCachedData();
            if (!model.GetSkeleton()) throw new Error("Brow carrier skeleton is unavailable");
            for (let position = 0; position < meshes.length; position++)
            {
                const mesh = meshes[position], counts = new Map();
                for (const record of input.meshes[position].areas)
                {
                    const ordinal = counts.get(record.batchType) || 0;
                    counts.set(record.batchType, ordinal + 1);
                    if (!record.shader) continue;
                    const effect = mesh.GetAreas(record.batchType)[ordinal].effect;
                    await wait(effect.effectResource);
                    for (const [ name, path ] of Object.entries(input.supportBindings)) effect.SetResourceTexture2D(name, path);
                    for (const [ name, resource ] of Object.entries(material)) effect.GetResourceByName(name).SetResource(resource);
                    effect.GetResourceByName("DiffuseMap").SetResource(diffuse);
                    areas.push({ name: mesh.name, meshIndex: mesh.meshIndex, shader: effect.effectFilePath, authoredUV: record.authoredUV });
                    const borrowed = new Set([ diffuse, ...Object.values(material) ]);
                    for (const parameter of effect.resources)
                    {
                        const texture = CjsGraph.cast(parameter, TriTextureParameter), resource = texture?.GetResource();
                        if (resource && !borrowed.has(resource)) await wait(resource);
                    }
                }
            }
            active();
        });
        try { await preparation; return attachment; }
        catch (error)
        {
            try { await attachment.dispose(); }
            catch (failure) { throw new AggregateError([ error, failure ], "Brow preparation and retirement failed"); }
            throw error;
        }
    }


    /**
     * Owns one garment's preparation and mesh attachment. The source resolves library facts; the builder
     * constructs the inert part, normal graph copy initializes it, and resMan owns every resource request/wait.
     * @adapted Optional private region targets use the existing compositor; Carbon has no wardrobe application.
     * @param {string} name The definition member.
     * @param {?object} source Its material source; null when privateTextures selects the instance-owned source.
     * @param {object} component The requested definition component; selection is never changed here.
     * @param {object} options Host model, skeleton/support paths, composed consumers, signal and report callbacks.
     * @param {?{context: object, sex: string, compositors: object[]}} [options.privateTextures=null] Private region
     *   outputs registered with the doll's live compositor array. The caller serializes Update/show with publication.
     * @param {Function} options.onShown Called after attachment changes. Ordinary slots pass no arguments; private
     *   slots pass an independent effective fitting record (owner, destination category, path, occludes, requests and
     *   occlusions), or null on removal. Preparation, failed draws and cancelled work publish no fitting record.
     * @returns {object} The application-owned slot, including explicit pending/ready/failed state and retry.
     */
    CreateGarment(name, source, component, options)
    {
        options.signal.throwIfAborted();
        if (this._garments.has(name)) throw new Error("Garment slot already exists: " + name);
        if (options.privateTextures != null && source !== null) throw new TypeError("Private texture slots own their source");
        const provider = source === null ? null : {
            rules: source.GetGarmentRules({ failure: options.failure }),
            key: id => JSON.stringify([ id, ...source.GetSelectionKey(id) ]),
            input: (id, provided) => source.FetchPartBuildInput(id, provided),
            material: (id, retry) => source.PrepareMaps(id, retry),
            waiting: id => source.MapsWaiting(id, true)
        };
        return this._CreatePart(name, provider, component, options).slot;
    }

    /**
     * Owns a hair selection's optional geometry and borrowed composed outputs on the shared part lifetime.
     * The source resolves catalogue and material prerequisites; this owner commits native consumers only after
     * preparation and morph setup succeed. A failed skipped selection contributes no layers or fitting facts.
     * @adapted Application hair attachment reuses native part ownership; Carbon has no paper-doll application.
     * @param {object} source The configured hair selection/material source.
     * @param {object} component The hair component, whose requested selection is retained on failure.
     * @param {object} options Native host, skeleton/support bindings, head consumers, signal and lifetime callbacks.
     * @param {string} options.failure The caller's failed selection outcome, skip or error.
     * @returns {object} The shared mesh slot plus hair composition and fitting operations.
     */
    CreateHair(source, component, options)
    {
        options.signal.throwIfAborted();
        if (this._garments.has("hair")) throw new Error("Garment slot already exists: hair");
        const rules = blue.characterLibrary.GetGarmentRules(CjsCharacterLibraryManager.partCategory("hair"), { failure: options.failure });
        const { slot, current } = this._CreatePart("hair", {
            rules, key: id => id,
            input: (id, provided, retry) => source.FetchPartBuildInput(id, provided, retry),
            material: (id, retry) => source.PrepareSelection(id, retry),
            waiting: id => source.SelectionWaiting(id)
        }, component, {
            ...options, modelRequired: false,
            bindArea: (effect, names, region, opaque) => source.GetAreaBindings(effect, names, region, opaque, options),
            beforeShow: (entry, capture) => source.DrawMaps(source.GetSelection(entry.id).maps.value, capture.colors)
        });
        const prepared = value =>
        {
            if (!value.option || !slot.ready(value.option)) return null;
            const entry = current(value.option);
            entry.material = source.GetSelection(value.option).maps.value;
            return entry;
        };
        return Object.assign(slot, {
            apply(value, suppressed = false)
            {
                slot.show(suppressed ? null : value.option || null, value);
            },
            diffuse(value)
            {
                const entry = prepared(value);
                return entry ? source.GetHeadDiffuse(entry.material, value.colors) : null;
            },
            surface(value, region, channel)
            {
                if (region !== "head") return [];
                const entry = prepared(value);
                return entry ? source.GetHeadSurface(entry.material, channel) : [];
            },
            wornItems(value)
            {
                const entry = prepared(value);
                if (!entry) return [];
                const input = entry.input;
                return [{ owner: "hair", category: input.category, path: input.path, occludes: input.occludes.slice(),
                    requests: input.shapes.requests.map(request => ({ ...request, owner: "hair" })),
                    occlusions: input.shapes.occlusions.map(occlusion => ({ ...occlusion, owner: "hair", protectedOwner: null })) }];
            }
        });
    }

    /**
     * Shared internal preparation, attachment and retirement for garment and hair entries. Providers adapt
     * genuine source operations; geometry requirements and borrowed bindings come from their application owner.
     * @adapted Keeps a single asynchronous native-part lifetime for the application's material owners.
     * @param {string} name The definition member.
     * @param {?object} source Internal callbacks for rules, identity, construction input and material readiness.
     * @param {object} component The definition component.
     * @param {object} options Native host, material ownership and notification inputs.
     * @returns {{slot: object, current: Function}} Public slot and internal prepared-entry lookup.
     */
    _CreatePart(name, source, component, { host, skeleton, supportBindings, surface, diffuse, signal, onReady, onError, onShown, retireMaterials,
        privateTextures = null, failure, modelRequired = true, bindArea = null, beforeShow = null })
    {
        signal.throwIfAborted();
        if (this._garments.has(name)) throw new Error("Garment slot already exists: " + name);
        if (failure !== undefined && ![ "skip", "error" ].includes(failure)) throw new TypeError("Invalid part failure outcome");
        if (privateTextures !== null && bindArea !== null) throw new TypeError("Private targets cannot borrow area bindings");
        const entries = new Map(), work = new Set(), cleanupErrors = [];
        let shown = null, onModel = null, disposed = false, cleanup = null, regional = null;
        const assertOpen = () => { signal.throwIfAborted(); if (disposed) throw new Error("Garment slot is disposed"); };
        const track = (promise, retirement = false) =>
        {
            work.add(promise);
            promise.then(() => work.delete(promise), error =>
            {
                work.delete(promise);
                if (retirement) cleanupErrors.push(error);
            });
            return promise;
        };
        const emit = () =>
        {
            if (regional) this.RebuildTargets(component.constructor.targets);
            component.Rebuild();
            onReady();
        };
        if (privateTextures !== null)
        {
            if (source !== null) throw new TypeError("Private texture slots own their source");
            const library = blue.characterLibrary, category = CjsCharacterLibraryManager.partCategory(name);
            const settings = library.GetGarmentRules(category, { failure }), roles = library.GetTextureRoles();
            // These are the existing material-layer/publication channels, not category-specific binding policy.
            if (roles.table.d.property !== "DiffuseMap" || roles.table.l.property !== "DiffuseMap"
                || roles.table.n.property !== "NormalMap" || roles.table.s.property !== "SpecularMap")
                throw new Error("Private material publication requires canonical texture properties");
            const controller = new AbortController(), compositor = new CjsPaperDollCompositor(privateTextures.context, controller.signal);
            regional = { controller, compositor, roles, options: new Map(), targets: new Map(), configuration: null, preparation: Promise.resolve() };
            privateTextures.compositors.push(compositor);
            const optionOf = id =>
            {
                const option = regional.options.get(id);
                if (!option) throw new Error("No private garment option " + id);
                return option;
            };
            const resolve = async id =>
            {
                const option = optionOf(id);
                const [ part, palettes, areas, colors ] = await Promise.all([
                    library.FetchOptionPart(option.value), library.FetchPalettes(option.value),
                    library.FetchColorAreas(option.value), library.ResolveColors(option.value)
                ]);
                assertOpen();
                const policy = library.GetCategoryRules().get(category);
                const base = policy.occlusionSource === "base" ? await library.FetchPartMetadata([ part.folders.at(-1) ]) : null;
                assertOpen();
                return { path: part.part, occludes: policy.occlusionSource === "base" ? base?.occludes ?? [] : part.occludes,
                    colorAreas: palettes.length ? areas : [], defaultPalette: palettes.length && areas.length ? colors.palette : null,
                    palettes: palettes.length && areas.length ? palettes.map(value => ({ path: value.path,
                        label: value.path.slice((library.GetSexFacts(privateTextures.sex).root + policy.selectionRoot).length, -".color".length) })) : [] };
            };
            regional.configuration = track((async () =>
            {
                const values = await library.FetchOptions(privateTextures.sex, category, { resolveLocation: true });
                assertOpen();
                for (const value of values) regional.options.set(value.selectionId, { value, maps: null });
                component.Configure(values.map(value => ({ id: value.selectionId, path: value.path, palettes: [] })),
                    { option: "", resolve: id => track(resolve(id)) });
                component.enabled = false;
            })());
            // Observe configuration immediately; prepare(null) still receives its original rejection.
            regional.configuration.catch(error => { if (!disposed && !signal.aborted) onError(error); }).catch(() => {});
            const retireEffects = effects =>
            {
                for (const effect of effects)
                {
                    const index = compositor.effects.indexOf(effect);
                    if (index !== -1) compositor.effects.splice(index, 1);
                    effect.Destruct();
                }
            };
            const failMaps = (maps, error, effects = maps.effects) =>
            {
                maps.state = "failed";
                maps.error = error;
                if (error.resource) maps.resources.add(error.resource);
                retireEffects(effects);
                maps.effects.clear();
            };
            const loadMaps = option =>
            {
                const maps = { state: "pending", value: null, error: null, resources: new Set(), effects: new Set(), promise: null };
                option.maps = maps;
                // Only this queue creates effects here; a snapshot also tolerates obsolete sets retiring mid-wait.
                maps.promise = track(regional.preparation.then(async () =>
                {
                    const existingEffects = new Set(compositor.effects);
                    const retain = layers =>
                    {
                        for (const channel of [ "DiffuseMap", "NormalMap", "SpecularMap" ])
                        {
                            const effect = layers?.[channel]?.effect;
                            if (!effect) continue;
                            maps.effects.add(effect);
                            if (effect.effectResource) maps.resources.add(effect.effectResource);
                            for (const value of effect.resources)
                            {
                                const parameter = CjsGraph.cast(value, TriTextureParameter);
                                const resource = parameter?.GetResource();
                                if (resource) maps.resources.add(resource);
                            }
                        }
                        return layers;
                    };
                    const texture = async path =>
                    {
                        if (!path) return null;
                        try
                        {
                            const resource = await compositor.Texture(path);
                            maps.resources.add(resource);
                            assertOpen();
                            return resource;
                        }
                        catch (error)
                        {
                            if (error.resource) maps.resources.add(error.resource);
                            throw error;
                        }
                    };
                    try
                    {
                        assertOpen();
                        const [ selected, colors, areas ] = await Promise.all([
                            library.FetchOptionMaps(option.value), library.ResolveColors(option.value), library.FetchColorAreas(option.value)
                        ]);
                        assertOpen();
                        const regions = {};
                        for (const region of Object.keys(roles.accessorySizes))
                        {
                            const values = selected.regions[region];
                            const [ detail, zones, baked, normal, specular ] = await Promise.all([
                                values.l, values.z, values.d, values.n, values.s
                            ].map(value => track(texture(value ? value.path : null))));
                            assertOpen();
                            regions[region] = detail || baked ? retain(await compositor.CreateMaterialLayer(
                                { detail: detail || baked, zones: detail ? zones : null, normal, specular },
                                colors.palette && areas.length ? colors.colors : null)) : null;
                            assertOpen();
                        }
                        const neutral = retain(await compositor.NeutralLayers());
                        assertOpen();
                        if (option.maps !== maps) throw new Error("Private garment maps were superseded");
                        maps.value = { regions, neutral };
                        maps.state = "ready";
                        emit();
                    }
                    catch (error)
                    {
                        failMaps(maps, error, compositor.effects.filter(effect => !existingEffects.has(effect)));
                        throw error;
                    }
                }));
                regional.preparation = maps.promise.catch(() => {});
                return maps;
            };
            const currentMaps = option =>
            {
                if (option.maps?.state === "ready")
                    for (const resource of option.maps.resources)
                        if (!resource.IsGood() && blue.resMan.GetResourceStatus(resource).phase === "purged")
                        {
                            // Displayed native areas sample the composed targets, not these replaced blit effects.
                            retireEffects(option.maps.effects);
                            option.maps = null;
                            break;
                        }
                return option.maps || loadMaps(option);
            };
            source = {
                /** Existing library-owned failure/support settings; private placement uses area records. */
                rules: settings,
                /** Routed catalogue identity already includes its source. */
                key: id => id,
                /** Resolves controls before requesting the library's final inert construction facts. */
                async input(id, provided)
                {
                    await regional.configuration;
                    assertOpen();
                    await component.ResolveOption(id);
                    assertOpen();
                    return library.FetchPartBuildInput(optionOf(id).value, provided);
                },
                /** Prepares one selection through the compositor/resMan and returns its private regional layers. */
                async material(id, retry = false)
                {
                    await regional.configuration;
                    assertOpen();
                    await component.ResolveOption(id);
                    assertOpen();
                    const option = optionOf(id);
                    if (retry && option.maps)
                    {
                        for (const resource of option.maps.resources)
                            if (blue.resMan.GetResourceStatus(resource).phase === "failed") resource.Reload();
                        if (option.maps.state === "failed") option.maps = null;
                    }
                    const maps = currentMaps(option);
                    await maps.promise;
                    try
                    {
                        for (const resource of maps.resources) { await blue.resMan.Ready(resource); assertOpen(); }
                    }
                    catch (error) { failMaps(maps, error); throw error; }
                    return maps.value;
                },
                /** Required readiness propagates terminal failures and renews the current resource handles. */
                waiting(id)
                {
                    const maps = currentMaps(optionOf(id));
                    if (maps.state === "failed") throw maps.error;
                    if (maps.state !== "ready") return true;
                    let waiting = false;
                    for (const resource of maps.resources)
                    {
                        const status = blue.resMan.GetResourceStatus(resource);
                        if (status.phase === "failed")
                        {
                            const error = status.error || new Error("Private garment resource failed");
                            failMaps(maps, error);
                            throw error;
                        }
                        if (!resource.IsGood()) waiting = true;
                    }
                    return waiting;
                }
            };
        }
        const rules = { ...source.rules, failure: failure === undefined ? source.rules.failure : failure };
        const keyOf = id => source.key(id);
        const current = id => entries.get(keyOf(id));
        const active = entry =>
        {
            if (entry.key !== keyOf(entry.id)) entry.controller.abort();
            assertOpen();
            entry.controller.signal.throwIfAborted();
        };
        // Fresh targets already have a surface before their first device bookkeeping tick.
        const targetReady = target =>
        {
            const prepared = target.IsGood(), surface = target.GetRenderTarget();
            if (surface && surface.IsValid()) return true;
            if (prepared) throw new Error("Private garment target recreation failed");
            return false;
        };
        const waitTarget = (entry, target) => new Promise((resolve, reject) =>
        {
            const event = target.OnTextureChange();
            let settled = false, waited = false;
            const finish = error =>
            {
                if (settled) return;
                settled = true;
                event.UnregisterListener(listener, listener.Changed);
                entry.controller.signal.removeEventListener("abort", changed);
                if (error) reject(error); else resolve();
            };
            const check = () =>
            {
                if (settled) return;
                try
                {
                    active(entry);
                    if (targetReady(target))
                    {
                        if (waited) this.RebuildTargets(component.constructor.targets);
                        finish(null);
                    }
                    else waited = true;
                }
                catch (error) { finish(error); }
            };
            const changed = () => queueMicrotask(check);
            const listener = { Changed: changed };
            event.RegisterListener(listener, listener.Changed);
            entry.controller.signal.addEventListener("abort", changed, { once: true });
            // Deferral keeps unregistration outside native event broadcast and device state changes.
            changed();
        });

        // Native models have no mesh-list notification; a swap explicitly resets the host's animation bindings.
        const move = (entry, join) =>
        {
            if (!entry.model) return;
            if (join)
            {
                entry.model.meshes.length = 0;
                for (const mesh of entry.meshes) host.meshes.push(mesh);
            }
            else
            {
                for (const mesh of entry.meshes)
                {
                    const index = host.meshes.indexOf(mesh);
                    if (index !== -1) host.meshes.splice(index, 1);
                    entry.model.meshes.push(mesh);
                }
            }
            for (const mesh of entry.meshes) mesh.display = join;
            host.ResetAnimationBindings();
        };
        const discard = entry =>
        {
            if (shown === entry) { move(entry, false); shown = null; }
            for (const [ list, value ] of entry.consumers)
            {
                const index = list.indexOf(value);
                if (index !== -1) list.splice(index, 1);
            }
            entry.consumers.length = 0;
            entry.privateConsumers.length = 0;
            if (!entry.model) return entry.retirement;
            const model = entry.model, meshes = entry.meshes;
            this.RemoveMorphEntries(model);
            // Release only this part's native owners, never the shared resources they refer to.
            const effects = new Set(meshes.flatMap(mesh => CjsPaperDollInstance.garmentAreas(mesh).map(area => area.effect).filter(Boolean)));
            entry.model = null;
            entry.meshes = [];
            entry.retirement = track(Promise.resolve().then(() => retireMaterials([ ...effects ])).then(() =>
            {
                for (const effect of effects) CjsGraph.finalDelete(effect);
                for (const mesh of meshes) CjsGraph.finalDelete(mesh);
                CjsGraph.finalDelete(model);
            }), true);
            return entry.retirement;
        };
        const fail = async (entry, error) =>
        {
            if (entry.key !== keyOf(entry.id)) entry.controller.abort();
            entry.obsolete = true;
            const retirement = entry === shown && !disposed ? null : discard(entry);
            entry.error = error;
            entry.status = disposed || signal.aborted || entry.controller.signal.aborted ? "cancelled" : "failed";
            if (entry.status === "failed")
            {
                component.Rebuild();
                try { onError(error); }
                catch (reportError) { entry.error = new AggregateError([ error, reportError ], "Garment preparation and reporting failed"); }
            }
            await retirement;
        };
        const waitResource = async (entry, resource, path) =>
        {
            if (!resource) throw new Error("Garment resource is unavailable: " + path);
            entry.resources.add(resource);
            await blue.resMan.Ready(resource);
            active(entry);
        };
        const prepare = async entry =>
        {
            active(entry);
            const input = await source.input(entry.id, { skeleton }, entry.retry);
            active(entry);
            entry.input = input;
            entry.material = await source.material(entry.id, entry.retry);
            active(entry);
            const part = CjsCharacterPartBuilder.Build(input);
            if (part.model === null)
            {
                if (modelRequired || input.modelPath !== null) throw new Error("Garment model is unavailable: " + entry.id);
                return;
            }
            // Keep the target reachable if normal initialization throws, so its owners can be released.
            entry.model = new Tr2SkinnedModel();
            try { CjsGraph.copy(part.model, entry.model); }
            finally { entry.meshes = Array.from(entry.model.meshes); }
            active(entry);
            await waitResource(entry, entry.model.geometryRes, input.skeleton);
            for (const mesh of entry.meshes)
            {
                // Authored deferred geometry still becomes a displayed prerequisite for this application step.
                mesh.InitializeGeometryResource();
                await waitResource(entry, mesh.GetGeometryResource(), mesh.geometryResPath);
            }
            entry.model.RebuildCachedData();
            if (!entry.model.GetSkeleton()) throw new Error("Garment skeleton is unavailable: " + input.skeleton);
            const bind = [];
            const placements = new Map();
            if (regional || bindArea)
                for (let i = 0; i < input.meshes.length; i++)
                {
                    const counts = new Map();
                    for (const record of input.meshes[i].areas)
                    {
                        const ordinal = counts.get(record.batchType) || 0;
                        counts.set(record.batchType, ordinal + 1);
                        placements.set(entry.meshes[i].GetAreas(record.batchType)[ordinal], record.region);
                    }
                }
            for (const mesh of entry.meshes) for (const area of CjsPaperDollInstance.garmentAreas(mesh))
            {
                const effect = area.effect;
                if (!effect) continue;
                await waitResource(entry, effect.effectResource, effect.effectFilePath);
                const shader = effect.effectResource.GetShader(effect.options);
                if (!shader) throw new Error("No shader for " + effect.effectFilePath);
                const names = new Set(Tr2Effect.iterateShaderStages(shader).filter(stage => stage.exists)
                    .flatMap(stage => Tr2Effect.iterateResources(stage.resources).map(resource => resource.name)));
                const channels = regional ? Object.keys(entry.material.neutral) : [ rules.diffuse, ...rules.surface ];
                for (const key of channels)
                    if (names.has(key) && !effect.GetResourceByName(key)) effect.SetResourceTexture2D(key);
                for (const key of rules.support)
                    if (names.has(key) && supportBindings[key]) effect.SetResourceTexture2D(key, supportBindings[key]);
                for (const parameter of effect.resources)
                {
                    const texture = CjsGraph.cast(parameter, TriTextureParameter);
                    if (texture && texture.resourcePath) await waitResource(entry, texture.GetResource(), texture.resourcePath);
                }
                let bound = rules.region;
                if (regional)
                {
                    const region = placements.get(area);
                    bound = Object.hasOwn(regional.roles.accessorySizes, region) ? region : null;
                    if (bound === null) area.display = false;
                    else
                    {
                        if (!regional.targets.has(region)) regional.targets.set(region, new Map());
                        const targets = regional.targets.get(region), [ width, height ] = regional.roles.accessorySizes[region];
                        // Retain partial allocation on failure; an explicit retry fills only missing channels.
                        for (const channel of channels)
                            if (!targets.has(channel)) targets.set(channel, regional.compositor.TargetTexture(width, height, true, component.constructor.targets));
                        for (const channel of channels)
                            if (names.has(channel)) entry.privateConsumers.push({ area, region, channel, parameter: effect.GetResourceByName(channel) });
                    }
                }
                else if (bindArea)
                {
                    const plan = bindArea(effect, names, placements.get(area), mesh.opaqueAreas.includes(area));
                    bound = plan ? plan.region : null;
                    if (!plan) area.display = false;
                    else
                    {
                        for (const [ parameter, resource ] of plan.resources) parameter.SetResource(resource);
                        bind.push(...plan.consumers);
                    }
                }
                else
                {
                    if (names.has(rules.diffuse)) bind.push([ diffuse, effect.GetResourceByName(rules.diffuse) ]);
                    if (rules.surface.every(key => names.has(key))) bind.push([ surface, effect ]);
                }
                entry.areas.push({ mesh: mesh.name, shader: effect.effectFilePath, bound });
            }
            if (regional)
                for (const region of new Set(entry.areas.map(area => area.bound).filter(Boolean)))
                    for (const output of regional.targets.get(region).values()) await waitTarget(entry, output.target);
            for (const mesh of entry.meshes) mesh.display = false;
            active(entry);
            if (onModel) await onModel(entry.model);
            active(entry);
            for (const [ list, value ] of bind) { list.push(value); entry.consumers.push([ list, value ]); }
        };
        const start = (id, retirement = null, retry = false) =>
        {
            assertOpen();
            const key = keyOf(id);
            for (const [ previousKey, entry ] of entries)
            {
                if (entry.id !== id || previousKey === key) continue;
                entry.controller.abort();
                entry.obsolete = true;
                if (entry.status !== "pending" && entry !== shown) discard(entry);
                entries.delete(previousKey);
            }
            if (entries.get(key)?.status === "cancelled") entries.delete(key);
            if (!entries.has(key))
            {
                const entry = { id, key, status: "pending", error: null, input: null, model: null, meshes: [], areas: [],
                    consumers: [], privateConsumers: [], material: null, resources: new Set(), controller: new AbortController(), promise: null, retirement: null, retry, obsolete: false };
                entries.set(key, entry);
                entry.promise = track(Promise.resolve(retirement).then(() => prepare(entry)).then(() =>
                {
                    active(entry);
                    entry.status = "ready";
                    emit();
                }).catch(error => fail(entry, error)));
            }
            return entries.get(key);
        };
        const ready = id =>
        {
            const entry = start(id);
            if (entry.status !== "ready") return false;
            try { if (source.waiting(id)) return false; }
            catch (error) { track(fail(entry, error)); return false; }
            if (!entry.model) return !modelRequired && entry.input.modelPath === null;
            if (regional)
            {
                entry.material = regional.options.get(id).maps.value;
                try
                {
                    for (const region of new Set(entry.areas.map(area => area.bound).filter(Boolean)))
                        for (const output of regional.targets.get(region).values()) if (!targetReady(output.target)) return false;
                }
                catch (error) { track(fail(entry, error)); return false; }
            }
            let good = !!entry.model.GetSkeleton();
            const resources = new Set([ entry.model.geometryRes ]);
            if (!good && entry.model.geometryRes && blue.resMan.GetResourceStatus(entry.model.geometryRes).phase === "prepared")
            {
                track(fail(entry, new Error("Garment skeleton is unavailable: " + entry.input.skeleton)));
                return false;
            }
            for (const mesh of entry.meshes)
            {
                const geometry = mesh.GetGeometryResource();
                resources.add(geometry);
                if (!geometry || !geometry.IsGood()) good = false;
                for (const area of CjsPaperDollInstance.garmentAreas(mesh))
                {
                    const effect = area.effect;
                    if (!effect) continue;
                    if (!effect.IsGood()) good = false;
                    resources.add(effect.effectResource);
                    for (const parameter of effect.resources)
                    {
                        const texture = CjsGraph.cast(parameter, TriTextureParameter);
                        if (texture && texture.resourcePath) resources.add(texture.GetResource());
                    }
                }
            }
            entry.resources = resources;
            for (const resource of entry.resources)
            {
                if (!resource) { good = false; continue; }
                const status = blue.resMan.GetResourceStatus(resource);
                if (status.phase === "failed") { track(fail(entry, status.error || new Error("Garment resource failed"))); return false; }
                if (!resource.IsGood()) good = false;
            }
            return good;
        };
        const slot = {
            privateTarget: regional ? component.constructor.targets : 0,
            models: () => [ ...entries.values() ].filter(entry => entry.status === "ready" && entry.model).map(entry => entry.model),
            meshes: () => [ ...entries.values() ].filter(entry => entry.status === "ready").flatMap(entry => entry.meshes),
            shownMeshes: () => shown ? shown.meshes : [],
            boundOf: id => new Set((current(id)?.areas.map(area => area.bound) ?? []).filter(value => !regional || value !== null)),
            setModelListener: listener => { onModel = listener; },
            /** Waits for this one requested garment's preparation outcome. */
            prepare(id)
            {
                return track((async () =>
                {
                    if (regional)
                    {
                        await regional.configuration;
                        assertOpen();
                        if (id === null) return;
                    }
                    const entry = start(id);
                    await entry.promise;
                    if (entry.status !== "ready") return;
                    try
                    {
                        entry.material = await source.material(id);
                        active(entry);
                        if (regional)
                            for (const region of new Set(entry.areas.map(area => area.bound).filter(Boolean)))
                                for (const output of regional.targets.get(region).values()) await waitTarget(entry, output.target);
                        ready(id);
                        if (entry.status !== "ready") return;
                        for (const resource of entry.resources) await waitResource(entry, resource, resource.path || entry.id);
                        active(entry);
                    }
                    catch (error) { await fail(entry, error); }
                })());
            },
            ready,
            failed: id => current(id)?.status === "failed",
            skipped: id => rules.failure === "skip" && current(id)?.status === "failed",
            status: id => disposed ? "disposed" : current(id)?.status ?? "idle",
            /** Whether the selected operation or renewed dependencies still owe completion. */
            pending(id)
            {
                if (ready(id)) return false;
                const entry = current(id);
                if (entry.status === "failed")
                {
                    if (rules.failure === "skip") return false;
                    throw entry.error;
                }
                return true;
            },
            /** Draws private outputs from the target capture, then moves a prepared selection; null removes it. */
            show(id, capture = null)
            {
                assertOpen();
                const entry = id ? current(id) : null;
                const next = entry?.status === "ready" ? entry : null;
                if (beforeShow && next)
                {
                    if (!capture) throw new TypeError("Part material draw requires its captured values");
                    if (!ready(id)) throw new Error("Part is not ready: " + id);
                    beforeShow(next, capture);
                }
                if (regional && next)
                {
                    if (!capture) throw new TypeError("Private garment show requires its captured values");
                    if (!ready(id)) throw new Error("Private garment is not ready: " + id);
                    for (const region of new Set(next.areas.map(area => area.bound).filter(Boolean)))
                    {
                        const layer = next.material.regions[region];
                        if (layer) layer.SetColors(capture.colors);
                        for (const [ channel, output ] of regional.targets.get(region))
                        {
                            if (!targetReady(output.target)) throw new Error("Private garment target is not ready");
                            const draw = layer?.[channel] || next.material.neutral[channel];
                            output.Draw(draw.effect, draw.region, true, true);
                            output.Finish();
                        }
                    }
                    for (const consumer of next.privateConsumers)
                        consumer.parameter.SetResource(regional.targets.get(consumer.region).get(consumer.channel).resource);
                }
                if (next !== shown)
                {
                    const previous = shown;
                    if (previous) move(previous, false);
                    if (next) move(next, true);
                    shown = next;
                    if (previous?.obsolete) discard(previous);
                    if (regional)
                    {
                        const input = next?.input;
                        // Final library facts follow the displayed transition, not the requested or pending choice.
                        onShown(input ? {
                            owner: name, category: input.destinationCategory ?? input.category, path: input.path,
                            occludes: input.occludes.slice(),
                            requests: input.shapes.requests.map(request => ({ ...request, owner: name })),
                            occlusions: input.shapes.occlusions.map(occlusion => ({ ...occlusion, owner: name, protectedOwner: null }))
                        } : null);
                    }
                    else onShown();
                }
            },
            /** Explicitly retries one selection through its existing resource owners. */
            retry(id)
            {
                assertOpen();
                const key = keyOf(id), entry = entries.get(key);
                if (entry?.status === "pending" && entry.retry) return entry.promise;
                let retirement = null;
                if (entry)
                {
                    entry.controller.abort();
                    // An explicit retry renews failed handles through resMan, never by decoding or replacing them here.
                    for (const resource of entry.resources)
                        if (resource && blue.resMan.GetResourceStatus(resource).phase === "failed") resource.Reload();
                    entry.obsolete = true;
                    retirement = entry.status === "pending" ? entry.promise : entry === shown ? null : discard(entry);
                    entries.delete(key);
                }
                component.Rebuild();
                return start(id, retirement, true).promise;
            },
            describe: () => ({ shown: shown?.id ?? null, models: [ ...entries.values() ].map(entry =>
                ({ option: entry.id, path: entry.input?.modelPath ?? null, status: entry.status, error: entry.error?.message ?? null, areas: entry.areas })) }),
            /** Invalidates immediately; its idempotent promise fences every retirement before private target teardown. */
            dispose()
            {
                if (disposed) return cleanup;
                disposed = true;
                signal.removeEventListener("abort", slot.dispose);
                if (regional) regional.controller.abort();
                for (const entry of new Set([ ...entries.values(), ...(shown ? [ shown ] : []) ]))
                {
                    entry.controller.abort();
                    if (entry.status !== "pending") discard(entry);
                }
                cleanup = (async () =>
                {
                    while (work.size) await Promise.allSettled(Array.from(work));
                    if (cleanupErrors.length) throw new AggregateError(cleanupErrors, "Garment retirement failed");
                    if (regional)
                    {
                        const index = privateTextures.compositors.indexOf(regional.compositor);
                        if (index !== -1) privateTextures.compositors.splice(index, 1);
                        regional.compositor.Destruct();
                    }
                })();
                cleanup.catch(error => { try { onError(error); } catch { /* The returned cleanup still carries failure. */ } });
                return cleanup;
            }
        };
        signal.addEventListener("abort", slot.dispose, { once: true });
        this._garments.set(name, slot);
        return { slot, current };
    }

    /**
     * The existing native area lists of one garment, in batch order.
     *
     * Iterates the native batch enum rather than adding an application-owned area table.
     *
     * @param {object} mesh The skinned mesh.
     * @returns {object[]} Its authored areas.
     */
    static garmentAreas(mesh)
    {
        const areas = [];
        for (let batch = 0; batch < TriBatchType.TRIBATCHTYPE_COUNT_OF_BATCH_TYPES; batch++) areas.push(...mesh.GetAreas(batch));
        return areas;
    }

    /**
     * Checks required garment steps until failures reveal no newly held protected part.
     *
     * A bounded walk over registered slots closes the existing hold rule before any target capture.
     *
     * @param {CjsPaperDollDefinition} definition The requested outfit.
     * @returns {boolean} Whether any required step is still preparing.
     */
    _GarmentsPending(definition)
    {
        const checked = new Set();
        let waiting = false;
        for (;;)
        {
            const next = this._RequestedGarments(definition).filter(([ name ]) => !checked.has(name));
            if (!next.length) return waiting;
            for (const [ name, slot ] of next)
            {
                checked.add(name);
                if (slot.pending(definition[name].option)) waiting = true;
            }
        }
    }

    /**
     * Registered garment steps that are selected or will be enabled by the current hold rule.
     *
     * Shares the paper doll's existing hold decision without changing selection during preparation.
     *
     * @param {CjsPaperDollDefinition} definition The requested outfit.
     * @returns {Array<[string, object]>} The required application steps.
     */
    _RequestedGarments(definition)
    {
        const excluded = [ ...this._garments ].filter(([ name, slot ]) => slot.skipped(definition[name].option)).map(([ name ]) => name);
        const held = CjsPaperDollInstance.heldParts(definition, excluded);
        return [ ...this._garments ].filter(([ name ]) => definition[name].option && (definition[name].enabled || held.includes(name)));
    }

    /**
     * Waits for the currently requested ordinary garments before a direct update/publication.
     *
     * Uses only registered application steps; resource waits remain with resMan.
     *
     * @param {CjsPaperDollDefinition} definition The current requested selections.
     * @param {string[][]} exclusiveGroups The caller's current library groups, also used by Update.
     * @returns {Promise<void>} Completion, including configured optional-part skips.
     */
    async PrepareGarments(definition, exclusiveGroups)
    {
        const prepared = new Set();
        let selected = false;
        for (;;)
        {
            const requested = this._RequestedGarments(definition).filter(([ name ]) => !prepared.has(name));
            if (!requested.length)
            {
                if (selected) return;
                const excluded = [ ...this._garments ].filter(([ name, slot ]) => slot.skipped(definition[name].option)).map(([ name ]) => name);
                CjsPaperDollInstance.exclusiveParts(definition, this._exclusiveWorn, exclusiveGroups, excluded);
                selected = true;
                continue;
            }
            await Promise.all(requested.map(async ([ name, slot ]) =>
            {
                await slot.prepare(definition[name].option);
                if (slot.pending(definition[name].option)) throw new Error("Garment is not ready: " + name);
                prepared.add(name);
            }));
        }
    }

    /**
     * Registers one native model's morph consumer for that model's lifetime.
     *
     * Application ownership prevents retired meshes from rejoining the morph update.
     *
     * @param {object} model The owner.
     * @param {object} entry The prepared morph consumer.
     * @returns {object} The same entry.
     */
    RegisterMorphEntry(model, entry)
    {
        if (!this._morphEntries.has(model)) this._morphEntries.set(model, []);
        this._morphEntries.get(model).push(entry);
        return entry;
    }

    /**
     * Returns the morph consumers whose native models are still owned.
     *
     * Supplies the existing morph application with the current lifetime set.
     *
     * @returns {object[]} Current registrations.
     */
    GetMorphEntries()
    {
        return [ ...this._morphEntries.values() ].flat();
    }

    /**
     * Unregisters all morph consumers before their native model is released.
     *
     * Application lifetime cleanup; borrowed geometry remains with its producer.
     *
     * @param {object} model The retiring owner.
     * @returns {void}
     */
    RemoveMorphEntries(model)
    {
        this._morphEntries.delete(model);
    }

    /**
     * Invalidates every garment now and waits for its native consumers and private targets to retire.
     * @adapted Character lifetime fences application-owned targets; Carbon has no wardrobe slot owner.
     * @returns {Promise<void>} Completion of owned retirement; shared resource requests are not cancelled.
     */
    DisposeGarments()
    {
        if (!this._garments.size && !this._beardAttachments.size && !this._browAttachments.size && !this._drapeAttachments.size && this._garmentCleanup) return this._garmentCleanup;
        const retiring = [];
        if (this._garmentCleanup) retiring.push(this._garmentCleanup);
        for (const slot of this._garments.values()) retiring.push(slot.dispose());
        for (const attachment of this._beardAttachments) retiring.push(attachment.dispose());
        for (const attachment of this._browAttachments) retiring.push(attachment.dispose());
        for (const attachment of this._drapeAttachments) retiring.push(attachment.dispose());
        this._garments.clear();
        this._morphEntries.clear();
        const completion = Promise.allSettled(retiring).then(results =>
        {
            const errors = results.filter(result => result.status === "rejected").map(result => result.reason);
            if (errors.length) throw new AggregateError(errors, "Garment cleanup failed");
        });
        completion.catch(() => {}); // Per-slot cleanup reports failure; callers may also await this aggregate.
        return this._garmentCleanup = completion;
    }

    /**
     * The targets after the foundation, in binding order. `whenSelected` skips a
     * target while none of its parts has a selection, before or after the edit;
     * `reads` names a target whose rebuilt output this one draws over.
     */
    static targetOrder = [
        { target: PaperDollTarget.SKIN, binding: "skin", whenSelected: true, reads: 0 },
        { target: PaperDollTarget.SURFACE, binding: "surface", whenSelected: true, reads: 0 },
        { target: PaperDollTarget.EYES, binding: "eyes", whenSelected: false, reads: 0 },
        { target: PaperDollTarget.HEAD, binding: "head", whenSelected: false, reads: PaperDollTarget.SKIN },
        { target: PaperDollTarget.BODY, binding: "body", whenSelected: false, reads: PaperDollTarget.SKIN }
    ];

}
