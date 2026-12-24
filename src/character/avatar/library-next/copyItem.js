import { blue } from "#blue";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";

/**
 * Hydrates an authored catalogue without Initialize, as its manager requests from resMan.
 * @param {object} values The library's graph values, including polymorphic types and reference markers.
 * @returns {CjsAvatarNextLibrary} A fresh typed catalogue.
 */
export function libraryFromValues(values)
{
    return getRegisteredConstructor("CjsAvatarNextLibrary").from(values, { skipInitialize: true });
}

/**
 * Copies an authored catalogue item through `blue.classes.CloneTo`, whose Copier walks the imposter rows these
 * catalogue fields are declared with (`ClassInfo.valuesOrigins`).
 * @param {object} item The item to copy.
 * @returns {object} An independent item of the same class.
 */
export function copyItem(item)
{
    return blue.classes.CloneTo(item);
}

/**
 * Builds an item from plain values through the values door (`ClassFrom`).
 * @param {string} itemClass The registered item class.
 * @param {object} values Plain item values.
 * @returns {object} A new item with hydrated child records.
 */
export function itemFromValues(itemClass, values)
{
    return BeClasses.graph.ClassFrom(getRegisteredConstructor(itemClass), values);
}

/**
 * Lists one sex owner's part sets by their registered base class.
 * @param {CjsAvatarNextLibrarySex} owner The sex catalogue.
 * @returns {CjsAvatarNextPartData[]} The 37 sets in member order.
 */
export function partSets(owner)
{
    return Object.values(owner).filter(value => itemAs(value, "CjsAvatarNextPartData") !== null);
}

/**
 * Casts an item to a declared class for the fields that class adds.
 * @param {object} item The item.
 * @param {string} className The registered class.
 * @returns {object|null} The item, or null when it is another kind.
 */
export function itemAs(item, className)
{
    return BeClasses.DynamicCast(item, getRegisteredConstructor(className));
}

/**
 * Rejects a source-free document whose included listing still requires its source builder.
 * Nullable fields inside materialized items and empty lists are valid.
 * @param {CjsAvatarNextLibrary} library The catalogue to emit or install as prebuilt content.
 * @returns {void}
 */
export function validateLibraryComplete(library)
{
    const unresolved = [];
    const check = (list, name) =>
    {
        for (const entry of list.listing) if (entry.item === null) unresolved.push(name + "/" + entry.name);
    };
    for (const sex of [ "female", "male" ])
    {
        const owner = library[sex];
        for (const set of partSets(owner)) check(set, sex + "." + set.folder);
        check(owner.parts, sex + ".parts");
    }
    check(library.palettes, "palettes");
    check(library.patterns, "patterns");
    if (unresolved.length !== 0) throw new Error("Incomplete character library: " + unresolved.join(", "));
}
