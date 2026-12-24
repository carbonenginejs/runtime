// Source: blueexposure/include/BlueRegistration.h:117 (BlueRegistration::GetEnumRegs)
// Source: blueexposure/include/BlueRegistration.h:242-268 (EnumRegistration<T>)
// Source: blueexposure/include/BlueRegistration.h:270-301 (EnumTypeRegistration)
// Source: blueexposure/BlueRegistration.cpp:9-91 (value-name lookup)
// Source: blueexposure/BlueRegistrationPython.cpp:24-209 (PyBlueEnumObject, blue.BlueEnum)
//
// One registry folds those four together: a registration's member records
// (EnumRegistration<T>), registration by name (EnumTypeRegistration), the
// name-to-values table (GetEnumRegs), and the Python enum object's lookups
// (PyBlueEnumObject). BlueRegistration's non-enum facilities stay where they
// are. The define (blue/exposure/define.js) defines this class after its
// own initialization, because the define and Blue both need this storage while
// their modules load.

/** Native enum exposure flags, retained as metadata without Python module mutation. */
export const EnumRegistrationType = Object.freeze({
    ENUM_REG_VALUES_ON_MODULE: 1,
    ENUM_REG_ENUM_OBJECT_ON_MODULE: 2
});

/**
 * Combines Carbon enum registration and BlueEnum lookup in a dependency-free registry.
 *
 * Adapted from the donors in the file header: module execution replaces
 * Carbon's static registrars, qualified names share one table where Carbon
 * keeps one per module, and JS errors replace Python exceptions.
 *
 * Values are signed or unsigned 32-bit integers, and both spellings of one bit
 * pattern compare equal. Errors: a missing enum throws ReferenceError, a value
 * or mask with no matching entry throws RangeError, and invalid input
 * (fractions, out-of-range integers, strings, BigInt, malformed metadata)
 * throws TypeError.
 *
 * Modelled on: BlueRegistration (blueexposure/include/BlueRegistration.h:84)
 * Modelled on: EnumRegistration (blueexposure/include/BlueRegistration.h:242)
 * Modelled on: EnumTypeRegistration (blueexposure/include/BlueRegistration.h:270)
 * Modelled on: PyBlueEnumObject (blueexposure/BlueRegistrationPython.cpp:24)
 */
export class CjsBlueEnumRegistry
{
    /** The registered enums by name. */
    _byName = new Map();
    /** Each registered enum's name, by its values object. */
    _byObject = new WeakMap();

    /**
     * Registers a read-only named-value object and its ordered chooser metadata.
     *
     * Carbon: the EnumTypeRegistration constructor (BlueRegistration.h:272-288),
     * which inserts the type into GetEnumRegs and calls
     * EnumRegistration<T>::RegisterValue (:252-257) for each chooser entry. Here
     * one call does both.
     *
     * Freezes and returns the same object. Values may repeat as aliases; names
     * must be non-numeric. `definition.members` orders and describes members
     * (unlisted members follow in declaration order); `exposure` and
     * `exposedName` record how Carbon exposes the type and register no aliases.
     * The Carbon header is cited by a `// Source:` comment, not a key.
     *
     * `definition.chooser` preserves the native chooser: its names may differ
     * from the identifiers and may omit sentinels, but its values must be
     * declared. When present it is authoritative for name and bitmask lookup;
     * omitted entries are not appended, and an explicit empty chooser matches
     * nothing.
     *
     * Registering the same object, name and metadata again is harmless. A
     * conflicting registration, or a second name for one object, throws
     * TypeError before publication and does not freeze the rejected object.
     * A second name that registers a chooser is allowed: Carbon's VarChooser is
     * per member and separate from its enum (MAP_ATTRIBUTE_WITH_CHOOSER), so two
     * classes may choose over one enum with their own labels. The object keeps
     * its first name (`GetEnumName`); the second name holds its chooser.
     *
     * @adapted a call replaces the static registrar, and a conflicting name throws TypeError where Carbon's map insert keeps the first
     * @param {string} name Non-empty registration name without surrounding whitespace. A Carbon enum's name is its
     *   domain, then the declaring class for a nested type, then its type (`trinity.EveSOFDataBlinkType.BlinkType`);
     *   lookup is exact, with no short-name search.
     * @param {object} values Plain object of member names to 32-bit integers; frozen on first registration.
     * @param {object} [definition={}] Optional `members`, `chooser`, `exposure` and `exposedName` metadata.
     * @returns {object} The same `values` object.
     */
    Register(name, values, definition = {})
    {
        return this._Register(name, values, definition);
    }

