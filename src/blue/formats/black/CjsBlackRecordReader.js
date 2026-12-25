// Reads a Black file into plain records instead of instances, for consumers that
// need a file's values without building its objects. It is BlackReader: the same
// stream and byte primitives, with its own authored-record projection. Only what
// assumes an instance is replaced, here, so BlackReader has no branch for it:
//
// - a member is written under its name, not its key;
// - ordinary records construct no objects and run no Initialize or notification;
//   custom binary blocks use a temporary registered owner to decode their bytes;
// - a member holds no storage yet, so arrays and nested records are created;
// - an object met again is a `{ _ref }` marker, and the object it means gets `_id`.
import { VARTYPE } from "#exposure/graphTraits";
import { InvalidAttributeException } from "../../format/InvalidAttributeException.js";
import { IRootReaderException } from "../../format/IRootReaderException.js";
import { BlackReader } from "./BlackReader.js";
import { BeClasses } from "#exposure/registry";
import { ClassInfo } from "#exposure/ClassInfo";
import { ClassInfoCompile } from "#exposure/ClassInfoCompile";
import { mat4 } from "#math/mat4";
import { IRootReaderBase } from "../../format/IRootReaderBase.js";
import * as CcpLog from "#logging";

/** The record field that names the class. */
const TYPE_FIELD = "_type";

/** The record field that gives an object met again its id. */
const ID_FIELD = "_id";

/** The marker field that refers to an id. */
const REFERENCE_FIELD = "_ref";

/**
 * BlackReader, reading into plain records.
 *
 * Modelled on: BlackReader (blue/src/BlackReader.h:17-160)
 */
export class CjsBlackRecordReader extends BlackReader
{
    /** Registered name; `constructor.name` does not survive minification. */
    static className = "CjsBlackRecordReader";

    /** Origins admitted by the retained record reader; native rows by default. @type {string[]} */
    allowedOrigins = ClassInfo.blueOrigins;

    /** Whether this file has already logged a non-finite value. @type {boolean} */
    _loggedNonFinite = false;

    /**
     * Reads a file's root object into a record.
     *
     * @adapted Ordinary authored records use fresh byte primitives without native instance construction.
     * @param {Uint8Array|ArrayBuffer|DataView} stream The file.
     * @returns {{comments: Array, object: object}} The record, in the shape consumers of a payload read expect.
     * @throws {IRootReaderException} When it cannot be read.
     */
    ReadRecord(stream)
    {
        const bytes = ArrayBuffer.isView(stream)
            ? new Uint8Array(stream.buffer, stream.byteOffset, stream.byteLength) // alloc: view of the stream's bytes
            : new Uint8Array(stream); // alloc: view of the stream's bytes
        const object = this.ReadFromStream(bytes);
        if (object === null) throw new IRootReaderException(this._errorMessage);
        return { comments: [], object };
    }

    /**
     * Writes one attribute under the member's name. An object is not told.
     *
     * @adapted Ordinary authored records use fresh byte primitives without native instance construction.
     * @param {string} attributeName The attribute's name.
     * @param {object} instance The record.
     * @param {object} definition The record's class.
     * @throws {InvalidAttributeException} When the class has no PERSIST member of that name.
     * @throws {IRootReaderException} When the member has no handler, or its value cannot be read.
     * @returns {void}
     */
    _HandleRecordAttribute(attributeName, instance, definition)
    {
        const entry = this._FindEntry(attributeName, definition);

        if (entry === null)
        {
            throw new InvalidAttributeException(`Invalid attribute: ${attributeName}`);
        }

        if (entry.type === VARTYPE.BINARYBLOCK)
        {
            instance[entry.name] = this._ReadBinaryBlockValue(instance[TYPE_FIELD], entry);
            return;
        }

        const handler = this._GetPropertyHandler(entry.type);

        // A ported std::vector of values has no Blue form (ours: VARTYPE.STD_VECTOR holds objects or values).
        if (handler === null || handler === undefined || (entry.type === VARTYPE.STD_VECTOR && entry.edgeKind === null))
        {
            throw new IRootReaderException(`Invalid attribute type: ${attributeName}`);
        }

        try
        {
            handler.call(this, instance, entry.name, entry);
        }
        catch (exc)
        {
            if (!(exc instanceof IRootReaderException)) throw exc;
            throw new IRootReaderException(`${attributeName}: ${exc.message}`);
        }
    }

