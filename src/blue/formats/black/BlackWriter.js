// Source: blue/src/BlackWriter.h:11-85 (BlackWriter)
// Source: blue/src/BlackWriter.cpp:8-355
// Source: blue/src/BlackWriter_Blue.cpp:8-55 (BLUE_DEFINE, the exposure)
//
// The Black (binary) writer: a header, the narrow and wide string tables, then the objects. Always the Python build, so
// WriteStructureList and PatchStringsInStructureList are ported (BLUE_WITH_PYTHON, BlackWriter.cpp:255-305).
import { IRoot } from "#exposure/IRoot";
import "#exposure/BlueClasses";
import { BeClasses } from "#exposure/registry";
import { ClassInfo } from "#exposure/ClassInfo";
import { meta, type } from "#schema";
import { exposure as be } from "#be";
import { ClassInfoCompile } from "#exposure/ClassInfoCompile";
import { BlueStructureDataType, EDITFLAGS, VARTYPE } from "#consts/blue";
import * as CcpLog from "#logging";
import { IRootWriter } from "../../format/IRootWriter.js";
import "../../io/MemStream.js";

const {
  DT_INT8, DT_INT16, DT_INT32, DT_FLOAT16, DT_FLOAT32, DT_SHAREDSTRING, DT_FLOAT32x4, DT_BOOL8,
  DT_TYPE_MASK, DT_SIZE_OFFSET, DT_SIZE_MASK
} = BlueStructureDataType;

/**
 * `sizeof( BlueSharedString )`: a union of the string's pointer and a `uint64_t`
 * (blueexposure/include/BlueSharedString.h:42-46).
 *
 * @type {number}
 */
const SIZEOF_BLUE_SHARED_STRING = 8;

/**
 * Ours: a narrow string's bytes, its UTF-8, as Python gives Carbon's `const char*` (PyUnicode_AsUTF8).
 *
 * @type {TextEncoder}
 */
const encoder = new TextEncoder();

/**
 * The bytes the scratch views share.
 *
 * @type {ArrayBuffer}
 */
const scratchBuffer = new ArrayBuffer(8);

/**
 * `BlackWriter`: writes a Blue object, and every object it holds, to a stream as a Black file.
 *
 * Carbon: BlackWriter (blue/src/BlackWriter.h:11-85)
 *
 * Its constructor (BlackWriter.cpp:8-11) is empty, so the class declares none.
 *
 * @adapted Carbon writes each value's memory, little-endian on its platforms; here a DataView writes the value's
 *   little-endian bytes. A string is a JavaScript string: its `const char*` is its UTF-8 bytes, and its `wchar_t*`
 *   its UTF-16 code units, as Windows's 16-bit `wchar_t`. A `Be::Result<std::string>` is its message, null on success.
 */
export class BlackWriter extends IRootWriter
{
  /**
   * `m_outputStream`: the stream written to, which WriteObjectToStream and WriteIRoot switch.
   *
   * @type {object|null}
   */
  _outputStream = null;

  /**
   * `m_stringMap`: each string written, to its index in the string table.
   *
   * @type {Map<string, number>}
   */
  _stringMap = new Map();

  /**
   * `m_strings`: the strings written, in table order.
   *
   * @type {string[]}
   */
  _strings = [];

  /**
   * `m_wstringMap`: each wide string written, to its index in the wide string table.
   *
   * @type {Map<string, number>}
   */
  _wstringMap = new Map();

  /**
   * `m_wstrings`: the wide strings written, in table order.
   *
   * @type {string[]}
   */
  _wstrings = [];

  /**
   * `m_referenceMap`: each object written, to its reference index, so a second reference to it is written as its index.
   *
   * @type {Map<object, number>}
   */
  _referenceMap = new Map();

  /**
   * `GetCurrentVersion()`: the version of the Black files written.
   *
   * Carbon: BlackWriter::GetCurrentVersion (blue/src/BlackWriter.cpp:352-355)
   *
   * @implemented
   * @returns {number} 1.
   */
  GetCurrentVersion()
  {
    return 1;
  }

  /**
   * `currentVersion`: the version of the Black files written (MAP_PROPERTY_READONLY over GetCurrentVersion).
   *
   * Carbon: BlackWriter's "currentVersion" property (blue/src/BlackWriter_Blue.cpp:33-38)
   *
   * @implemented
   * @returns {number} 1.
   */
  get currentVersion()
  {
    return this.GetCurrentVersion();
  }

