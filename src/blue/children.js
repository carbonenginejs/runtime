import { IList } from "./exposure/IList.js";
import { blue } from "./blue.js";
import { BlueClasses } from "./exposure/BlueClasses.js";
import { ClassInfo } from "../global/blueexposure/ClassInfo.js";
import { ensureRuntimeState } from "./compose/runtimeState.js";
import { NotifyModified } from "./compose/modified.js";
import { BLUELISTEVENT } from "../global/consts/blue.js";

/** Appends a child and applies the explicit mutation callbacks. */
export function addChild(target, property, child, options = {})
{
    const { field, collection } = getChildCollection(target, property);

    assertChildObject(child, field.key);
    assertChildCallback(options.onAdded, "onAdded");

    const index = collection.length;
    const nativeList = blue.classes.QueryThisInterface(collection, IList, collection.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null;
    if (nativeList)
    {
        if (!collection.Append(child)) throw new TypeError(`Child is not admitted by ${field.key}.`);
    }
    else collection.push(child);
    recordChildMutation(target, field, options);
    if (!nativeList) notifyListModified(target, BLUELISTEVENT.BELIST_INSERTED, index, 0, child, collection, options);

    const payload = createChildEventPayload(target, field.key, child, index, options);
    invokeChildCallback(options.onAdded, target, payload, "onAdded");
    settleChildMutation(target, field, options);
    return child;
}

/** Detaches a child without destroying it. */
export function removeChild(target, property, child, options = {})
{
    const { field, collection } = getChildCollection(target, property);
    const index = collection.indexOf(child);

    if (index === -1) return false;
    assertChildCallback(options.onRemoved, "onRemoved");

    const nativeList = blue.classes.QueryThisInterface(collection, IList, collection.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null;
    if (nativeList) collection.Remove(index);
    else collection.splice(index, 1);
    recordChildMutation(target, field, options);
    if (!nativeList) notifyListModified(target, BLUELISTEVENT.BELIST_REMOVED, index, 0, child, collection, options);

    const payload = createChildEventPayload(target, field.key, child, index, options);
    invokeChildCallback(options.onRemoved, target, payload, "onRemoved");
    settleChildMutation(target, field, options);
    return true;
}

/** Detaches a child and runs explicit domain teardown. */
export function deleteChild(target, property, child, options = {})
{
    const { field, collection } = getChildCollection(target, property);
    const index = collection.indexOf(child);

    if (index === -1) return false;

    if (options.delete !== undefined && typeof options.delete !== "function")
    {
        throw new TypeError("Schema child delete option must be a function.");
    }
    assertChildCallback(options.onDeleted, "onDeleted");

    removeChild(target, field.key, child, { ...options, skipUpdate: true });

    if (typeof options.delete === "function")
    {
        options.delete.call(target, child, options);
    }

    const payload = createChildEventPayload(target, field.key, child, index, options);
    invokeChildCallback(options.onDeleted, target, payload, "onDeleted");
    settleChildMutation(target, field, options);
    return true;
}

/** Notifies before emptying a declared child collection. */
export function clearChildren(target, property, options = {})
{
    const { field, collection } = getChildCollection(target, property);
    const count = collection.length;

    if (!count) return false;
    assertChildCallback(options.onCleared, "onCleared");

    recordChildMutation(target, field, options);
    if (blue.classes.QueryThisInterface(collection, IList, collection.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null) collection.Remove(-1);
    else
    {
        notifyListModified(target, BLUELISTEVENT.BELIST_UNLOADSTART, 0, 0, null, collection, options);
        collection.length = 0;
    }

    const payload = {
        property: field.key,
        count,
        source: options.source ?? target
    };
    invokeChildCallback(options.onCleared, target, payload, "onCleared");
    settleChildMutation(target, field, options);
    return true;
}

function getChildCollection(target, property)
{
    const ci = target ? findRecord(target.constructor) : null;
    if (ci === null)
    {
        throw new TypeError("Child collection target must be a registered schema instance.");
    }

    if (typeof property !== "string" || !property)
    {
        throw new TypeError("Schema child collection property must be a non-empty string.");
    }

    const field = findMemberRow(target.constructor, ci, property);
    if (field === null)
    {
        throw new TypeError(`${ci.classId} has no schema field named ${JSON.stringify(property)}.`);
    }

    // A list or std::vector of objects; a list of values or a structure list's records holds no child.
    if (field.edgeKind === null || (field.collection !== "list" && field.collection !== "array"))
    {
        throw new TypeError(`${field.key} must be a schema array or list child collection.`);
    }

    const collection = target[field.key];
    if (!Array.isArray(collection))
    {
        throw new TypeError(`${field.key} must contain an ordinary JavaScript Array.`);
    }

    return { field, collection };
}

/**
 * The nearest class record along a constructor's `extends` chain, compiled, or null for a class with none.
 *
 * @param {Function} Constructor The class.
 * @returns {ClassInfo|null} The record.
 */
function findRecord(Constructor)
{
    for (let type = Constructor; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
        const info = ClassInfo.getData(type);
        if (info !== null) return ClassInfo.ready(info);
    }
    return null;
}

/**
 * The row of the member a JavaScript key names: each record along the class's `extends` chain, derived first, read
 * through its typed rows (`declared.members`: Carbon's, ours and unexposed ones), less a key the class hides. These
 * helpers add to and remove from the member the object holds, not a Blue exposure: EveChildExplosion holds
 * EveChildContainer's `objects` without chaining to its exposure. It is the typed walk of
 * `BlueClasses.enumerateChildren__Filter`, stopped at the first row of the key.
 *
 * @param {Function} Constructor The object's class.
 * @param {ClassInfo} ci The class's nearest record.
 * @param {string} key The member's JavaScript key.
 * @returns {import("../global/blueexposure/VarEntry.js").VarEntry|null} The whole member's row, or null.
 */
function findMemberRow(Constructor, ci, key)
{
    for (let type = Constructor; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
        const record = ClassInfo.getData(type);
        if (record === null || record.declared === null) continue;
        if (record !== ci && ci.hiddenInherited.has(key)) return null;
        for (const row of record.declared.members) if (row.key === key && row.index === -1) return row;
    }
    return null;
}

function assertChildObject(child, property)
{
    if (!child || typeof child !== "object" || Array.isArray(child) || ArrayBuffer.isView(child))
    {
        throw new TypeError(`${property} requires a non-null child object.`);
    }
}

function assertChildCallback(callback, optionName)
{
    if (callback !== undefined && callback !== null && typeof callback !== "function")
    {
        throw new TypeError(`Schema child ${optionName} option must be a function.`);
    }
}

function recordChildMutation(target, field, options)
{
    if (options.markDirty === false) return;
    ensureRuntimeState(target).dirty = true;
}

function notifyListModified(target, event, index, secondIndex, child, collection, options)
{
    if (options.listNotify) options.listNotify.OnListModified(event, index, secondIndex, child, collection);
}

function createChildEventPayload(target, property, child, index, options)
{
    return {
        property,
        child,
        index,
        source: options.source ?? target
    };
}

function invokeChildCallback(callback, target, payload, optionName)
{
    if (callback === undefined || callback === null) return;
    assertChildCallback(callback, optionName);
    callback.call(target, payload);
}

function settleChildMutation(target, field, options)
{
    if (options.skipUpdate === true) return;

    if (options.markDirty === false) return;
    NotifyModified(target, field.key, { ...options, notify: options.notify !== false && field.notify });
}