    /**
     * Decodes a binary block through a new instance of its owner, because only the class can
     * decode its bytes, and returns the member that holds the result.
     *
     * @adapted Custom binary blocks retain their actual registered decoding owner, unlike ordinary records.
     * @param {string} typeName The owner's class name, as the file gives it.
     * @param {import("#exposure/VarEntry").VarEntry} entry The block's member.
     * @returns {*} The decoded member.
     */
    _ReadBinaryBlockValue(typeName, entry)
    {
        const instance = BeClasses.CreateInstanceFromName(typeName);
        this._ReadBinaryBlock(instance, entry.name);
        return instance[entry.key];
    }

    /**
     * BlackReader's ReadIRootClass, which its build starts from, as this reader reads it: the next object as a record.
     *
     * @adapted BlackReader's read is a generator, as JavaScript has no stackful coroutines; a record holds no object
     *   whose read could yield, so this one never yields
     * @returns {Generator<undefined, object|null>} The read; its value is the record, or null.
     * @throws {IRootReaderException} When no class of that name is registered.
     */
    *_ReadIRootClass()
    {
        return this._ReadRecordClass();
    }

    /**
     * Reads a referenced object into a new record: null, a marker for one already read, or a new record.
     *
     * @adapted Authored identity is represented by records and markers instead of native object references.
     * @returns {object|null} The record.
     * @throws {IRootReaderException} When no class of that name is registered.
     */
    _ReadRecordClass()
    {
        const referenceIx = this._ReadValue__Int32();

        if (referenceIx === 0)
        {
            return null;
        }

        const existingInstance = this._referenceMap.get(referenceIx);
        if (existingInstance !== undefined)
        {
            if (!Object.hasOwn(existingInstance, ID_FIELD)) existingInstance[ID_FIELD] = referenceIx;
            return { [REFERENCE_FIELD]: referenceIx };
        }

        const record = this._ReadRecord();

        this._referenceMap.set(referenceIx, record);

        return record;
    }

    /**
     * Reads one object's data into a new record.
     *
     * @adapted Registered metadata describes authored fields without constructing the ordinary native owner.
     * @returns {object} The record. It has no prototype: its keys are data.
     * @throws {IRootReaderException} When no class of that name is registered.
     */
    _ReadRecord()
    {
        const dataSize = this._ReadValue__UInt32();

        const startPos = this._curData;

        const typeName = this._ReadString();

        // The class's ClassInfo from the injected registry, as BlackReader reads one; nothing is constructed.
        const registration = BeClasses.GetClassRegistration(typeName);

        if (registration === null)
        {
            throw new IRootReaderException(`Failed to create an instance of ${typeName}`);
        }

        const definition = ClassInfo.exposeToBlue(registration.type);

        const record = Object.create(null);
        record[TYPE_FIELD] = typeName;

        this._ReadRecordMembers(record, definition, startPos + dataSize);

        return record;
    }

    /**
     * Reads a float array into a new array.
     *
     * @adapted a record is plain data, so the array is new; the count is `entry.length`, not `GetFloatArraySize()`,
     *   because struct field records reach here as plain objects
     * @param {object} holder The record.
     * @param {string} key The member's name.
     * @param {import("#exposure/VarEntry").VarEntry} entry The member's compiled entry.
     * @returns {void}
     */
    _HandlePropertyFloatArray(holder, key, entry)
    {
        const value = [];
        for (let i = 0; i < entry.length; i++)
        {
            value[i] = this._ReadValue__Float();
        }
        this._ReplaceNonFiniteElements(value, entry.length, entry.name);
        holder[key] = value;
    }

    /**
     * Reads a signed 64-bit member as read: a record is data, not runtime storage.
     *
     * @adapted Ordinary authored records use fresh byte primitives without native instance construction.
     * @param {object} holder The record.
     * @param {string} key The member's name.
     * @param {import("#exposure/VarEntry").VarEntry} entry The member's compiled entry.
     * @returns {void}
     */
    _HandlePropertyInt64(holder, key, entry)
    {
        holder[key] = this._ReadValue__Int64();
    }