  /**
   * `WriteObjectToStream(root, stream)`: writes the header, the string table, the wide string table, then `root` and
   * what it holds, which were written first to a stream of their own to fill the tables.
   *
   * Carbon: BlackWriter::WriteObjectToStream (blue/src/BlackWriter.cpp:18-114)
   *
   * @adapted the streams Carbon creates are MemStreams from Blue's class factory; the bytes `LockData` gives are its
   *   return value, where Carbon's is written through `data`. A narrow string is written as its UTF-8 bytes, a wide one
   *   as its 16-bit code units: the 2-byte wchar_t of Carbon's Windows build, which EVE's files come from
   * @param {object|null} root The object.
   * @param {object} stream The stream written to (IBlueStream).
   * @returns {null} Success: Carbon's empty `Be::Result<std::string>`.
   */
  WriteObjectToStream(root, stream)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0, uint8array_0 = scratch.uint8array_0;

    // Strings are not cleared at the end so they can retrieved from the writer in Python after
    // writing an object. Clear them here to make sure we only get strings from this object.
    this._strings.length = 0;
    this._wstrings.length = 0;

    const dataStream = BeClasses.CreateInstance("MemStream");

    this._outputStream = dataStream;
    this._WriteIRoot(root);

    // Write regular string table to a separate stream
    const stringTableStream = BeClasses.CreateInstance("MemStream");

    this._outputStream = stringTableStream;

    const stringEntryCount = this._strings.length;
    this._WriteInt16(stringEntryCount);

    for (let it = 0; it < this._strings.length; ++it)
    {
      const s = encoder.encode(this._strings[it]); // alloc: the string's bytes
      const len = s.length;
      this._outputStream.Write(s, len);

      dataview_0.setInt8(0, 0);
      this._outputStream.Write(uint8array_0, 1);
    }

    // Write wide string table to a separate stream
    const wstringTableStream = BeClasses.CreateInstance("MemStream");

    this._outputStream = wstringTableStream;

    const wstringEntryCount = this._wstrings.length;
    this._WriteInt16(wstringEntryCount);

    for (let it = 0; it < this._wstrings.length; ++it)
    {
      // Carbon writes `sizeof( wchar_t )` bytes a character: 2 on Windows, the build EVE's files come from. On a build
      // whose wchar_t is 4 bytes (macOS) it writes 4, which BlackReader reads as 2-byte units
      // (BlackReader.cpp:753-784).
      const s = this._wstrings[it];
      const len = s.length;
      const data = new Uint8Array(2 * len); // alloc: the string's bytes
      const view = new DataView(data.buffer);
      for (let i = 0; i < len; ++i)
      {
        view.setUint16(2 * i, s.charCodeAt(i), true);
      }
      this._outputStream.Write(data, 2 * len);

      dataview_0.setUint16(0, 0, true);
      this._outputStream.Write(uint8array_0, 2);
    }

    // Switch back to the main stream
    this._outputStream = stream;

    const magicValue = 0xb1acf11e;
    this._WriteInt32(magicValue);

    const version = this.GetCurrentVersion();
    this._WriteInt32(version);


    // Dump the regular string table to the main stream
    const stringTableDataSize = stringTableStream.GetSize();
    this._WriteInt32(stringTableDataSize);

    let data = stringTableStream.LockData(stringTableDataSize);
    this._outputStream.Write(data, stringTableDataSize);
    stringTableStream.UnlockData();


    // Dump the wide string table to the main stream
    const wstringTableDataSize = wstringTableStream.GetSize();
    this._WriteInt32(wstringTableDataSize);

    data = wstringTableStream.LockData(wstringTableDataSize);
    this._outputStream.Write(data, wstringTableDataSize);
    wstringTableStream.UnlockData();


    // Dump the data stream to the main stream
    const dataStreamSize = dataStream.GetSize();

    data = dataStream.LockData(dataStreamSize);
    this._outputStream.Write(data, dataStreamSize);
    dataStream.UnlockData();

    // Clear all state so we can reuse the same writer for writing other objects
    this._outputStream = null;
    this._stringMap.clear();
    this._wstringMap.clear();
    this._referenceMap.clear();

