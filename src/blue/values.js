import { CjsSchema } from "./schema/CjsSchema.js";
import { BeObjectMetadata } from "./services/BlueObjectMetadata.js";
import { CjsGraph } from "../global/graph/CjsGraph.js";
import { DictReader } from "./formats/graph/DictReader.js";
import { applyValues } from "./compose/values.js";

// Values are a service over registered declarations. Importing Blue installs
// this bridge; a class needs no model base or instance transport methods.
// Existing format-specific factories and values methods keep their contracts.
// Construction resolves references before the native mapped initialization phase.
CjsGraph.setMetadataStore(BeObjectMetadata);
CjsSchema.registerValuesService({
    /** Exports fields through a custom format contract or the shared graph. */
    getValues(target, out, options = {})
    {
        if (target && typeof target.GetValues === "function") return target.GetValues(options);
        // The retiring schema API keeps its full exposed-field view and caller-owned output bag.
        return Object.assign(out, CjsGraph.get(target, { full: true, persistOnly: false, ...options }));
    },
    /** Applies values through the existing custom or schema transport contract. */
    setValues(target, values = {}, options = {})
    {
        if (options.useClassSetter !== false && target && typeof target.SetValues === "function") return target.SetValues(values, options);
        // These legacy reader options own lifecycle or scoped-list behavior not yet cut over.
        if ((options.lists !== undefined && options.lists !== "replace") || options.notify === false
            || options.markDirty === false || options.skipUpdate === true) return ReadValues(target, values, options);
        const changed = CjsGraph.set(target, values, options);
        return options.returnBoolean === true ? changed !== false : new Set(changed === false ? [] : Object.keys(changed));
    },
    /** Resolves a registered values factory, preserving its class-owned normalization. */
    from(className, values = {}, options = {})
    {
        const name = typeof className === "string" ? className.trim() : "";
        const Constructor = CjsSchema.getConstructor(name);
        if (!Constructor)
        {
            throw new TypeError(`CjsSchema.from has no class registered for "${String(className)}".`);
        }
        if (typeof Constructor.from === "function") return Constructor.from(values, options);
        return CjsGraph.from(values._type === undefined || values._type === null ? Constructor : null, values, options);
    }
});

/** Populates declared values without redispatching a class-owned SetValues override. */
export function ReadValues(target, values = {}, options = {})
{
    if (options.importContext && (options.lists === undefined || options.lists === "replace")
        && options.notify !== false && options.markDirty !== false && options.skipUpdate !== true)
    {
        const changed = CjsGraph.set(target, values, options);
        return options.returnBoolean === true ? changed !== false : new Set(changed === false ? [] : Object.keys(changed));
    }
    if (options.importContext)
    {
        const writes = [];
        const changed = new DictReader({ ...options, liveLists: true }).ReadInto(target, values, null,
            (field, didChange) => writes.push([field, didChange]));
        const complete = () => applyValues(target, options, recordWrite =>
        {
            for (const [field, didChange] of writes) recordWrite(field, didChange);
        });
        // Shared graph edits publish their staged lists after reference resolution
        // and initialization. Existing values notifications must see that graph.
        if (options.importContext.hasListEdits())
        {
            options.importContext.deferValuesCompletion(complete);
            return options.returnBoolean === true ? changed.size > 0 : changed;
        }
        return complete();
    }
    return applyValues(target, options, recordWrite =>
        new DictReader({ ...options, liveLists: true }).ReadInto(target, values, null, recordWrite));
}