    /**
     * Reads an unsigned 64-bit member as read: a record is data, not runtime storage.
     *
     * @adapted Ordinary authored records use fresh byte primitives without native instance construction.
     * @param {object} holder The record.
     * @param {string} key The member's name.
     * @param {import("#exposure/VarEntry").VarEntry} entry The member's compiled entry.
     * @returns {void}
     */
    _HandlePropertyUInt64(holder, key, entry)
    {
        holder[key] = this._ReadValue__UInt64();
    }

    /**
     * Reads a reference member. A record or marker has no class to check against the declared one.
     *
     * @adapted Ordinary authored records use fresh byte primitives without native instance construction.
     * @param {object} holder The record.
     * @param {string} key The member's name.
     * @param {import("#exposure/VarEntry").VarEntry} entry The member's compiled entry.
     * @returns {void}
     */
    _HandlePropertyIRootPtr(holder, key, entry)
    {
        holder[key] = this._ReadRecordClass();
    }

    /**
     * Reads a member stored inside its owner into new storage. The compiled
     * entry says what it is, as there is no destination to cast.
     *
     * @adapted Ordinary authored records use fresh byte primitives without native instance construction.
     * @param {object} holder The record.
     * @param {string} key The member's name.
     * @param {import("#exposure/VarEntry").VarEntry} entry The member's compiled entry.
     * @returns {void}
     */
    _HandlePropertyIRoot(holder, key, entry)
    {
        if (entry.iid === "IBlueStructureList")
        {
            this._ReadStructureRecords(holder, key, entry);
        }
        else if (entry.iid === "IBlueDict")
        {
            this._ReadRecordDict(holder, key, entry);
        }
        else if (entry.collection !== null)
        {
            // A list, a std::vector or a set: a record holds each as an array.
            this._ReadRecordArray(holder, key, entry);
        }
        else if (entry.wrapped !== null)
        {
            // New storage at the wrapper's construction value, Carbon's identity (TriMatrix.cpp:72-90), as an array.
            const value = Array.from(mat4.create()); // alloc: the member's new storage
            entry.wrapped.readWrapped(this._ReadEmbeddedRecord(entry), value);
            holder[key] = value;
        }
        else
        {
            holder[key] = this._ReadRecord();
        }
    }

    /**
     * Reads a list into a new array. Null items stay: a record shows what the file holds.
     *
     * @adapted Ordinary authored records use fresh byte primitives without native instance construction.
     * @param {object} holder The record.
     * @param {string} key The member's name.
     * @param {import("#exposure/VarEntry").VarEntry} entry The member's compiled entry.
     * @returns {void}
     */
    _ReadRecordArray(holder, key, entry)
    {
        const numEntries = this._ReadValue__Int32();

        const items = [];
        for (let i = 0; i < numEntries; ++i)
        {
            items.push(this._ReadRecordClass());
        }

        holder[key] = items;
    }

    /**
     * Reads a dictionary into a new object. Its keys are data, `__proto__` included.
     *
     * @adapted Ordinary authored records use fresh byte primitives without native instance construction.
     * @param {object} holder The record.
     * @param {string} key The member's name.
     * @param {import("#exposure/VarEntry").VarEntry} entry The member's compiled entry.
     * @returns {void}
     */
    _ReadRecordDict(holder, key, entry)
    {
        const numEntries = this._ReadValue__Int32();

        const entries = [];
        for (let i = 0; i < numEntries; ++i)
        {
            const name = this._ReadString();
            entries.push([ name, this._ReadRecordClass() ]);
        }

        holder[key] = Object.fromEntries(entries);
    }