    return null;
  }

  /**
   * `GetStrings()`: the strings the last write put in the string table.
   *
   * Carbon: BlackWriter::GetStrings (blue/src/BlackWriter.h:24)
   *
   * @implemented
   * @returns {string[]} A copy, as C++ returns the vector by value.
   */
  GetStrings()
  {
    return this._strings.slice();
  }

  /**
   * `GetWStrings()`: the wide strings the last write put in the wide string table.
   *
   * Carbon: BlackWriter::GetWStrings (blue/src/BlackWriter.h:25)
   *
   * @implemented
   * @returns {string[]} A copy, as C++ returns the vector by value.
   */
  GetWStrings()
  {
    return this._wstrings.slice();
  }

  /**
   * `WriteMemberName(key)`: the name's index in the string table, a uint16.
   *
   * Carbon: BlackWriter::WriteMemberName (blue/src/BlackWriter.cpp:116-120)
   *
   * @implemented
   * @param {string} key The member's name.
   * @returns {void}
   */
  _WriteMemberName(key)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    const ix = this._GetStringIndex(key);
    dataview_0.setUint16(0, ix, true);
    this._outputStream.Write(scratch.uint8array_0, 2);
  }

  /**
   * `WriteInt8(value)`.
   *
   * Carbon: BlackWriter::WriteInt8 (blue/src/BlackWriter.cpp:122-125)
   *
   * @implemented
   * @param {number} value The value (an int8_t).
   * @returns {void}
   */
  _WriteInt8(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    dataview_0.setInt8(0, value);
    this._outputStream.Write(scratch.uint8array_0, 1);
  }

  /**
   * `WriteInt16(value)`.
   *
   * Carbon: BlackWriter::WriteInt16 (blue/src/BlackWriter.cpp:127-130)
   *
   * @implemented
   * @param {number} value The value (an int16_t).
   * @returns {void}
   */
  _WriteInt16(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    dataview_0.setInt16(0, value, true);
    this._outputStream.Write(scratch.uint8array_0, 2);
  }

  /**
   * `WriteInt32(value)`.
   *
   * Carbon: BlackWriter::WriteInt32 (blue/src/BlackWriter.cpp:132-135)
   *
   * @implemented
   * @param {number} value The value (an int32_t).
   * @returns {void}
   */
  _WriteInt32(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    dataview_0.setInt32(0, value, true);
    this._outputStream.Write(scratch.uint8array_0, 4);
  }

  /**
   * `WriteUInt32(value)`.
   *
   * Carbon: BlackWriter::WriteUInt32 (blue/src/BlackWriter.cpp:137-140)
   *
   * @implemented
   * @param {number} value The value (a uint32_t).
   * @returns {void}
   */
  _WriteUInt32(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    dataview_0.setUint32(0, value, true);
    this._outputStream.Write(scratch.uint8array_0, 4);
  }

  /**
   * `WriteInt64(value)`.
   *
   * Carbon: BlackWriter::WriteInt64 (blue/src/BlackWriter.cpp:142-145)
   *
   * @adapted a DataView writes 64 bits from a BigInt, and the member holds a number when it is safe (BlueVariable)
   * @param {number|bigint} value The value (an int64_t).
   * @returns {void}
   */
  _WriteInt64(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    dataview_0.setBigInt64(0, BigInt(value), true);
    this._outputStream.Write(scratch.uint8array_0, 8);
  }

  /**
   * `WriteUInt64(value)`.
   *
   * Carbon: BlackWriter::WriteUInt64 (blue/src/BlackWriter.cpp:147-150)
   *
   * @adapted a DataView writes 64 bits from a BigInt, and the member holds a number when it is safe (BlueVariable)
   * @param {number|bigint} value The value (a uint64_t).
   * @returns {void}
   */
  _WriteUInt64(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    dataview_0.setBigUint64(0, BigInt(value), true);
    this._outputStream.Write(scratch.uint8array_0, 8);
  }

  /**
   * `WriteFloat(value)`.
   *
   * Carbon: BlackWriter::WriteFloat (blue/src/BlackWriter.cpp:152-155)
   *
   * @implemented
   * @param {number} value The value (a float).
   * @returns {void}
   */
  _WriteFloat(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    dataview_0.setFloat32(0, value, true);
    this._outputStream.Write(scratch.uint8array_0, 4);
  }

  /**
   * `WriteFloatArray(values, numValues)`: the floats, one after the other.
   *
   * Carbon: BlackWriter::WriteFloatArray (blue/src/BlackWriter.cpp:157-160)
   *
   * @adapted the floats are copied into bytes through a DataView, where Carbon writes the array's memory
   * @param {ArrayLike<number>} values The floats.
   * @param {number} numValues How many.
   * @returns {void}
   */
  _WriteFloatArray(values, numValues)
  {
    const data = new Uint8Array(4 * numValues); // alloc: the member's bytes
    const view = new DataView(data.buffer);
    for (let i = 0; i < numValues; ++i)
    {
      view.setFloat32(4 * i, values[i], true);
    }
    this._outputStream.Write(data, 4 * numValues);
  }

  /**
   * `WriteFloatMatrix(values, numRows, numColumns)`: the floats, row after row. Not declared by IRootWriter, and
   * nothing calls it.
   *
   * Carbon: BlackWriter::WriteFloatMatrix (blue/src/BlackWriter.cpp:162-165)
   *
   * @adapted the floats are copied into bytes through a DataView, where Carbon writes the matrix's memory
   * @param {ArrayLike<number>} values The floats.
   * @param {number} numRows The number of rows.
   * @param {number} numColumns The number of columns.
   * @returns {void}
   */
  _WriteFloatMatrix(values, numRows, numColumns)
  {
    const data = new Uint8Array(4 * numRows * numColumns); // alloc: the matrix's bytes
    const view = new DataView(data.buffer);
    for (let i = 0; i < numRows * numColumns; ++i)
    {
      view.setFloat32(4 * i, values[i], true);
    }
    this._outputStream.Write(data, 4 * numRows * numColumns);
  }

  /**
   * `WriteDouble(value)`.
   *
   * Carbon: BlackWriter::WriteDouble (blue/src/BlackWriter.cpp:167-170)
   *
   * @implemented
   * @param {number} value The value (a double).
   * @returns {void}
   */
  _WriteDouble(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    dataview_0.setFloat64(0, value, true);
    this._outputStream.Write(scratch.uint8array_0, 8);
  }

  /**
   * `WriteWChar(value)`: the wide string's index in the wide string table, a uint16.
   *
   * Carbon: BlackWriter::WriteWChar (blue/src/BlackWriter.cpp:172-176)
   *
   * @implemented
   * @param {string} value The wide string.
   * @returns {void}
   */
  _WriteWChar(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    const ix = this._GetWStringIndex(value);
    dataview_0.setUint16(0, ix, true);
    this._outputStream.Write(scratch.uint8array_0, 2);
  }

  /**
   * `WriteChar(value)`: the string's index in the string table, a uint16.
   *
   * Carbon: BlackWriter::WriteChar (blue/src/BlackWriter.cpp:178-182)
   *
   * @implemented
   * @param {string} value The string.
   * @returns {void}
   */
  _WriteChar(value)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    const ix = this._GetStringIndex(value);
    dataview_0.setUint16(0, ix, true);
    this._outputStream.Write(scratch.uint8array_0, 2);
  }

  /**
   * `WriteIRoot(const IRoot& instance, IRoot* defaultInstance)`: an object's record: its class name's index, then its
   * members, which are written first to a stream of their own, preceded by their size.
   *
   * Carbon: BlackWriter::WriteIRoot (blue/src/BlackWriter.cpp:184-212)
   *
   * @adapted the stream is a MemStream from Blue's class factory; the class name is its ClassInfo's `classId`, Carbon's
   *   `mClassId->GetName()`
   * @param {object} instance The object.
   * @param {object|null} defaultInstance The object its members are compared with, or null for a new one.
   * @returns {void}
   */
  _WriteIRoot__DefaultInstance(instance, defaultInstance)
  {
    // Object is written out as follows:
    // type name, as an index into the string table
    // size of data for object
    // data for object

    const dataStream = BeClasses.CreateInstance("MemStream");

    const prevStream = this._outputStream;
    this._outputStream = dataStream;

    const info = ClassInfo.exposeToBlue(instance.constructor);
    const typeName = info.replaces ?? info.classId;
    const typeNameIx = this._GetStringIndex(typeName);
    this._WriteInt16(typeNameIx);

    this._WriteMembers(instance, defaultInstance);

    this._outputStream = prevStream;

    const dataStreamSize = dataStream.GetSize();
    this._WriteInt32(dataStreamSize);

    const data = dataStream.LockData(dataStreamSize);
    this._outputStream.Write(data, dataStreamSize);
    dataStream.UnlockData();
  }

  /**
   * `WriteIRoot(const IRoot* instance)`: 0 for null; an object seen before as its reference index; otherwise a new
   * reference index, then the object's record.
   *
   * Carbon: BlackWriter::WriteIRoot (blue/src/BlackWriter.cpp:214-244)
   *
   * @implemented
   * @param {object|null} instance The object, or null.
   * @returns {void}
   */
  _WriteIRoot(instance)
  {
    const scratch = this.constructor.scratch, dataview_0 = scratch.dataview_0;

    if (instance === null)
    {
      const zero = 0;
      dataview_0.setInt32(0, zero, true);
      this._outputStream.Write(scratch.uint8array_0, 4);
      return;
    }

    // Carbon queries IRoot for the object's canonical pointer; a JavaScript object is its own identity.
    const theRawRoot = instance;

    const foundIt = this._referenceMap.get(theRawRoot);
    if (foundIt !== undefined)
    {
      // We've already written this class, use alias.
      const referenceIx = foundIt;
      dataview_0.setInt32(0, referenceIx, true);
      this._outputStream.Write(scratch.uint8array_0, 4);
    }
    else
    {
      // First time we see this object - store it and add it to the reference map
      const referenceIx = this._referenceMap.size + 1;
      this._referenceMap.set(theRawRoot, referenceIx);

      dataview_0.setInt32(0, referenceIx, true);
      this._outputStream.Write(scratch.uint8array_0, 4);

      this._WriteIRoot__DefaultInstance(theRawRoot, null);
    }

  }

  /**
   * Ours: a wrapped math member, written as Carbon writes its embedded wrapper object: the record the wrapper's
   * `writeWrapped` gives, framed as an embedded object of the wrapper class.
   *
   * Modelled on: IRootWriter::WriteMembers's WriteIRoot of the embedded object (blue/src/IRootWriter.cpp:134)
   *
   * @adapted the member holds our storage, so the wrapper gives its record (the wrapper class is
   *   never instantiated)
   * @param {object} entry The wrapped member's row.
   * @param {*} member The member's storage.
   * @param {*} defaultMember The default instance's storage.
   * @returns {void}
   */
  _WriteWrapped(entry, member, defaultMember)
  {
    // The embedded object's own class name, as WriteIRoot writes the class's own.
    const definition = ClassInfo.exposeToBlue(entry.wrapped);
    this._WriteEmbeddedRecord(definition.classId, entry.wrapped.writeWrapped(member, defaultMember, this._skipDefaults),
      definition);
  }

  /**
   * Ours: a wrapped math member's record, written as BlackWriter writes the embedded wrapper object: the class name's
   * index, then each member of the record, its name's index and its value as WriteMembers writes its row's type
   * (IRootWriter.cpp:71-218), all in a stream of their own, preceded by their size.
   *
   * Modelled on: BlackWriter::WriteIRoot (blue/src/BlackWriter.cpp:184-212)
   *
   * @adapted the wrapper class is never instantiated, so its record is written in place of
   *   WriteIRoot of the embedded wrapper; each member is its row's, by exposed name, and its value is what the row's
   *   BlueVariable gives for the record's (`ConvertToCarbon`). The failure log names the class without a
   *   module, which a JavaScript class does not have
   * @param {string} className The wrapper class's registered name.
   * @param {Object<string, number>} record The members to write, by exposed name, in member order.
   * @param {object} definition The wrapper class's ClassInfo.
   * @returns {void}
   */
  _WriteEmbeddedRecord(className, record, definition)
  {
    const dataStream = BeClasses.CreateInstance("MemStream");

    const prevStream = this._outputStream;
    this._outputStream = dataStream;

    const typeNameIx = this._GetStringIndex(className);
    this._WriteInt16(typeNameIx);

    const names = Object.keys(record);
    for (let i = 0; i < names.length; ++i)
    {
      const entry = definition.GetEntry(names[i], EDITFLAGS.PERSIST);
      this._WriteMemberName(entry.name);

      const value = entry.variable.ConvertToCarbon(entry, record[names[i]]);
      let ok = true;
      switch (entry.type)
      {
        case VARTYPE.LONG:
          this._WriteInt32(value);
          break;
        case VARTYPE.ULONG:
          this._WriteUInt32(value);
          break;
        case VARTYPE.BYTE:
        case VARTYPE.BOOL:
          this._WriteInt8(value);
          break;
        case VARTYPE.SHORT:
          this._WriteInt16(value);
          break;
        case VARTYPE.FLOAT:
          this._WriteFloat(value);
          break;
        case VARTYPE.DOUBLE:
          this._WriteDouble(value);
          break;
        case VARTYPE.INT64:
          this._WriteInt64(value);
          break;
        case VARTYPE.UINT64:
          this._WriteUInt64(value);
          break;
        default:
          CcpLog.CCP_LOGERR("Unknown blue type in member %s", entry.name);

          ok = false;
          break;
      }

      if (!ok)
      {
        CcpLog.CCP_LOGERR("Writer writing member '%s' of class %s", entry.name, className);
        this._WriteChar("Error");
        break;
      }
    }

    this._outputStream = prevStream;

    const dataStreamSize = dataStream.GetSize();
    this._WriteInt32(dataStreamSize);

    const data = dataStream.LockData(dataStreamSize);
    this._outputStream.Write(data, dataStreamSize);
    dataStream.UnlockData();
  }

  /**
   * `WriteVectorBegin(size)`: the number of items, an int32.
   *
   * Carbon: BlackWriter::WriteVectorBegin (blue/src/BlackWriter.cpp:246-249)
   *
   * @implemented
   * @param {number} size The number of items.
   * @returns {void}
   */
  _WriteVectorBegin(size)
  {
    this._WriteInt32(size);
  }

  /**
   * `WriteVectorEnd(size)`: nothing.
   *
   * Carbon: BlackWriter::WriteVectorEnd (blue/src/BlackWriter.cpp:251-253)
   *
   * @implemented
   * @param {number} size The number of items.
   * @returns {void}
   */
  _WriteVectorEnd(size)
  {
  }

  /**
   * `PatchStringsInStructureList(structureList, listData)`: puts, in place of each shared string of the records'
   * bytes, its index in the string table, a uint16 at the start of the string's zeroed 8 bytes; member by member, then
   * record by record, then component by component.
   *
   * Carbon: BlackWriter::PatchStringsInStructureList (blue/src/BlackWriter.cpp:257-284)
   *
   * @adapted the string is the record's member as its layout field's BlueVariable gives it (`ConvertToCarbon`), where
   *   Carbon reads it from the bytes copied (`src->c_str()`), which here hold no pointer. The layout
   *   (ClassInfoCompile.structureLayout) is the item class's, field for field the list's definition, from which both
   *   lists take it. The definition's length ends the walk, where Carbon stops at the record with no name.
   * @param {object} structureList The list (IBlueStructureList).
   * @param {Uint8Array} listData The records' bytes.
   * @returns {void}
   */
  _PatchStringsInStructureList(structureList, listData)
  {
    // Patch all shared string (Be::DT_SHAREDSTRING) occurences in the list
    // data with indexes into file's string table.
    const view = new DataView(listData.buffer, listData.byteOffset, listData.byteLength); // alloc: the records' bytes
    const fields = ClassInfoCompile.structureLayout(structureList.GetAt(0).constructor).fields;
    const memberDef = structureList.GetStructureDefinition();
    for (let m = 0; m < memberDef.length; ++m)
    {
      const type = memberDef[m].dataType & DT_TYPE_MASK;
      if (type === DT_SHAREDSTRING)
      {
        const size = ((memberDef[m].dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
        const field = fields[m];
        for (let i = 0; i < structureList.GetSize(); ++i)
        {
          const item = structureList.GetAt(i);
          const holder = field.index < 0 ? item : item[field.key];
          const slot = field.index < 0 ? field.key : field.index;
          const member = field.variable.ConvertToCarbon(field, holder[slot]);
          for (let j = 0; j < size; ++j)
          {
            const stringAddress =
              structureList.GetStructureSize() * i + memberDef[m].offset + SIZEOF_BLUE_SHARED_STRING * j;
            const src = size > 1 ? member[j] : member;
            const ix = this._GetStringIndex(src);
            // clear memory used by the string so that we don't get garbage in the file
            listData.fill(0, stringAddress, stringAddress + SIZEOF_BLUE_SHARED_STRING);
            view.setUint16(stringAddress, ix, true);
          }
        }
      }
    }
  }

  /**
   * `WriteStructureList(structureList)` (BLUE_WITH_PYTHON): the number of records, an int32, the record size, an
   * int16, then the records' bytes, each shared string patched to its index.
   *
   * Carbon: BlackWriter::WriteStructureList (blue/src/BlackWriter.cpp:286-304)
   *
   * @adapted a record is an item-class instance, so its bytes are laid out from its members, each as its layout
   *   field's BlueVariable gives it (CopyStructures), where Carbon copies the records' memory; bytes no member covers
   *   are zero, where Carbon copies what its memory holds
   * @param {object} structureList The list (IBlueStructureList).
   * @returns {void}
   */
  _WriteStructureList(structureList)
  {
    // We don't bother with writing the structure definition, just write out
    // the structure size so we can ensure we don't write out of bounds when
    // reading it back in.

    this._WriteInt32(structureList.GetSize());
    this._WriteInt16(structureList.GetStructureSize());

    const dataSize = structureList.GetSize() * structureList.GetStructureSize();
    if (dataSize !== 0)
    {
      const data = new Uint8Array(dataSize); // alloc: the records' bytes
      CopyStructures(structureList, data);
      this._PatchStringsInStructureList(structureList, data);

      this._outputStream.Write(data, dataSize);
    }
  }

  /**
   * `WriteBinaryBlock(cPersist, propertyName)`: the member's name, the number of bytes its ICustomPersist gives, an
   * int32, then the bytes.
   *
   * Carbon: BlackWriter::WriteBinaryBlock (blue/src/BlackWriter.cpp:307-316)
   *
   * @adapted the buffer is GetWriteBufferAndSize's return value, its length the size, where Carbon's are written
   *   through `buffer` and `bufferSize`
   * @param {object} cPersist The object's ICustomPersist.
   * @param {string} propertyName The member's name.
   * @returns {void}
   */
  _WriteBinaryBlock(cPersist, propertyName)
  {
    const buffer = cPersist.GetWriteBufferAndSize(propertyName);
    const bufferSize = buffer.byteLength;
    this._WriteMemberName(propertyName);
    this._WriteInt32(bufferSize);
    this._outputStream.Write(buffer, bufferSize);
    cPersist.ReleaseWriteBuffer(buffer);
  }

  /**
   * `GetStringIndex(s)`: the string's index in the string table, adding it the first time.
   *
   * Carbon: BlackWriter::GetStringIndex (blue/src/BlackWriter.cpp:318-333)
   *
   * Bug (BlackWriter.cpp:37, 327; Carbon known defect CE-267): the index is cast to 16 bits and the table's count
   * to `int16_t` without a check: from 65536 strings the count wraps and BlackReader refuses the table
   * (BlackReader.cpp:706-726), and from the 65537th the indices repeat.
   *
   * @adapted a JavaScript string can hold a NUL, and the `const char*` Carbon takes ends at its first, so the string
   *   is cut there
   * @param {string} s The string.
   * @returns {number} The index (a uint16_t).
   */
  _GetStringIndex(s)
  {
    const end = s.indexOf("\0");
    if (end !== -1)
    {
      s = s.substring(0, end);
    }

    const foundIt = this._stringMap.get(s);
    if (foundIt !== undefined)
    {
      return foundIt;
    }

    // First time we see this string - add it
    const ix = this._stringMap.size & 0xffff;
    this._stringMap.set(s, ix);

    this._strings.push(s);

    return ix;
  }

  /**
   * `GetWStringIndex(s)`: the wide string's index in the wide string table, adding it the first time.
   *
   * Carbon: BlackWriter::GetWStringIndex (blue/src/BlackWriter.cpp:335-350)
   *
   * Bug (BlackWriter.cpp:56, 344; Carbon known defect CE-267): as GetStringIndex's, for the wide string table.
   *
   * @adapted a JavaScript string can hold a NUL, and the `const wchar_t*` Carbon takes ends at its first, so the
   *   string is cut there
   * @param {string} s The wide string.
   * @returns {number} The index (a uint16_t).
   */
  _GetWStringIndex(s)
  {
    const end = s.indexOf("\0");
    if (end !== -1)
    {
      s = s.substring(0, end);
    }

    const foundIt = this._wstringMap.get(s);
    if (foundIt !== undefined)
    {
      return foundIt;
    }

    // First time we see this string - add it
    const ix = this._wstringMap.size & 0xffff;
    this._wstringMap.set(s, ix);

    this._wstrings.push(s);

    return ix;
  }

  /**
   * Ours: the bytes of one value, which a method writes and then hands to the stream. `dataview_0` and
   * `uint8array_0` view the same 8 bytes.
   *
   * @type {{dataview_0: DataView, uint8array_0: Uint8Array}}
   */
  static scratch = {
    dataview_0: new DataView(scratchBuffer),
    uint8array_0: new Uint8Array(scratchBuffer)
  };
}

meta.decorateField(BlackWriter, "currentVersion", type.uint32);
be.define({
  name: "BlackWriter",
  inherit: [ IRootWriter ],
  interfaces: [ BlackWriter ],
  members: [
    [ be.METHOD, "WriteObjectToStream", be.WRAP ],
    [ be.METHOD, "WriteObjectToFile", be.WRAP ],
    [ be.PROP_RO, "currentVersion" ],
    [ be.METHOD, "GetStrings", be.WRAP ],
    [ be.METHOD, "GetWStrings", be.WRAP ]
  ],
})(BlackWriter);

/**
 * Ours: `memcpy( data.get(), structureList->GetAt( 0 ), dataSize )` (BlackWriter.cpp:299): each record's members laid
 * out at their offsets, by their data types, little-endian. A member's value is what its field of the item class's
 * layout (ClassInfoCompile.structureLayout, field for field the list's definition) gives through its BlueVariable, in
 * native form: of one component the value, of more an array of them; a FLOAT32x4 component is four floats of the
 * array. A shared string is left zero for PatchStringsInStructureList, which writes its index where Carbon's copy holds
 * its pointer.
 *
 * @param {object} structureList The list (IBlueStructureList), with at least one record.
 * @param {Uint8Array} data The bytes, `GetSize() * GetStructureSize()` of them.
 * @returns {void}
 */
function CopyStructures(structureList, data)
{
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength); // alloc: the records' bytes
  const fields = ClassInfoCompile.structureLayout(structureList.GetAt(0).constructor).fields;
  const sd = structureList.GetStructureDefinition();
  const structureSize = structureList.GetStructureSize();
  for (let i = 0; i < structureList.GetSize(); ++i)
  {
    const item = structureList.GetAt(i);
    for (let m = 0; m < sd.length; ++m)
    {
      const type = sd[m].dataType & DT_TYPE_MASK;
      const size = ((sd[m].dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
      const field = fields[m];
      const holder = field.index < 0 ? item : item[field.key];
      const slot = field.index < 0 ? field.key : field.index;
      const member = field.variable.ConvertToCarbon(field, holder[slot]);
      const address = structureSize * i + sd[m].offset;
      for (let j = 0; j < size; ++j)
      {
        switch (type)
        {
          case DT_INT8:
          case DT_BOOL8:
            view.setInt8(address + j, size > 1 ? member[j] : member);
            break;
          case DT_INT16:
          case DT_FLOAT16:
            view.setInt16(address + 2 * j, size > 1 ? member[j] : member, true);
            break;
          case DT_INT32:
            view.setInt32(address + 4 * j, size > 1 ? member[j] : member, true);
            break;
          case DT_FLOAT32:
            view.setFloat32(address + 4 * j, size > 1 ? member[j] : member, true);
            break;
          case DT_FLOAT32x4:
            for (let k = 0; k < 4; ++k)
            {
              view.setFloat32(address + 16 * j + 4 * k, member[4 * j + k], true);
            }
            break;
          case DT_SHAREDSTRING:
            break;
        }
      }
    }
  }
}