    /**
     * Creates a named, frozen flat enum at its definition site (BLUE_REGISTER_ENUM).
     * The supplied literal retains its identity and gains no property: its name
     * lives in this registry (GetEnumName), as nothing may add a property to an
     * object after its construction.
     *
     * @adapted a call at the definition site replaces the macro's static registrar and returns the frozen values object
     * @param {string} name Non-empty registration name without surrounding whitespace. A Carbon enum's name is its
     *   domain, then the declaring class for a nested type, then its type (`trinity.EveSOFDataBlinkType.BlinkType`);
     *   lookup is exact, with no short-name search.
     * @param {object} values Plain object of member names to 32-bit integers; frozen on first registration.
     * @param {object} [definition={}] Optional `members`, `chooser`, `exposure` and `exposedName` metadata.
     * @returns {object} The same `values` object.
     */
    Create(name, values, definition = {})
    {
        return this._Register(name, values, definition);
    }

    /**
     * Ours: sets a registration using the same conflict checks; never silently replaces a type.
     *
     * @param {string} name Registration name.
     * @param {object} values Plain object of member names to 32-bit integers.
     * @param {object} [definition={}] Optional registration metadata, as `Register` takes it.
     * @returns {object} The same `values` object.
     */
    Set(name, values, definition = {})
    {
        return this.Register(name, values, definition);
    }

    /**
     * Ours: returns the registered enum; the shorter spelling of GetEnum.
     *
     * @param {string} name Registration name.
     * @returns {object} The registered values object.
     */
    Get(name)
    {
        return this.GetEnum(name);
    }

    /**
     * Ours: a compatibility spelling of Register for existing registration callers.
     *
     * @param {string} name Registration name.
     * @param {object} values Plain object of member names to 32-bit integers.
     * @param {object} [definition={}] Optional registration metadata, as `Register` takes it.
     * @returns {object} The same `values` object.
     */
    RegisterEnum(name, values, definition = {})
    {
        return this.Register(name, values, definition);
    }

    /**
     * Carbon EnumRegistration<T>::GetValueName, with the native alias ordering.
     *
     * @adapted the enum is named by its registration, where Carbon's template takes the C++ type, and no match throws RangeError where Carbon returns an empty string
     * @param {string} name Registration name.
     * @param {number} value Signed or unsigned 32-bit value.
     * @returns {string} Every matching member name, joined with " | ".
     */
    GetValueName(name, value)
    {
        return this.GetNameFromValue(name, value);
    }

    /**
     * Carbon EnumRegistration<T>::GetValueNameAsBitMask, including contained composites.
     *
     * @adapted the enum is named by its registration, where Carbon's template takes the C++ type, and no match throws RangeError where Carbon returns an empty string
     * @param {string} name Registration name.
     * @param {number} value Signed or unsigned 32-bit mask.
     * @returns {string} The exact member name, or every contained member name joined with " | ".
     */
    GetValueNameAsBitMask(name, value)
    {
        return this.GetNameFromBitmask(name, value);
    }