    /**
     * Reads a structure list into new plain records, by the layout of the item class the member declares, as there is
     * no list to read into. Fields a short record does not hold are left out.
     *
     * @adapted Ordinary authored records use fresh byte primitives without native instance construction.
     * @param {object} holder The record.
     * @param {string} key The member's name.
     * @param {import("#exposure/VarEntry").VarEntry} entry The member's compiled entry.
     * @throws {IRootReaderException} When the records do not fit the layout.
     * @returns {void}
     */
    _ReadStructureRecords(holder, key, entry)
    {
        const numItems = this._ReadValue__Int32();
        const structureSize = this._ReadValue__UInt16();

        const structure = ClassInfoCompile.structureLayout(entry.structClass);
        const { fields, boundaries } = structure;

        const short = structureSize < structure.size && boundaries.includes(structureSize);

        if (numItems < 0 || (structureSize !== structure.size && !short))
        {
            throw new IRootReaderException("Structure is not compatible with data in file");
        }

        const start = this._curData;

        const list = [];
        for (let i = 0; i < numItems; ++i)
        {
            const record = {};
            const base = start + i * structureSize;

            for (let j = 0; j < fields.length; ++j)
            {
                const field = fields[j];
                if (short && boundaries[j] > structureSize) continue;
                this._curData = base + field.offset;
                this._GetPropertyHandler(field.type).call(this, record, field.name, field);
            }

            list.push(record);
        }

        this._curData = start + numItems * structureSize;

        holder[key] = list;
    }

    /**
     * Reads only authored member names and values into a record with no native identity.
     *
     * @adapted BlackReader.cpp:411-440 frames this loop; records have no INotify or IInitialize.
     * @param {object} record The authored record.
     * @param {object} definition Its registered ClassInfo.
     * @param {number} streamEnd End offset in the object-data view.
     * @returns {void}
     */
    _ReadRecordMembers(record, definition, streamEnd)
    {
        while (this._curData < streamEnd)
        {
            this._HandleRecordAttribute(this._ReadString(), record, definition);
        }
    }

    /**
     * Looks up the retained record reader's selected row origins through the fresh common lookup.
     *
     * @adapted Retains the existing allowedOrigins option without changing the native base's table.
     * @delegates IRootReaderBase#_FindEntry
     * @param {string} name Authored member name.
     * @param {object} definition Registered ClassInfo.
     * @returns {object|null} The persisted row, or null.
     */
    _FindEntry(name, definition)
    {
        return IRootReaderBase.prototype._FindEntry.call(this, name, definition, ClassInfo.allowsImposters(this.allowedOrigins));
    }

    /**
     * Selects the used authored-record projection for the row's type.
     *
     * @adapted Records own their storage and references; no native common handler table is copied or exported.
     * @param {number} type The row's VARTYPE.
     * @returns {Function|null} The record handler, or null for an unsupported type.
     */
    _GetPropertyHandler(type)
    {
        switch (type)
        {
            case VARTYPE.LONG: return this._HandlePropertyLong;
            case VARTYPE.ULONG: return this._HandlePropertyULong;
            case VARTYPE.FLOAT: return this._HandlePropertyFloat;
            case VARTYPE.DOUBLE: return this._HandlePropertyDouble;
            case VARTYPE.BOOL: return this._HandlePropertyBool;
            case VARTYPE.IROOT: return this._HandlePropertyIRoot;
            case VARTYPE.IROOTPTR: return this._HandlePropertyIRootPtr;
            case VARTYPE.IROOTWEAKREF: return this._HandlePropertyIRootPtr;
            case VARTYPE.CSTRING: return this._HandlePropertyCString;
            case VARTYPE.REFERENCE: return this._HandlePropertyCString;
            case VARTYPE.INT64: return this._HandlePropertyInt64;
            case VARTYPE.UINT64: return this._HandlePropertyUInt64;
            case VARTYPE.WCSTRING: return this._HandlePropertyWCString;
            case VARTYPE.WREFERENCE: return this._HandlePropertyWCString;
            case VARTYPE.FLOATARRAY: return this._HandlePropertyFloatArray;
            case VARTYPE.STDSTRING: return this._HandlePropertyStdString;
            case VARTYPE.STDWSTRING: return this._HandlePropertyStdWString;
            case VARTYPE.BYTE: return this._HandlePropertyByte;
            case VARTYPE.SHORT: return this._HandlePropertyShort;
            case VARTYPE.SHAREDSTRING: return this._HandlePropertySharedString;
            case VARTYPE.SHAREDSTRINGW: return this._HandlePropertySharedStringW;
            case VARTYPE.STD_VECTOR: return this._ReadRecordArray;
            default: return null;
        }
    }