    /**
     * Validates the full registration before mutating either the enum or registry.
     *
     * @adapted validates every input and throws TypeError, where Carbon's EnumTypeRegistration takes typed C++ input and checks nothing
     * @param {string} name Registration name.
     * @param {object} values Plain object of member names to 32-bit integers.
     * @param {object} definition Registration metadata: `members`, `chooser`, `exposure` and `exposedName`.
     * @returns {object} The same `values` object.
     */
    _Register(name, values, definition)
    {
        if (typeof name !== "string" || !name || name.trim() !== name)
        {
            throw new TypeError("Enum name must be a non-empty, unpadded string.");
        }
        if (!values || (Object.getPrototypeOf(values) !== Object.prototype
            && Object.getPrototypeOf(values) !== null) || Array.isArray(values))
        {
            throw new TypeError("Enum values must be a plain name-to-integer object.");
        }
        const records = new Map();
        for (const key of Object.keys(values))
        {
            const property = Object.getOwnPropertyDescriptor(values, key);
            if (!key || Number.isFinite(Number(key)) || !Object.hasOwn(property, "value"))
            {
                throw new TypeError("Enum members must have nonnumeric names and data values.");
            }
            CjsBlueEnumRegistry._uint32(property.value);
            records.set(key, { name: key, value: property.value });
        }
        const ordered = [];
        if (definition.members !== undefined && !Array.isArray(definition.members))
        {
            throw new TypeError("Enum members metadata must be an array.");
        }
        for (const member of definition.members || [])
        {
            const record = records.get(member.name);
            if (!record || record.value !== member.value)
            {
                throw new TypeError("Enum member metadata must agree with the named-value object.");
            }
            if (member.description !== undefined)
            {
                if (typeof member.description !== "string") throw new TypeError("Enum descriptions must be strings.");
                record.description = member.description;
            }
            ordered.push(record);
            records.delete(member.name);
        }
        for (const record of records.values()) ordered.push(record);
        const info = { name, type: values, members: ordered };
        // Native VarChooser names are exposed labels, not necessarily C++ enum
        // identifiers. Its ordered selection may omit sentinels and aliases.
        if (definition.chooser !== undefined)
        {
            if (!Array.isArray(definition.chooser)) throw new TypeError("Enum chooser must be an array.");
            const allowed = new Set(ordered.map(member => CjsBlueEnumRegistry._uint32(member.value)));
            info.chooser = definition.chooser.map(member => {
                if (typeof member.name !== "string" || !member.name || !allowed.has(CjsBlueEnumRegistry._uint32(member.value)))
                {
                    throw new TypeError("Enum chooser entries must name declared enum values.");
                }
                const entry = { name: member.name, value: member.value };
                if (member.description !== undefined)
                {
                    if (typeof member.description !== "string") throw new TypeError("Enum descriptions must be strings.");
                    entry.description = member.description;
                }
                return entry;
            });
        }
        for (const key of ["exposure", "exposedName"])
        {
            if (definition[key] === undefined) continue;
            if (key === "exposure")
            {
                if (!Number.isInteger(definition[key]) || definition[key] < 0)
                {
                    throw new TypeError(`Enum ${key} must be a nonnegative integer.`);
                }
            }
            else if (typeof definition[key] !== "string") throw new TypeError(`Enum ${key} must be a string.`);
            info[key] = definition[key];
        }
        const existing = this._byName.get(name);
        if (existing)
        {
            if (existing.type !== values || JSON.stringify({ ...existing, type: null }) !== JSON.stringify({ ...info, type: null }))
            {
                throw new TypeError(`Enum registration conflicts with ${name}.`);
            }
            return values;
        }
        if (this._byObject.has(values))
        {
            if (info.chooser === undefined) throw new TypeError("Enum object already has a canonical name.");
            this._byName.set(name, info);
            return values;
        }
        Object.freeze(values);
        this._byName.set(name, info);
        this._byObject.set(values, name);
        return values;
    }

    /**
     * Reports whether an enum name is registered without resolving a domain.
     *
     * Carbon: a lookup in `BlueRegistration::GetEnumRegs`
     * (BlueRegistration.h:117), as EnumTypeRegistration::GetTypeValuesGetter
     * does (:290-300), tested for presence.
     *
     * @adapted returns a boolean, where GetTypeValuesGetter returns the getter or NULL
     * @param {string} name Registration name.
     * @returns {boolean} Whether the name is registered.
     */
    HasEnum(name)
    {
        return this._byName.has(name);
    }

    /**
     * Returns the registered read-only named-value object.
     *
     * Carbon: EnumTypeRegistration::GetTypeValuesGetter (BlueRegistration.h:290-300)
     * finds the registration in GetEnumRegs, and its getter returns the values.
     *
     * @adapted returns the values object rather than its getter, and an unknown name throws ReferenceError where Carbon returns NULL
     * @param {string} name Registration name.
     * @returns {object} The registered values object.
     */
    GetEnum(name)
    {
        return this.GetEnumInfo(name).type;
    }

    /**
     * Returns ordered chooser metadata and descriptions.
     *
     * Carbon: the GetEnumRegs entry (BlueRegistration.h:117) with its
     * EnumRegistration<T>::GetValues records (:245-250).
     *
     * @adapted an unknown name throws ReferenceError, where GetTypeValuesGetter returns NULL
     * @param {string} name Registration name.
     * @returns {object} The record: `name`, `type` (the values object), ordered `members`, and `chooser`, `exposure` and `exposedName` when registered.
     */
    GetEnumInfo(name)
    {
        const info = this._byName.get(name);
        if (!info) throw new ReferenceError(`Enum is not registered: ${name}`);
        return info;
    }

    /**
     * Returns an object's canonical registration name, or null.
     *
     * No single Carbon originator: a PyBlueEnumObject (BlueRegistrationPython.cpp:24)
     * is created per registration name, so Carbon never has to look the name up
     * from the values object. This reverse lookup is ours.
     *
     * @param {object} values A registered values object.
     * @returns {string|null} The object's first registration name, or null.
     */
    GetEnumName(values)
    {
        return this._byObject.get(values) || null;
    }

    /**
     * Joins every exact alias in chooser order.
     *
     * Carbon: blue.BlueEnum.GetNameFromValue, the same name
     * (BlueRegistrationPython.cpp:47, PyGetNameFromValue :141), which calls
     * GetEnumValueName_Impl (BlueRegistration.cpp:58-78); C++ callers reach the
     * same lookup as EnumRegistration<T>::GetValueName (BlueRegistration.h:264)
     * and GetEnumValueName (BlueRegistration.cpp:80-91). Carbon quirk: the
     * Python docstring says "the first value found", but the implementation
     * joins every exact match, as this does.
     *
     * @adapted no match throws RangeError, where Python raises AttributeError("Enum value not found") and the C++ functions return an empty string
     * @param {string} name Registration name.
     * @param {number} value Signed or unsigned 32-bit value.
     * @returns {string} Every matching member name, joined with " | ".
     */
    GetNameFromValue(name, value)
    {
        const info = this.GetEnumInfo(name);
        const members = info.chooser ?? info.members;
        const bits = CjsBlueEnumRegistry._uint32(value);
        const matches = members.filter(member => CjsBlueEnumRegistry._uint32(member.value) === bits);
        if (!matches.length) throw new RangeError(`Enum value not found in ${name}: ${value}`);
        return matches.map(member => member.name).join(" | ");
    }

    /**
     * Returns the first exact mask name, or every contained nonzero chooser entry.
     *
     * Carbon: blue.BlueEnum.GetNameFromBitmask, the same name
     * (BlueRegistrationPython.cpp:53, PyGetNameFromBitmask :175), which calls
     * GetEnumValuesAsBitMask_Impl (BlueRegistration.cpp:9-42); C++ callers
     * reach it as EnumRegistration<T>::GetValueNameAsBitMask
     * (BlueRegistration.h:259) and GetEnumValueNameAsBitMask
     * (BlueRegistration.cpp:44-56).
     *
     * An exact match wins; otherwise every non-zero entry whose bits are all in
     * the mask is joined with " | ", including aliases and composites. Unknown
     * remaining bits do not invalidate known matches, and zero matches only an
     * explicit zero entry.
     *
     * @adapted no match throws RangeError, where Python raises AttributeError and C++ returns an empty string
     * @param {string} name Registration name.
     * @param {number} mask Signed or unsigned 32-bit mask.
     * @returns {string} The exact member name, or every contained non-zero member name joined with " | ".
     */
    GetNameFromBitmask(name, mask)
    {
        const info = this.GetEnumInfo(name);
        const members = info.chooser ?? info.members;
        const bits = CjsBlueEnumRegistry._uint32(mask);
        const exact = members.find(member => CjsBlueEnumRegistry._uint32(member.value) === bits);
        if (exact) return exact.name;
        // Carbon permits unknown remaining bits and includes contained composites.
        const matches = members.filter(member => {
            const value = CjsBlueEnumRegistry._uint32(member.value);
            return value !== 0 && ((value & bits) >>> 0) === value;
        });
        if (!matches.length) throw new RangeError(`Enum value not found in ${name}: ${mask}`);
        return matches.map(member => member.name).join(" | ");
    }

    /**
     * Validates a signed or unsigned 32-bit integer spelling and returns its unsigned bit pattern.
     *
     * @param {number} value Signed or unsigned 32-bit integer.
     * @returns {number} The same 32 bits represented as an unsigned integer.
     */
    static _uint32(value)
    {
        // Python accepts signed int; JS additionally accepts its unsigned spelling.
        if (!Number.isInteger(value) || value < -2147483648 || value > 4294967295)
        {
            throw new TypeError("Enum values must be signed or unsigned 32-bit integers.");
        }
        return value >>> 0;
    }
}

/** Shared enum storage used by Blue and schema without importing either facade. */
export const blueEnums = new CjsBlueEnumRegistry();