    /**
     * Reads a wrapped member's authored record, consuming its class name unchecked as the selected Black reader does.
     *
     * @adapted The wrapper is never instantiated. Its own metadata and record handlers project authored fields.
     * @param {object} entry The wrapped member's row.
     * @returns {object} Authored wrapper fields.
     * @throws {IRootReaderException} When a member is invalid.
     */
    _ReadEmbeddedRecord(entry)
    {
        const dataSize = this._ReadValue__UInt32();
        const streamEnd = this._curData + dataSize;
        this._ReadString();
        const definition = ClassInfo.exposeToBlue(entry.wrapped);
        const record = {};
        this._ReadRecordMembers(record, definition, streamEnd);
        return record;
    }

    /**
     * Clears the native reader's state and the retained per-file diagnostic flag.
     *
     * @adapted The flag belongs to the record adapter; native byte cleanup remains in BlackReader.
     * @returns {void}
     */
    _Cleanup()
    {
        super._Cleanup();
        this._loggedNonFinite = false;
    }

    /**
     * Replaces a non-finite authored value, warning once for this file as before.
     *
     * @adapted Preserves the retained record reader's non-finite authoring-value policy.
     * @param {string} memberName Authored member name.
     * @returns {number} Zero.
     */
    _ReplaceNonFinite(memberName)
    {
        if (!this._loggedNonFinite)
        {
            this._loggedNonFinite = true;
            CcpLog.CCP_LOGWARN("%s", `${this._filename || "Object file"}: non-finite number in ${memberName}, read as 0`);
        }
        return 0;
    }

    /**
     * Normalizes newly allocated authored float storage using the retained diagnostic policy.
     *
     * @adapted Records allocate arrays rather than mutating native member storage.
     * @param {number[]} values Authored float storage.
     * @param {number} count Elements to check.
     * @param {string} memberName Authored member name.
     * @returns {void}
     */
    _ReplaceNonFiniteElements(values, count, memberName)
    {
        for (let i = 0; i < count; i++)
        {
            if (!Number.isFinite(values[i])) values[i] = this._ReplaceNonFinite(memberName);
        }
    }

    /**
     * Reads an authored float with retained per-file non-finite normalization.
     *
     * @adapted Fresh byte primitives decode the value; BlueVariable still stores it.
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyFloat(holder, key, entry)
    {
        const value = this._ReadValue__Float();
        this._Store(entry, holder, key, Number.isFinite(value) ? value : this._ReplaceNonFinite(entry.name));
    }

    /**
     * Reads an authored double with retained per-file non-finite normalization.
     *
     * @adapted Fresh byte primitives decode the value; BlueVariable still stores it.
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyDouble(holder, key, entry)
    {
        const value = this._ReadValue__Double();
        this._Store(entry, holder, key, Number.isFinite(value) ? value : this._ReplaceNonFinite(entry.name));
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertyLong
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyLong(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertyLong.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertyULong
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyULong(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertyULong.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertyByte
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyByte(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertyByte.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertyShort
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyShort(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertyShort.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertyBool
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyBool(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertyBool.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertyCString
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyCString(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertyCString.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertyStdString
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyStdString(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertyStdString.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertyStdWString
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyStdWString(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertyStdWString.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertyWCString
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertyWCString(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertyWCString.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertySharedString
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertySharedString(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertySharedString.call(this, holder, key, entry);
    }

    /**
     * Reads scalar record storage through the fresh native common handler.
     *
     * @adapted A record key replaces the native member address; BlueVariable owns conversion.
     * @delegates IRootReaderBase#_HandlePropertySharedStringW
     * @param {object} holder Authored storage.
     * @param {string|number} key Authored key.
     * @param {object} entry Member or structure row.
     * @returns {void}
     */
    _HandlePropertySharedStringW(holder, key, entry)
    {
        return IRootReaderBase.prototype._HandlePropertySharedStringW.call(this, holder, key, entry);
    }
}
