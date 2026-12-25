// Source: blue/src/BlackReader.h:17-160 (BlackReader)
// Source: blue/src/BlackReader.cpp:1-879
// Source: blue/src/BlackReader_Blue.cpp:8-45 (BLUE_DEFINE, the exposure)
//
// Carbon's reader of Black files, the binary format: a header, a string table, a wide string table, then the objects.
import { IBlueObjectBuilder } from "../../interfaces/IBlueObjectBuilder.js";
import { ICacheable } from "../../interfaces/ICacheable.js";
import { IBlueObjectProxy } from "../../interfaces/IBlueObjectProxy.js";
import { BlueResFileSystemForm } from "../../interfaces/IBlueResFileSystem.js";
import { IRootReader } from "../../format/IRootReader.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { BlueClasses } from "#exposure/BlueClasses";
import { blue } from "../../blue.js";
import { BeClasses } from "#exposure/registry";
import { ClassInfo } from "#exposure/ClassInfo";
import { ClassInfoCompile } from "#exposure/ClassInfoCompile";
import { exposure as be } from "#be";
import { BLUELISTEVENT, VARTYPE, BlueStructureDataType } from "#consts/blue";
import { IRootReaderBase } from "../../format/IRootReaderBase.js";
import { IRootReaderException } from "../../format/IRootReaderException.js";
import { InvalidAttributeException } from "../../format/InvalidAttributeException.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { BlueStatistics } from "../../services/BlueStatistics.js";
import { BeTimer } from "#exposure/BeTimer";
import * as CcpLog from "#logging";

const BEQI_SILENT = BlueClasses.BLUEQIOPT.BEQI_SILENT;

const {
  DT_INT8, DT_INT16, DT_INT32, DT_FLOAT16, DT_FLOAT32, DT_SHAREDSTRING, DT_FLOAT32x4, DT_BOOL8,
  DT_TYPE_MASK, DT_UNSIGNED_BIT, DT_SIZE_OFFSET, DT_SIZE_MASK
} = BlueStructureDataType;

/**
 * Ours: a narrow string's bytes as text. Carbon keeps them as `char`s, which Python's exposure reads as UTF-8; a BOM is
 * kept as a character, as Carbon keeps the bytes, and an invalid sequence reads as U+FFFD, so it is not written back
 * as its bytes (BlackWriter writes U+FFFD's three).
 *
 * @type {TextDecoder}
 */
const UTF8 = new TextDecoder("utf-8", { ignoreBOM: true });

/**
 * Ours: the size in bytes of one component of each `Be::BlueStructureDataType` (IBlueStructureList.h:17-24), by
 * `DT_TYPE_MASK`; a shared string is `sizeof( BlueSharedString )`, its pointer and padding (BlueSharedString.h:42-46).
 *
 * @type {number[]}
 */
const COMPONENT_SIZE = [];
COMPONENT_SIZE[DT_INT8] = 1;
COMPONENT_SIZE[DT_INT16] = 2;
COMPONENT_SIZE[DT_INT32] = 4;
COMPONENT_SIZE[DT_FLOAT16] = 2;
COMPONENT_SIZE[DT_FLOAT32] = 4;
COMPONENT_SIZE[DT_SHAREDSTRING] = 8;
COMPONENT_SIZE[DT_FLOAT32x4] = 16;
COMPONENT_SIZE[DT_BOOL8] = 1;

/**
 * `BlackReader`: constructs Blue objects from Black files, and builds the objects proxies stand for, later, from the
 * file it read.
 *
 * Carbon: BlackReader (blue/src/BlackReader.h:17-160)
 *
 * @adapted the loader holds the whole file, so a stream is the file's bytes (a Uint8Array), read in place: the string
 *   tables and the data (`m_stringData`, `m_wstringData`, `m_data`) are views of them where Carbon copies each from
 *   an IBlueStream, and the stream's position is `_streamPosition`. Values are little-endian, as Carbon's memory. A
 *   value read goes to the member's BlueVariable (the base's handlers), and so does each member of a structure record,
 *   through its item class's layout field (ReadStructureList). There are no tasklets: a CreateObjectWithYield build
 *   is a generator, which yields where the `CCP_STACKLESS` code yields its tasklet. Each
 *   BLUE_STATS_ZONE is a `TelemetryZone` (User Timing), named by MSVC's `__FUNCTION__`.
 */
export class BlackReader extends IBlueObjectBuilder
{
  /**
   * `YR_YIELD_BEHAVIOR`: whether `CreateObjectHelper` may yield the tasklet.
   *
   * Carbon: BlackReader::YR_YIELD_BEHAVIOR (blue/src/BlackReader.h:58)
   */
  static YR_YIELD_BEHAVIOR = {
    YR_DONT_ALLOW_YIELD: 0,
    YR_ALLOW_YIELD: 1
  };

  /**
   * `m_filename`: the file read, for messages (BlackReader.h:103).
   *
   * @type {string}
   */
  _filename = "";

  /**
   * `m_errorMessage`: the last error (BlackReader.h:106).
   *
   * @type {string}
   */
  _errorMessage = "";

  /**
   * `m_doInitialize`: whether objects read are initialized (BlackReader.h:109).
   *
   * @type {boolean}
   */
  _doInitialize = true;

  /**
   * `m_timeSlice`: the most CreateObjectWithYield runs before yielding, in seconds (BlackReader.h:112).
   *
   * @type {number}
   */
  _timeSlice = 0.005;

  /**
   * `m_strings`: the string table (BlackReader.h:115).
   *
   * @type {string[]}
   */
  _strings = [];

  /**
   * `m_stringData`: the string table's bytes (BlackReader.h:118), a view of the file's, or null.
   *
   * @type {Uint8Array|null}
   */
  _stringData = null;

  /**
   * `m_stringDataSize` (BlackReader.h:121).
   *
   * @type {number}
   */
  _stringDataSize = 0;

  /**
   * `m_wstrings`: the wide string table (BlackReader.h:124).
   *
   * @type {string[]}
   */
  _wstrings = [];

  /**
   * `m_wstringData`: the wide string table's bytes (BlackReader.h:127), a view of the file's, or null.
   *
   * @type {Uint8Array|null}
   */
  _wstringData = null;

  /**
   * `m_wstringDataSize` (BlackReader.h:130).
   *
   * @type {number}
   */
  _wstringDataSize = 0;

  /**
   * `m_data`: the objects' bytes (BlackReader.h:133), a view of the file's after the string tables, or null.
   *
   * @type {DataView|null}
   */
  _data = null;

  /**
   * `m_dataSize` (BlackReader.h:136).
   *
   * @type {number}
   */
  _dataSize = 0;

  /**
   * `m_curData`: the read position (BlackReader.h:139), an offset in `_data`; Carbon's null pointer is 0.
   *
   * @type {number}
   */
  _curData = 0;

  /**
   * `m_objectMarkers`: where each object a builder can create starts (BlackReader.h:142), offsets in `_data`.
   *
   * @type {number[]}
   */
  _objectMarkers = [];

  /**
   * `m_referenceMap`: the objects read so far, by reference index, for instancing (BlackReader.h:144-148); null for a
   * proxied object.
   *
   * @type {Map<number, object|null>}
   */
  _referenceMap = new Map();

  /**
   * `m_allowYield`: whether the build running may yield (BlackReader.h:152); true while a CreateObjectWithYield build
   * is under way, which another build waits for.
   *
   * @type {boolean}
   */
  _allowYield = false;

  /**
   * `m_timeSinceYield`: the time since the build last yielded (BlackReader.h:155).
   *
   * @type {BeTimer}
   */
  _timeSinceYield = new BeTimer();

  /**
   * Ours: the position in the stream being read, which Carbon's IBlueStream keeps itself.
   *
   * @type {number}
   */
  _streamPosition = 0;

  /**
   * Frees the tables and the data.
   *
   * Carbon: ~BlackReader (blue/src/BlackReader.cpp:39-42).
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this._Cleanup();
  }

  /**
   * `IsHeaderValid(stream)`: whether the stream starts with Black's magic value and version 1; it cleans up when not.
   *
   * Carbon: BlackReader::IsHeaderValid (blue/src/BlackReader.cpp:44-76)
   *
   * @adapted the stream is the file's bytes, read from their start (`_streamPosition`), as a stream is given at its start
   * @param {Uint8Array} stream The file.
   * @returns {boolean} Whether the header is valid.
   */
  IsHeaderValid(stream)
  {
    this._streamPosition = 0;

    const magicValue = this._ReadValueFromStream__Int32(stream);
    if (magicValue === null)
    {
      this._Cleanup();
      return false;
    }

    // C++ compares the int32_t with the unsigned literal as unsigned.
    if ((magicValue >>> 0) !== 0xb1acf11e)
    {
      this._Cleanup();
      return false;
    }

    const version = this._ReadValueFromStream__Int32(stream);
    if (version === null)
    {
      this._Cleanup();
      return false;
    }

    if (version !== 1)
    {
      // Note - keep the PyGetVersionsSupported up to date if this version
      // changes, or newer versions are added.
      this._Cleanup();
      return false;
    }

    return true;
  }

  /**
   * `ReadFromStream(stream)`: reads the file and creates its root object.
   *
   * Carbon: BlackReader::ReadFromStream (blue/src/BlackReader.cpp:78-88)
   *
   * @implemented
   * @param {Uint8Array} stream The file.
   * @returns {object|null} The root object, or null; GetErrorMessage then says why, when it was an error.
   */
  ReadFromStream(stream)
  {
    this._Cleanup();

    if (!this.ReadForCachingFromStream(stream))
    {
      return null;
    }

    return this.CreateObject(0, null);
  }

  /**
   * `ReadForCachingFromStream(stream)`: reads the header and the string tables and keeps the objects' bytes, from which
   * CreateObject builds objects later.
   *
   * Carbon: BlackReader::ReadForCachingFromStream (blue/src/BlackReader.cpp:90-129)
   *
   * Bug (BlackReader.cpp:90-129; Carbon known defect CE-273): it does not clean up first, so a second read on the
   * same reader leaks the first file's data and keeps its marker 0, from which `CreateObject( 0 )` reads the first
   * file's bytes against the second file's tables. Not reproduced: Carbon's bounds check (:146) then compares a
   * pointer into the first buffer with the second's end, so whether it reads or throws depends on where the allocator
   * put the two, which JavaScript has no form for. Here a marker is an offset in `_data`, so it reads the second file.
   *
   * @adapted the objects' bytes are the stream's own, in place (`m_data`); JavaScript catches every error, and testing
   *   its class is C++'s catch of IRootReaderException
   * @param {Uint8Array} stream The file.
   * @returns {boolean} Whether the file was read.
   */
  ReadForCachingFromStream(stream)
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:92).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadForCachingFromStream");

    try
    {
      this._errorMessage = "";

      try
      {
        if (!this.IsHeaderValid(stream))
        {
          this._Cleanup();
          throw new IRootReaderException("Invalid file");
        }

        if (!this._FillStringTable(stream))
        {
          this._Cleanup();
          throw new IRootReaderException("String table is invalid");
        }

        if (!this._FillWStringTable(stream))
        {
          this._Cleanup();
          throw new IRootReaderException("Wide string table is invalid");
        }

        this._dataSize = stream.length - this._streamPosition;
        const data = this._StreamRead(stream, this._dataSize);
        this._data = new DataView(data.buffer, data.byteOffset, data.byteLength);

        this._objectMarkers.push(0);

        return true;
      }
      catch (e)
      {
        if (!(e instanceof IRootReaderException)) throw e;
        this._errorMessage = e.message;
        return false;
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadValueFromStream<int32_t>(stream, value)`: an int32_t from the stream.
   *
   * Carbon: BlackReader::ReadValueFromStream (blue/src/BlackReader.cpp:131-140)
   *
   * @adapted JavaScript has no templates, so each T Carbon reads has its overload; the value is the return value in
   *   place of Carbon's output reference, and null is Carbon's false
   * @param {Uint8Array} stream The file.
   * @returns {number|null} The value, or null when fewer than 4 bytes are left.
   */
  _ReadValueFromStream__Int32(stream)
  {
    const value = this._StreamRead(stream, 4);
    if (value.length === 4)
    {
      return new DataView(value.buffer, value.byteOffset, 4).getInt32(0, true);
    }

    return null;
  }

  /**
   * `ReadValueFromStream<uint32_t>(stream, value)`: a uint32_t from the stream.
   *
   * Carbon: BlackReader::ReadValueFromStream (blue/src/BlackReader.cpp:131-140)
   *
   * @adapted JavaScript has no templates, so each T Carbon reads has its overload; the value is the return value in
   *   place of Carbon's output reference, and null is Carbon's false
   * @param {Uint8Array} stream The file.
   * @returns {number|null} The value, or null when fewer than 4 bytes are left.
   */
  _ReadValueFromStream__UInt32(stream)
  {
    const value = this._StreamRead(stream, 4);
    if (value.length === 4)
    {
      return new DataView(value.buffer, value.byteOffset, 4).getUint32(0, true);
    }

    return null;
  }

  /**
   * `ReadValueFromStream<uint16_t>(stream, value)`: a uint16_t from the stream.
   *
   * Carbon: BlackReader::ReadValueFromStream (blue/src/BlackReader.cpp:131-140)
   *
   * @adapted JavaScript has no templates, so each T Carbon reads has its overload; the value is the return value in
   *   place of Carbon's output reference, and null is Carbon's false
   * @param {Uint8Array} stream The file.
   * @returns {number|null} The value, or null when fewer than 2 bytes are left.
   */
  _ReadValueFromStream__UInt16(stream)
  {
    const value = this._StreamRead(stream, 2);
    if (value.length === 2)
    {
      return new DataView(value.buffer, value.byteOffset, 2).getUint16(0, true);
    }

    return null;
  }

  /**
   * Ours: Carbon's `stream->Read( dest, count )` on the file's bytes: the next `count` bytes, fewer at the end, as a
   * view, and the position past them, as a stream reads (MemStream::Read, BlueMemStream.cpp:110-126).
   *
   * @param {Uint8Array} stream The file.
   * @param {number} count The number of bytes.
   * @returns {Uint8Array} The bytes read, in place.
   */
  _StreamRead(stream, count)
  {
    const bytes = stream.subarray(this._streamPosition, this._streamPosition + count);
    this._streamPosition += bytes.length;
    return bytes;
  }

  /**
   * `ReadValueImpl<T>(value)`: checks that `sizeof( T )` bytes are left, and moves past them.
   *
   * Carbon: BlackReader::ReadValueImpl (blue/src/BlackReader.cpp:142-152)
   *
   * @adapted JavaScript has no templates, so T is its size; the offset of its bytes in `_data` is the return value,
   *   which each ReadValue decodes as its type, where Carbon copies them into the output reference
   * @param {number} toCopy `sizeof( T )`.
   * @returns {number} The offset of the value's bytes in `_data`.
   * @throws {IRootReaderException} When fewer bytes are left.
   */
  _ReadValueImpl(toCopy)
  {
    if (this._curData + toCopy > this._dataSize)
    {
      throw new IRootReaderException("Reading out of bounds");
    }
    const at = this._curData;
    this._curData += toCopy;
    return at;
  }

  /**
   * `ReadValue(int64_t& dst)`.
   *
   * Carbon: BlackReader::ReadValue (blue/src/BlackReader.cpp:154-157)
   *
   * @adapted the value is the return value in place of Carbon's output reference, a bigint, JavaScript's 64-bit integer
   * @returns {bigint} The value.
   */
  _ReadValue__Int64()
  {
    return this._data.getBigInt64(this._ReadValueImpl(8), true);
  }

  /**
   * `ReadValue(uint64_t& dst)`.
   *
   * Carbon: BlackReader::ReadValue (blue/src/BlackReader.cpp:159-162)
   *
   * @adapted the value is the return value in place of Carbon's output reference, a bigint, JavaScript's 64-bit integer
   * @returns {bigint} The value.
   */
  _ReadValue__UInt64()
  {
    return this._data.getBigUint64(this._ReadValueImpl(8), true);
  }

  /**
   * `ReadValue(int32_t& dst)`.
   *
   * Carbon: BlackReader::ReadValue (blue/src/BlackReader.cpp:164-167)
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {number} The value.
   */
  _ReadValue__Int32()
  {
    return this._data.getInt32(this._ReadValueImpl(4), true);
  }

  /**
   * `ReadValue(uint32_t& dst)`.
   *
   * Carbon: BlackReader::ReadValue (blue/src/BlackReader.cpp:169-172)
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {number} The value.
   */
  _ReadValue__UInt32()
  {
    return this._data.getUint32(this._ReadValueImpl(4), true);
  }

  /**
   * `ReadValue(uint16_t& dst)`.
   *
   * Carbon: BlackReader::ReadValue (blue/src/BlackReader.cpp:174-177)
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {number} The value.
   */
  _ReadValue__UInt16()
  {
    return this._data.getUint16(this._ReadValueImpl(2), true);
  }

  /**
   * `ReadValue(uint8_t& dst)`.
   *
   * Carbon: BlackReader::ReadValue (blue/src/BlackReader.cpp:179-182)
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {number} The value.
   */
  _ReadValue__UInt8()
  {
    return this._data.getUint8(this._ReadValueImpl(1));
  }

  /**
   * `ReadValue(bool& dst)`: a byte, which C++ copies into the bool.
   *
   * Carbon: BlackReader::ReadValue (blue/src/BlackReader.cpp:184-187)
   *
   * @adapted the value is the return value in place of Carbon's output reference; a byte other than 0 is true
   * @returns {boolean} The value.
   */
  _ReadValue__Bool()
  {
    return this._data.getUint8(this._ReadValueImpl(1)) !== 0;
  }

  /**
   * `ReadValue(float& dst)`.
   *
   * Carbon: BlackReader::ReadValue (blue/src/BlackReader.cpp:189-192)
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {number} The value.
   */
  _ReadValue__Float()
  {
    return this._data.getFloat32(this._ReadValueImpl(4), true);
  }

  /**
   * `ReadValue(double& dst)`.
   *
   * Carbon: BlackReader::ReadValue (blue/src/BlackReader.cpp:194-197)
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {number} The value.
   */
  _ReadValue__Double()
  {
    return this._data.getFloat64(this._ReadValueImpl(8), true);
  }

  /**
   * `CreateObjectWithYield(objectMarker, callingProxy)`: creates the object at the marker, yielding each time the
   * time slice is spent.
   *
   * Carbon: BlackReader::CreateObjectWithYield (blue/src/BlackReader.cpp:199-202)
   *
   * @adapted JavaScript has no stackful coroutines: returns the build as a generator, which yields where Carbon yields
   *   its tasklet, and which the caller resumes until it is done
   * @param {number} objectMarker The marker: 0 for the root object, or the one a proxy was given.
   * @param {object|null} callingProxy The proxy asking, or null.
   * @returns {Generator<boolean|undefined, object|null>} The build, which yields true while it waits for another; its
   *   value is the object, or null, when GetErrorMessage says why if it was an error.
   */
  CreateObjectWithYield(objectMarker, callingProxy)
  {
    return this._CreateObjectHelper(objectMarker, callingProxy, BlackReader.YR_YIELD_BEHAVIOR.YR_ALLOW_YIELD);
  }

  /**
   * `CreateObject(objectMarker, callingProxy)`: creates the object at the marker.
   *
   * Carbon: BlackReader::CreateObject (blue/src/BlackReader.cpp:204-207)
   *
   * @implemented
   * @param {number} objectMarker The marker: 0 for the root object, or the one a proxy was given.
   * @param {object|null} callingProxy The proxy asking, or null.
   * @returns {object|null} The object, or null; GetErrorMessage then says why, when it was an error.
   */
  CreateObject(objectMarker, callingProxy)
  {
    // A build that may not yield never does, so its first step is the whole of it.
    return this._CreateObjectHelper(objectMarker, callingProxy, BlackReader.YR_YIELD_BEHAVIOR.YR_DONT_ALLOW_YIELD).next().value;
  }

  /**
   * `CreateObjectHelper(objectMarker, callingProxy, yieldBehavior)`: reads the object at the marker; an error is
   * kept, and the object is null. While a build that may yield is under way, another that may yield waits for it to
   * end, and one that may not gets null, logged unless a proxy asked, as a proxy asks again (:236-275).
   *
   * Carbon: BlackReader::CreateObjectHelper (blue/src/BlackReader.cpp:209-306)
   *
   * @adapted JavaScript has no stackful coroutines: a generator, which yields where Carbon's tasklet does, and whose
   *   caller stands in for the tasklet: a build allowed to yield can (`PyOS->CanYield`, :232), none is killed
   *   (TaskletKilledException, :293-297), and Carbon's check that a tasklet is not waiting for its own build (:258-262)
   *   is not ported: a LoadObject made during a build queues a build of its own, which waits for this one, so an object
   *   whose Initialize loads its own file builds again after each build without end, where Carbon logs that the object
   *   references itself and returns null. The reference map and `_allowYield` are cleared on every way out, as
   *   Carbon clears them after its catches (:299-304). JavaScript catches every error, and testing its class is C++'s
   *   catch of IRootReaderException
   * @param {number} objectMarker The marker.
   * @param {object|null} callingProxy The proxy asking, or null.
   * @param {number} yieldBehavior A `BlackReader.YR_YIELD_BEHAVIOR`.
   * @returns {Generator<boolean|undefined, object|null>} The build, which yields true while it waits for another; its
   *   value is the object, or null.
   */
  *_CreateObjectHelper(objectMarker, callingProxy, yieldBehavior)
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:211).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::CreateObjectHelper");

    try
    {
      // CCP_ASSERT( objectMarker < m_objectMarkers.size() ) is compiled out of the release build.

      this._errorMessage = "";

      const taskletCanYield = yieldBehavior === BlackReader.YR_YIELD_BEHAVIOR.YR_ALLOW_YIELD;

      if (this._allowYield)
      {
        // If m_allowYield is true and we get to this point it's because
        // another tasklet is calling CreateObject for the same .black file.
        // We have to yield until the first one is done. If the new caller
        // can't block, we're in trouble.
        if (!taskletCanYield)
        {
          if (callingProxy === null)
          {
            // If this CreateObject request comes from a proxy object we silently
            // return NULL and rely on it to try again.
            CcpLog.CCP_LOGERR("Trying to create an object from '%S' on a non-yielding"
              + "tasklet while another tasklet is still creating an object from it.", this._filename);
          }
          return null;
        }

        // A waiting build yields true, so the queue resuming it can tell it from a build under way.
        while (this._allowYield)
        {
          yield true;
        }
      }

      this._allowYield = taskletCanYield;
      this._timeSinceYield.Reset();

      this._curData = this._objectMarkers[objectMarker];

      let ret = null;

      try
      {
        ret = yield* this._ReadIRootClass();
      }
      catch (exc)
      {
        if (!(exc instanceof IRootReaderException)) throw exc;
        this._errorMessage = exc.message;
        ret = null;
      }
      finally
      {
        this._referenceMap.clear();
        this._allowYield = false;
      }

      return ret;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadIRootClass()`: the object the file holds next: null, one read before, or a new one of the class it names,
   * created through Blue's class factory, read, and initialized. A proxy's object is not read: the proxy is given
   * this reader and a marker, to build it later.
   *
   * Carbon: BlackReader::ReadIRootClass (blue/src/BlackReader.cpp:308-409)
   *
   * @adapted `BlueCastPtr` is `QueryInterface` with BEQI_SILENT (BlueSmartPtr.h:278-288); the reference map's key is an
   *   int (BlackReader.h:148), so a proxied object's unsigned index is converted to one
   * @adapted JavaScript has no stackful coroutines: a generator, so its members can yield the build
   * @returns {Generator<undefined, object|null>} The read; its value is the object, or null.
   * @throws {IRootReaderException} When the class cannot be created, a proxy holds another member than its object, or
   *   the bytes do not read.
   */
  *_ReadIRootClass()
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:310).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadIRootClass");

    try
    {
      const referenceIx = this._ReadValue__Int32();

      if (referenceIx === 0)
      {
        // Object is a nullptr - this can happen if the default value is non-null
        // but the saved object had it explicitly nulled out.
        return null;
      }

      const foundIt = this._referenceMap.get(referenceIx);

      if (foundIt !== undefined)
      {
        // We've seen this object before
        const existingInstance = foundIt;
        if (existingInstance !== null)
        {
          existingInstance.Lock();
        }
        return existingInstance;
      }

      const dataSize = this._ReadValue__UInt32();

      const startPos = this._curData;

      const typeName = this._ReadString();

      let instance;
      {
        // BLUE_STATS_ZONE (BlackReader.cpp:345).
        const telemetryZone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadIRootClass: CreateInstance");

        try
        {
          // need to create our own using the factory
          instance = BeClasses.CreateInstanceFromName(typeName);
          if (instance === null)
          {
            throw new IRootReaderException("Failed to create an instance of " + typeName);
          }
        }
        finally
        {
          TelemetryZone.end(telemetryZone);
        }
      }

      const proxy = BeClasses.QueryThisInterface(instance, IBlueObjectProxy, instance.constructor, BEQI_SILENT);

      if (proxy !== null)
      {
        // Note that the proxy might be empty
        if (this._curData < startPos + dataSize)
        {
          const propertyName = this._ReadString();

          if (propertyName === "object")
          {
            const objectMarker = this._objectMarkers.length;
            this._objectMarkers.push(this._curData);

            const proxiedObjReferenceIx = this._ReadValue__UInt32();

            this._referenceMap.set(proxiedObjReferenceIx | 0, null);

            const dataSize = this._ReadValue__UInt32();

            this._curData += dataSize;

            proxy.SetBuilder(this, objectMarker);
          }
          else
          {
            throw new IRootReaderException("Invalid property: " + propertyName);
          }
        }
      }
      else
      {
        yield* this._ReadMembers(instance, startPos + dataSize);
      }

      if (this._doInitialize)
      {
        // Call Initialize, if IInitialize is provided
        const init = BeClasses.QueryThisInterface(instance, IInitialize, instance.constructor, BEQI_SILENT);
        if (init !== null)
        {
          // BLUE_STATS_ZONE (BlackReader.cpp:401).
          const telemetryZone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadIRootClass: Initialize");
          init.Initialize();
          TelemetryZone.end(telemetryZone);
        }
      }

      this._referenceMap.set(referenceIx, instance);

      return instance;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadMembers(instance, streamEnd)`: each attribute up to `streamEnd`, by name. An object without IInitialize is
   * told of each NOTIFY member through its INotify.
   *
   * Carbon: BlackReader::ReadMembers (blue/src/BlackReader.cpp:411-440)
   *
   * @adapted JavaScript has no stackful coroutines: a generator, which yields before an attribute once the time slice is
   *   spent, as Carbon yields its tasklet (:426-435); a member that holds objects is read through the generator
   *   HandleAttribute returns. `BlueCastPtr` is `QueryInterface` with BEQI_SILENT
   * @param {object} instance The object.
   * @param {number} streamEnd The offset in `_data` where its members end.
   * @returns {Generator<undefined, void>} The read.
   * @throws {IRootReaderException} When an attribute does not read; InvalidAttributeException for a name the class
   *   does not persist.
   */
  *_ReadMembers(instance, streamEnd)
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:413).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadMembers");

    // Unless IInitialize is present, we look for INotify to pass down
    // to HandleProperty, to issue notifications to the object.
    let notify = null;
    const init = BeClasses.QueryThisInterface(instance, IInitialize, instance.constructor, BEQI_SILENT);
    if (init === null)
    {
      notify = BeClasses.QueryThisInterface(instance, INotify, instance.constructor, BEQI_SILENT);
    }

    while (this._curData < streamEnd)
    {
      if (this._allowYield && (this._timeSinceYield.GetSeconds() > this._timeSlice))
      {
        yield;
        this._timeSinceYield.Reset();
      }

      const attributeName = this._ReadString();
      const reading = this._HandleAttribute(attributeName, instance, notify);
      if (reading !== null) yield* reading;
    }
    TelemetryZone.end(zone);
  }

  /**
   * `ReadFloatArray(dest, count)`: `count` floats, into the first `count` of `dest`.
   *
   * Carbon: BlackReader::ReadFloatArray (blue/src/BlackReader.cpp:442-447)
   *
   * Bug (BlackReader.cpp:442-447; Carbon known defect CE-271): it does not check that the floats are within the
   * data, so a corrupt file reads past it; here the DataView throws a RangeError.
   *
   * @adapted `memcpy` is one copy through a float view of the data when the floats are 4-byte aligned and inside it,
   *   otherwise each float decoded from the data, into `dest`, the typed array the base gives
   * @param {Float32Array} dest The floats filled.
   * @param {number} count The number of floats.
   * @returns {void}
   */
  _ReadFloatArray(dest, count)
  {
    const toCopy = 4 * count;
    const at = this._data.byteOffset + this._curData;
    if (at % 4 === 0 && this._curData + toCopy <= this._data.byteLength)
    {
      dest.set(new Float32Array(this._data.buffer, at, count)); // alloc: view of the file's floats, copied into dest
    }
    else
    {
      for (let i = 0; i < count; ++i)
      {
        dest[i] = this._data.getFloat32(this._curData + i * 4, true);
      }
    }
    this._curData += toCopy;
  }

  /**
   * `ReadString()`: a string table index, and its string.
   *
   * Carbon: BlackReader::ReadString (blue/src/BlackReader.cpp:449-464)
   *
   * @implemented
   * @returns {string} The string.
   * @throws {IRootReaderException} When the index is out of range.
   */
  _ReadString()
  {
    const stringIndex = this._ReadValue__UInt16();

    if (stringIndex < this._strings.length)
    {
      return this._strings[stringIndex];
    }
    else
    {
      throw new IRootReaderException("Invalid string index");
    }
  }

  /**
   * `ReadWString()`: a wide string table index, and its string.
   *
   * Carbon: BlackReader::ReadWString (blue/src/BlackReader.cpp:466-481)
   *
   * @implemented
   * @returns {string} The string.
   * @throws {IRootReaderException} When the index is out of range.
   */
  _ReadWString()
  {
    const stringIndex = this._ReadValue__UInt16();

    if (stringIndex < this._wstrings.length)
    {
      return this._wstrings[stringIndex];
    }
    else
    {
      throw new IRootReaderException("Invalid string index");
    }
  }

  /**
   * `ReadList(list)`: empties the list, fills it without telling its observer, then tells it once, LOADFINISHED.
   *
   * Carbon: BlackReader::ReadList (blue/src/BlackReader.cpp:483-511)
   *
   * @adapted `ListInfo` (IList.h:29-35) is the record the list's GetInfo fills, its `mNotify` the `notify` key
   * @adapted JavaScript has no stackful coroutines: a generator, so its objects can yield the build
   * @param {object} list The list (IList).
   * @returns {Generator<undefined, void>} The read.
   */
  *_ReadList(list)
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:485).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadList");

    list.Remove(-1);

    const numEntries = this._ReadValue__Int32();

    const info = {};
    list.GetInfo(info);
    list.SetNotify(null);

    for (let i = 0; i < numEntries; ++i)
    {
      const p = yield* this._ReadIRootClass();
      if (p !== null)
      {
        list.Append(p);
        p.Unlock(); // List now owns the object
      }
    }

    list.SetNotify(info.notify);
    if (info.notify !== null)
    {
      info.notify.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, list);
    }
    TelemetryZone.end(zone);
  }

  /**
   * `ReadDict(dict)`: each entry's name and object.
   *
   * Carbon: BlackReader::ReadDict (blue/src/BlackReader.cpp:513-533)
   *
   * @adapted JavaScript has no stackful coroutines: a generator, so its objects can yield the build
   * @param {object} dict The dictionary (IBlueDict).
   * @returns {Generator<undefined, void>} The read.
   */
  *_ReadDict(dict)
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:515).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadDict");

    const numEntries = this._ReadValue__Int32();

    for (let i = 0; i < numEntries; ++i)
    {
      const key = this._ReadString();
      const p = yield* this._ReadIRootClass();

      if (p !== null)
      {
        dict.AssignSubscript(key, p);

        // The dictionary now owns the object
        p.Unlock();
      }
    }
    TelemetryZone.end(zone);
  }

  /**
   * `PatchStringsInStructureList(structureList)`: gives each shared string member of each record the string its string
   * table index names.
   *
   * Carbon: BlackReader::PatchStringsInStructureList (blue/src/BlackReader.cpp:535-572)
   *
   * @adapted the string goes to the member's BlueVariable, through the item class's layout field
   *   (`ClassInfoCompile.structureLayout`), whose order is the definition's; the definition is an array, which ends at
   *   its length where Carbon's ends at the record with no name. The index is read from the record's bytes in the data,
   *   which Carbon's memcpy copied into the list (`listData`), since the member's variable takes a string, not an index.
   *   `structureSize` is the size of a record in the file, which equals the list's in Carbon, which throws otherwise; a
   *   member past it was not read, in the short-record case, which Carbon lacks
   * @param {object} structureList The list (IBlueStructureList).
   * @param {number} listData The offset of the records in `_data`.
   * @param {number} structureSize The size of a record in the file.
   * @returns {void}
   * @throws {IRootReaderException} When an index is out of range, or a member's type does not take the string.
   */
  _PatchStringsInStructureList(structureList, listData, structureSize)
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:537).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::PatchStringsInStructureList");

    try
    {
      // Changes string table indexes stored in structure list data to actual
      // BlueSharedString instances
      if (structureList.GetSize() === 0)
      {
        return;
      }
      const memberDef = ClassInfoCompile.structureLayout(structureList.GetAt(0).constructor).fields;
      for (let m = 0; m < memberDef.length; ++m)
      {
        const field = memberDef[m];
        const type = field.dataType & DT_TYPE_MASK;
        if (type === DT_SHAREDSTRING && MemberEnd(field) <= structureSize)
        {
          const size = ((field.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
          for (let i = 0; i < structureList.GetSize(); ++i)
          {
            let value = size > 1 ? new Array(size) : null; // alloc: a member of more than one string
            for (let j = 0; j < size; ++j)
            {
              const stringIndex = this._data.getUint16(listData + structureSize * i + field.offset + COMPONENT_SIZE[type] * j, true);
              if (stringIndex >= this._strings.length)
              {
                throw new IRootReaderException("Invalid string index");
              }
              if (size > 1)
              {
                value[j] = this._strings[stringIndex];
              }
              else
              {
                value = this._strings[stringIndex];
              }
            }
            const item = structureList.GetAt(i);
            this._Store(field, field.index < 0 ? item : item[field.key], field.index < 0 ? field.key : field.index, value);
          }
        }
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadStructureList(structureList)`: the list's records, each `structureSize` bytes, which must be the list's.
   *
   * Carbon: BlackReader::ReadStructureList (blue/src/BlackReader.cpp:574-598)
   *
   * Bug (BlackReader.cpp:591-595; Carbon known defect CE-271): it does not check that the records are within the
   * data, so a corrupt file reads past it; here the DataView throws a RangeError.
   *
   * @adapted a record is its item, an instance of the list's item class: `memcpy` is each member decoded from the
   *   record's bytes (`ReadMember`) and given to its BlueVariable, through the item class's layout field
   *   (`ClassInfoCompile.structureLayout`), as the base's handlers give a member's value; a shared string member is
   *   given its string by PatchStringsInStructureList. Ours, not in Carbon: a record that ends where a member of the
   *   list's definition ends is read too, and the members after it keep the values the item was constructed with; any other
   *   size throws, as Carbon's every one does
   * @param {object} structureList The list (IBlueStructureList).
   * @returns {void}
   * @throws {IRootReaderException} When the records' size is not one the list reads, a member's type does not take its
   *   value, or a string index is out of range.
   */
  _ReadStructureList(structureList)
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:576).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadStructureList");

    try
    {
      const numItems = this._ReadValue__Int32();
      structureList.Resize(numItems);

      const structureSize = this._ReadValue__UInt16();

      if (structureList.GetStructureSize() !== structureSize &&
        !EndsOnMember(structureList.GetStructureDefinition(), structureSize))
      {
        throw new IRootReaderException("Structure is not compatible with data in file");
      }

      const dataSize = numItems * structureSize;
      const src = this._curData;
      // Every item is of the list's one item class.
      const fields = numItems === 0 ? [] : ClassInfoCompile.structureLayout(structureList.GetAt(0).constructor).fields;
      for (let i = 0; i < numItems; ++i)
      {
        const dst = structureList.GetAt(i);
        for (let m = 0; m < fields.length; ++m)
        {
          const field = fields[m];
          if ((field.dataType & DT_TYPE_MASK) !== DT_SHAREDSTRING && MemberEnd(field) <= structureSize)
          {
            const value = ReadMember(this._data, src + i * structureSize + field.offset, field);
            this._Store(field, field.index < 0 ? dst : dst[field.key], field.index < 0 ? field.key : field.index, value);
          }
        }
      }
      this._curData += dataSize;

      this._PatchStringsInStructureList(structureList, src, structureSize);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadBinaryBlock(cPersist, propertyName)`: a block of bytes, handed to the object's ICustomPersist.
   *
   * Carbon: BlackReader::ReadBinaryBlock (blue/src/BlackReader.cpp:600-614)
   *
   * Bug (BlackReader.cpp:604-613; Carbon known defect CE-271): it does not check that the block is within the
   * data, so a corrupt size reads past it; here too, up to the end of the buffer the file's bytes are a view of, and a
   * RangeError past that.
   *
   * @adapted `memcpy` is the buffer's `set` from the block's bytes
   * @param {object} cPersist The object's ICustomPersist.
   * @param {string} propertyName The member's name.
   * @returns {void}
   */
  _ReadBinaryBlock(cPersist, propertyName)
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:602).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadBinaryBlock");

    const size = this._ReadValue__Int32();

    const data = cPersist.AllocateReadBuffer(propertyName, size);
    data.set(new Uint8Array(this._data.buffer, this._data.byteOffset + this._curData, size)); // alloc: view of the block's bytes in the file

    // The persist class needs to handles the data from here.
    cPersist.SetBufferAndSize(propertyName, data, size);

    this._curData += size;
    TelemetryZone.end(zone);
  }

  /**
   * `ReadIRoot(obj)`: an embedded object's members, read into it; the class name the file holds is not checked.
   *
   * Carbon: BlackReader::ReadIRoot (blue/src/BlackReader.cpp:617-639)
   *
   * @adapted `BlueCastPtr` is `QueryInterface` with BEQI_SILENT
   * @adapted JavaScript has no stackful coroutines: a generator, so its members can yield the build
   * @param {object} obj The object.
   * @returns {Generator<undefined, void>} The read.
   */
  *_ReadIRoot(obj)
  {
    // BLUE_STATS_ZONE (BlackReader.cpp:619).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlackReader::ReadIRoot");

    const dataSize = this._ReadValue__UInt32();

    const startPos = this._curData;

    this._ReadString();

    yield* this._ReadMembers(obj, startPos + dataSize);

    if (this._doInitialize)
    {
      // Call Initialize, if IInitialize is provided
      const init = BeClasses.QueryThisInterface(obj, IInitialize, obj.constructor, BEQI_SILENT);
      if (init !== null)
      {
        init.Initialize();
      }
    }
    TelemetryZone.end(zone);
  }

  /**
   * Ours: a wrapped math member, read as Carbon's embedded wrapper object and given to the wrapper's `readWrapped`.
   *
   * Modelled on: IRootReaderBase::HandlePropertyIRoot's ReadIRoot of the embedded object (blue/src/IRootReader.cpp:184)
   *
   * @adapted the member holds our storage, so the wrapper puts the record read into it (the
   *   wrapper class is never instantiated)
   * @param {object} entry The wrapped member's row.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @returns {void}
   */
  _ReadWrapped(entry, holder, key)
  {
    entry.wrapped.readWrapped(this._ReadEmbeddedRecord(entry), holder[key]);
  }

  /**
   * Ours: a wrapped math member's embedded object, framed as ReadIRoot frames one (its size, its class name, unchecked,
   * then its members to its end), read as a record of its members' values by exposed name. Each member's row is found
   * in the wrapper class as HandleAttribute finds it, and its value read as that type's handler reads it, with
   * HandleAttribute's errors.
   *
   * Modelled on: BlackReader::ReadIRoot (blue/src/BlackReader.cpp:617-639), BlackReader::ReadMembers (:411-440),
   * IRootReaderBase::HandleAttribute (blue/src/IRootReader.cpp:57-119)
   *
   * @adapted the wrapper class (`entry.wrapped`) is never instantiated, so its record is read in
   *   place of Carbon's ReadIRoot into it, and `_ReadWrapped` gives it to the wrapper's `readWrapped`.
   *   With no object there is no INotify to tell, and no Initialize: Carbon's wrappers map no IInitialize (TriMatrix,
   *   trinity/trinity/TriMatrix_Blue.cpp:12-15)
   * @param {object} entry The wrapped member's row.
   * @returns {Object<string, number|boolean|bigint>} The record.
   * @throws {IRootReaderException} When a member does not read; InvalidAttributeException for a name the wrapper class
   *   does not persist.
   */
  _ReadEmbeddedRecord(entry)
  {
    const record = {};
    const type = ClassInfo.exposeToBlue(entry.wrapped);

    const dataSize = this._ReadValue__UInt32();

    const startPos = this._curData;

    this._ReadString();

    while (this._curData < startPos + dataSize)
    {
      const attributeName = this._ReadString();

      const memberEntry = this._FindEntry(attributeName, type);
      if (memberEntry === null)
      {
        throw new InvalidAttributeException("Invalid attribute: " + attributeName);
      }

      const read = embeddedReaders[memberEntry.type];
      if (read === undefined)
      {
        throw new IRootReaderException("Invalid attribute type: " + attributeName);
      }
      try
      {
        record[attributeName] = read.call(this);
      }
      catch (exc)
      {
        // @adapted JavaScript catches every error; testing its class is C++'s catch of IRootReaderException.
        if (!(exc instanceof IRootReaderException)) throw exc;
        throw new IRootReaderException(attributeName + ": " + exc.message);
      }
    }

    return record;
  }

  /**
   * `SetDoInitialize(b)`.
   *
   * Carbon: BlackReader::SetDoInitialize (blue/src/BlackReader.cpp:641-644)
   *
   * @implemented
   * @param {boolean} b Whether objects read are initialized.
   * @returns {void}
   */
  SetDoInitialize(b)
  {
    this._doInitialize = b;
  }

  /**
   * `SetTimeSlice(t)`: never below 0.
   *
   * Carbon: BlackReader::SetTimeSlice (blue/src/BlackReader.cpp:646-654)
   *
   * @implemented
   * @param {number} t Seconds.
   * @returns {void}
   */
  SetTimeSlice(t)
  {
    this._timeSlice = t;

    if (this._timeSlice < 0.0)
    {
      this._timeSlice = 0.0;
    }
  }

  /**
   * `IsMemoryUsageKnown()`.
   *
   * Carbon: BlackReader::IsMemoryUsageKnown (blue/src/BlackReader.cpp:656-659)
   *
   * @implemented
   * @returns {boolean} True.
   */
  IsMemoryUsageKnown()
  {
    return true;
  }

  /**
   * `GetMemoryUsage()`: the data and the string tables, in bytes.
   *
   * Carbon: BlackReader::GetMemoryUsage (blue/src/BlackReader.cpp:661-664)
   *
   * Bug (BlackReader.cpp:663; Carbon known defect CE-272): it adds `sizeof( this )`, the size of a pointer, 8 on
   * x64, not of the reader.
   *
   * @implemented
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    return this._dataSize + this._stringDataSize + this._wstringDataSize + 8;
  }

  /**
   * `SetFileName(name)`: the file read, for messages.
   *
   * Carbon: BlackReader::SetFileName (blue/src/BlackReader.cpp:666-669)
   *
   * @adapted a JavaScript string is both a narrow and a wide one, so CW2A's conversion is not made
   * @param {string} name The file's path.
   * @returns {void}
   */
  SetFileName(name)
  {
    this._filename = name;
  }

  /**
   * `FillStringTable(stream)`: the string table: its size, its count, then each string and its terminator, which must
   * fill it exactly.
   *
   * Carbon: BlackReader::FillStringTable (blue/src/BlackReader.cpp:671-730)
   *
   * Bug (BlackReader.cpp:675-699; Carbon known defect CE-271): the two reads' results are not checked, so a stream
   * that ends inside the table's header leaves its size or count unset; the size is checked against the whole stream,
   * not what is left of it, and the table's read is not checked either, so a table longer than the rest of the stream
   * is partly unset bytes. Here an unread value is null, and an unread byte undefined. Each string's scan reads a byte
   * before checking that it is within the table (:709), so it reads one byte past an unterminated last string, and
   * Carbon's string, a pointer into the table, then runs on to the next NUL past it; here it ends at the table's end.
   *
   * @adapted the table is the stream's own bytes, in place (`m_stringData`), and each string is decoded from them
   *   (UTF8), where Carbon points into them; an allocation that fails throws in JavaScript, so `!m_stringData` is not
   *   checked
   * @param {Uint8Array} stream The file.
   * @returns {boolean} Whether the table is valid.
   */
  _FillStringTable(stream)
  {
    // Read and process the regular string table
    let stringTableDataSize = this._ReadValueFromStream__UInt32(stream);

    // Guard against bogus values - file could be corrupt
    if (stringTableDataSize > stream.length)
    {
      return false;
    }

    if (stringTableDataSize < 2)
    {
      return false;
    }

    const numStrings = this._ReadValueFromStream__UInt16(stream);
    stringTableDataSize -= 2;

    this._stringData = this._StreamRead(stream, stringTableDataSize);

    this._strings.length = numStrings;

    let p = 0;
    const stringEnd = stringTableDataSize;
    let i;
    for (i = 0; (i < numStrings) && (p < stringEnd); ++i)
    {
      const start = p;
      while (this._stringData[p] !== 0 && p < stringEnd)
      {
        ++p;
      }
      this._strings[i] = UTF8.decode(this._stringData.subarray(start, p));
      if (p < stringEnd)
      {
        // Skip the zero terminator
        ++p;
      }
    }

    if (i < numStrings || p !== stringEnd)
    {
      this._strings.length = 0;
      this._stringData = null;
      return false;
    }

    this._stringDataSize = stringTableDataSize;
    return true;
  }

  /**
   * `FillWStringTable(stream)`: the wide string table, as FillStringTable reads the string table, in 2-byte
   * characters.
   *
   * Carbon: BlackReader::FillWStringTable (blue/src/BlackReader.cpp:732-816)
   *
   * Bug (BlackReader.cpp:736-761; Carbon known defect CE-271): as FillStringTable's (:675-699), its reads are not
   * checked and its size is checked against the whole stream; each string's scan reads a character before checking
   * that it is within the table (:795).
   *
   * @adapted a JavaScript string is UTF-16 code units, so `wchar_t` is 2 bytes, as on Windows, and the table is the
   *   stream's own bytes, in place (`m_wstringData`); the branch for a 4-byte `wchar_t` (:763-785) is not taken. Each
   *   string is made of its code units, where Carbon points into them
   * @param {Uint8Array} stream The file.
   * @returns {boolean} Whether the table is valid.
   */
  _FillWStringTable(stream)
  {
    // Read and process the wide string table
    let wstringTableDataSize = this._ReadValueFromStream__UInt32(stream);

    // Guard against bogus values - file could be corrupt
    if (wstringTableDataSize > stream.length)
    {
      return false;
    }

    if (wstringTableDataSize < 2)
    {
      return false;
    }

    const numWStrings = this._ReadValueFromStream__UInt16(stream);
    wstringTableDataSize -= 2;

    this._wstringData = this._StreamRead(stream, wstringTableDataSize);

    this._wstrings.length = numWStrings;

    let wp = 0;
    const wstringEnd = wstringTableDataSize;
    let i;
    for (i = 0; (i < numWStrings) && (wp < wstringEnd); ++i)
    {
      let s = "";
      while (WChar(this._wstringData, wp) !== 0 && wp < wstringEnd)
      {
        s += String.fromCharCode(WChar(this._wstringData, wp));
        wp += 2;
      }
      this._wstrings[i] = s;
      if (wp < wstringEnd)
      {
        // Skip the zero terminator
        wp += 2;
      }
    }

    if (i < numWStrings || wp !== wstringEnd)
    {
      this._wstrings.length = 0;
      this._wstringData = null;
      return false;
    }

    this._wstringDataSize = wstringTableDataSize;
    return true;
  }

  /**
   * `Cleanup()`: drops the tables' bytes, the data, the markers and the objects read; the string tables themselves
   * stay, as in Carbon.
   *
   * Carbon: BlackReader::Cleanup (blue/src/BlackReader.cpp:818-835)
   *
   * @adapted the bytes are views of the file's, so `CCP_FREE` is dropping them; JavaScript frees them
   * @returns {void}
   */
  _Cleanup()
  {
    this._stringData = null;
    this._stringDataSize = 0;

    this._wstringData = null;
    this._wstringDataSize = 0;

    this._data = null;
    this._dataSize = 0;

    this._curData = 0;
    this._objectMarkers.length = 0;
    this._referenceMap.clear();
  }

  /**
   * `GetErrorMessage(msg)`: why the last read or CreateObject returned null.
   *
   * Carbon: BlackReader::GetErrorMessage (blue/src/BlackReader.cpp:837-840)
   *
   * @adapted the message is the return value in place of Carbon's output reference
   * @returns {string} The message, empty for none.
   */
  GetErrorMessage()
  {
    return this._errorMessage;
  }

  /**
   * `GetVersionsSupported()`: the Black versions read.
   *
   * Carbon: BlackReader::GetVersionsSupported (blue/src/BlackReader.cpp:842-848)
   *
   * @implemented
   * @returns {number[]} The versions.
   */
  _GetVersionsSupported()
  {
    const versions = [];
    versions.push(1);

    return versions;
  }

  /**
   * `CreateObjectFromFile(filename, obj)`: the root object of a file Blue's paths supply.
   *
   * Carbon: BlackReader::CreateObjectFromFile (blue/src/BlackReader.cpp:850-865)
   *
   * @adapted Blue's paths read asynchronously (`blue.paths.GetStreamFromPath`, Carbon's `BePaths->GetStreamFromPathW`),
   *   so this is async, and the file is asked for as bytes (`accept: BlueResFileSystemForm.BYTES`, how `blue.paths`, our
   *   stand-in for BePaths, gives a binary stream). It is the method Python calls (MAP_METHOD_AND_WRAP, BlackReader_Blue.cpp:27-35): the object is
   *   the return value in place of Carbon's output parameter, and a failed `Be::Result<std::string>` is thrown as an
   *   Error with its message, as the wrapper raises RuntimeError (StringBeResult.h:35-37)
   * @param {string} filename The file's res path.
   * @returns {Promise<object|null>} The root object, or null for a file whose root is null.
   * @throws {Error} With the error message, when the file cannot be opened or read.
   */
  async CreateObjectFromFile(filename)
  {
    const stream = await blue.paths.GetStreamFromPath(filename, { accept: [ BlueResFileSystemForm.BYTES ] });

    if (stream === null)
    {
      throw new Error("Couldn't open file " + filename);
    }

    this.SetFileName(filename);

    return this.CreateObjectFromStream(stream.data);
  }

  /**
   * `CreateObjectFromStream(stream, obj)`: the root object of the file.
   *
   * Carbon: BlackReader::CreateObjectFromStream (blue/src/BlackReader.cpp:867-879)
   *
   * @adapted it is the method Python calls (MAP_METHOD_AND_WRAP, BlackReader_Blue.cpp:18-26): the object is the return
   *   value in place of Carbon's output parameter, and a failed `Be::Result<std::string>` is thrown as an Error with its
   *   message, as the wrapper raises RuntimeError (StringBeResult.h:35-37); an empty message is success
   *   (StringBeResult.h:23-27), so a file whose root is null returns null
   * @param {Uint8Array} stream The file.
   * @returns {object|null} The root object, or null.
   * @throws {Error} With the error message, when the file cannot be read.
   */
  CreateObjectFromStream(stream)
  {
    const res = this.ReadFromStream(stream);
    if (res !== null)
    {
      return res;
    }
    else if (this._errorMessage !== "")
    {
      throw new Error(this._errorMessage);
    }
    return null;
  }

  // IRootReaderBase, the fourth base: its methods that BlackReader does not override.

  /**
   * `HandleAttribute(attributeName, instance, notify)`: reads one attribute of `instance`, then tells `notify` when
   * the row has NOTIFY.
   *
   * Carbon: IRootReaderBase::HandleAttribute (blue/src/IRootReader.cpp:57-119)
   *
   * @adapted as IRootReaderBase's: the member's BlueVariable stores the value, and `notify.OnModified` takes the
   *   member's name
   * @param {string} attributeName The attribute's name.
   * @param {object} instance The object.
   * @param {object|null} notify The object's INotify, or null.
   * @returns {Generator<undefined, void>|null} The member's read, for a member that holds objects; otherwise null.
   * @delegates IRootReaderBase#_HandleAttribute
   */
  _HandleAttribute(attributeName, instance, notify)
  {
    return IRootReaderBase.prototype._HandleAttribute.call(this, attributeName, instance, notify);
  }

  /**
   * `HandlePropertyInt64(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyInt64 (blue/src/IRootReader.cpp:275-278)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyInt64
   */
  _HandlePropertyInt64(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyInt64.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyUInt64(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyUInt64 (blue/src/IRootReader.cpp:280-283)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyUInt64
   */
  _HandlePropertyUInt64(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyUInt64.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyWCString(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyWCString (blue/src/IRootReader.cpp:270-273)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyWCString
   */
  _HandlePropertyWCString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyWCString.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyStdWString(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyStdWString (blue/src/IRootReader.cpp:260-268)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyStdWString
   */
  _HandlePropertyStdWString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyStdWString.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyStdString(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyStdString (blue/src/IRootReader.cpp:253-258)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyStdString
   */
  _HandlePropertyStdString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyStdString.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyCString(var, entry)`, also REFERENCE's handler.
   *
   * Carbon: IRootReaderBase::HandlePropertyCString (blue/src/IRootReader.cpp:248-251)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyCString
   */
  _HandlePropertyCString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyCString.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyIRootPtr(var, entry)`: the object a member points to, which must have the row's interface.
   *
   * Carbon: IRootReaderBase::HandlePropertyIRootPtr (blue/src/IRootReader.cpp:190-214)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value, and the row's IID is its interface's registered name
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {Generator<undefined, void>} The member's read.
   * @throws {IRootReaderException} When the object does not have the row's interface.
   * @delegates IRootReaderBase#_HandlePropertyIRootPtr
   */
  _HandlePropertyIRootPtr(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyIRootPtr.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyIRootWeakRef(var, entry)`: the object a weak member refers to, which must have the row's interface.
   *
   * Carbon: IRootReaderBase::HandlePropertyIRootWeakRef (blue/src/IRootReader.cpp:216-246)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value, and the row's IID is its interface's registered name
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {Generator<undefined, void>} The member's read.
   * @throws {IRootReaderException} When the object does not have the row's interface.
   * @delegates IRootReaderBase#_HandlePropertyIRootWeakRef
   */
  _HandlePropertyIRootWeakRef(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyIRootWeakRef.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyIRoot(var, entry)`: an embedded member, read as a list, a dictionary, a structure list or an object.
   *
   * Carbon: IRootReaderBase::HandlePropertyIRoot (blue/src/IRootReader.cpp:161-188)
   *
   * @adapted as IRootReaderBase's: `BlueCastPtr` is `QueryThisInterface` on the member
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {Generator<undefined, void>} The member's read.
   * @delegates IRootReaderBase#_HandlePropertyIRoot
   */
  _HandlePropertyIRoot(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyIRoot.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyBool(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyBool (blue/src/IRootReader.cpp:156-159)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyBool
   */
  _HandlePropertyBool(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyBool.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyDouble(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyDouble (blue/src/IRootReader.cpp:151-154)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value, and a non-finite number reads as 0
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyDouble
   */
  _HandlePropertyDouble(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyDouble.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyFloatArray(var, entry)`: the row's count of floats.
   *
   * Carbon: IRootReaderBase::HandlePropertyFloatArray (blue/src/IRootReader.cpp:146-149)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the values, and a non-finite number reads as 0
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyFloatArray
   */
  _HandlePropertyFloatArray(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyFloatArray.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyFloat(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyFloat (blue/src/IRootReader.cpp:141-144)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value, and a non-finite number reads as 0
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyFloat
   */
  _HandlePropertyFloat(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyFloat.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyShort(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyShort (blue/src/IRootReader.cpp:136-139)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyShort
   */
  _HandlePropertyShort(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyShort.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyByte(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyByte (blue/src/IRootReader.cpp:131-134)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyByte
   */
  _HandlePropertyByte(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyByte.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyLong(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyLong (blue/src/IRootReader.cpp:121-124)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyLong
   */
  _HandlePropertyLong(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyLong.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyULong(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyULong (blue/src/IRootReader.cpp:126-129)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyULong
   */
  _HandlePropertyULong(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyULong.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyBinaryBlock(var, entry)`: empty in Carbon; HandleAttribute handles a binary block itself.
   *
   * Carbon: IRootReaderBase::HandlePropertyBinaryBlock (blue/src/IRootReader.cpp:285-288)
   *
   * @adapted IRootReaderBase's method, declared here because IRootReaderBase is not the JavaScript parent
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertyBinaryBlock
   */
  _HandlePropertyBinaryBlock(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyBinaryBlock.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertySharedString(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertySharedString (blue/src/IRootReader.cpp:290-295)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertySharedString
   */
  _HandlePropertySharedString(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertySharedString.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertySharedStringW(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertySharedStringW (blue/src/IRootReader.cpp:297-302)
   *
   * @adapted as IRootReaderBase's: BlueVariable stores the value
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   * @delegates IRootReaderBase#_HandlePropertySharedStringW
   */
  _HandlePropertySharedStringW(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertySharedStringW.call(this, holder, key, entry);
  }

  /**
   * `FindEntry(name, type, offs)`: the first persisted row of that name, in the class and then each class it chains
   * to.
   *
   * Carbon: IRootReaderBase::FindEntry (blue/src/IRootReader.cpp:304-321)
   *
   * @adapted as IRootReaderBase's: ClassInfo's table of persisted rows by name; `offs` goes, and `includeImposters` is
   *   ours, for Graph's reader
   * @param {string} name The member's name.
   * @param {object} type The class's ClassInfo.
   * @param {boolean} [includeImposters=false] Whether our exposed rows (BLUE_IMPOSTER) are found too.
   * @returns {object|null} The row, or null.
   * @delegates IRootReaderBase#_FindEntry
   */
  _FindEntry(name, type, includeImposters = false)
  {
    return IRootReaderBase.prototype._FindEntry.call(this, name, type, includeImposters);
  }

  /**
   * IRootReaderBase's (ours): gives a value read to the member's BlueVariable, which stores it.
   *
   * @param {object} entry The member's row.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {*} value The value, in the native form (`ConvertFromCarbon`).
   * @returns {void}
   * @throws {IRootReaderException} When the member's type does not take the value.
   * @delegates IRootReaderBase#_Store
   */
  _Store(entry, holder, key, value)
  {
    return IRootReaderBase.prototype._Store.call(this, entry, holder, key, value);
  }

  /**
   * IRootReaderBase's (ours): the rest of HandleAttribute for a member whose handler reads objects.
   *
   * @adapted as IRootReaderBase's: a generator, as JavaScript has no stackful coroutines
   * @param {Function} handler The row type's handler, a generator.
   * @param {string} attributeName The attribute's name.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @param {object|null} notify The object's INotify, or null.
   * @returns {Generator<undefined, void>} The member's read.
   * @throws {IRootReaderException} When the handler fails.
   * @delegates IRootReaderBase#_HandleObjectAttribute
   */
  _HandleObjectAttribute(handler, attributeName, holder, key, entry, notify)
  {
    return IRootReaderBase.prototype._HandleObjectAttribute.call(this, handler, attributeName, holder, key, entry, notify);
  }
}

/**
 * Ours: one wide character of a wide string table, 2 bytes, little-endian.
 *
 * @param {Uint8Array} data The table's bytes.
 * @param {number} at The character's offset.
 * @returns {number} The character's code unit.
 */
function WChar(data, at)
{
  return data[at] | (data[at + 1] << 8);
}

/**
 * Ours: where a member of a structure definition ends in its record: its offset and its components' size.
 *
 * @param {object} memberDef The member (BlueStructureDefinition).
 * @returns {number} The offset in the record after it.
 */
function MemberEnd(memberDef)
{
  const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
  return memberDef.offset + COMPONENT_SIZE[memberDef.dataType & DT_TYPE_MASK] * size;
}

/**
 * Ours, not in Carbon: whether a record of `structureSize` bytes ends where a member of the definition ends.
 *
 * @param {object[]} sd The definition (BlueStructureDefinition).
 * @param {number} structureSize The size of a record in the file.
 * @returns {boolean} Whether it ends on a member.
 */
function EndsOnMember(sd, structureSize)
{
  for (let m = 0; m < sd.length; ++m)
  {
    if (MemberEnd(sd[m]) === structureSize)
    {
      return true;
    }
  }
  return false;
}

/**
 * Ours: ReadStructureList's `memcpy` for one member of a record, as format work: the member's value decoded from the
 * record's bytes as its data type lays them out, for its BlueVariable. A member of one component is its value, one of
 * more an array of them, and a FLOAT32x4 member its Vector4s' floats, flat, as the bytes lie. A FLOAT16 is the half
 * float's bits, as the record holds them. A non-finite float reads as 0, not in Carbon.
 *
 * @param {DataView} data The objects' bytes.
 * @param {number} at The member's offset in them.
 * @param {object} memberDef The member: its layout field, or its BlueStructureDefinition.
 * @returns {*} The value.
 */
function ReadMember(data, at, memberDef)
{
  const type = memberDef.dataType & DT_TYPE_MASK;
  const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
  // A Vector4 is four floats.
  const count = type === DT_FLOAT32x4 ? size * 4 : size;
  const step = type === DT_FLOAT32x4 ? 4 : COMPONENT_SIZE[type];

  if (count === 1)
  {
    return ReadComponent(data, at, memberDef);
  }
  const value = new Array(count); // alloc: the member's components, which its BlueVariable copies into its storage
  for (let j = 0; j < count; ++j)
  {
    value[j] = ReadComponent(data, at + step * j, memberDef);
  }
  return value;
}

/**
 * Ours: one component of a structure member, decoded from its bytes by the member's data type; a FLOAT32x4's component
 * is one of its floats. A shared string's index is read by PatchStringsInStructureList, as Carbon's.
 *
 * @param {DataView} data The objects' bytes.
 * @param {number} at The component's offset in them.
 * @param {object} memberDef The member: its layout field, or its BlueStructureDefinition.
 * @returns {number|boolean} The component.
 */
function ReadComponent(data, at, memberDef)
{
  const unsigned = (memberDef.dataType & DT_UNSIGNED_BIT) !== 0;
  switch (memberDef.dataType & DT_TYPE_MASK)
  {
    case DT_INT8:
      return unsigned ? data.getUint8(at) : data.getInt8(at);
    case DT_INT16:
      return unsigned ? data.getUint16(at, true) : data.getInt16(at, true);
    case DT_INT32:
      return unsigned ? data.getUint32(at, true) : data.getInt32(at, true);
    case DT_FLOAT16:
      return data.getUint16(at, true);
    case DT_FLOAT32:
    case DT_FLOAT32x4:
      return IRootReaderBase.finiteOrZero(data.getFloat32(at, true), memberDef);
    case DT_BOOL8:
      return data.getUint8(at) !== 0;
  }
}

// BlackReader_Blue.cpp:10-45, in Carbon's order. MAP_INTERFACE( BlackReader ) is the class's own entry.
be.define({
  name: "BlackReader",
  // BlackReader.h:17-21: the C++ base list, in Carbon's order.
  inherit: [ IBlueObjectBuilder, ICacheable, IRootReader, IRootReaderBase ],
  interfaces: [ BlackReader, IRootReader, IBlueObjectBuilder, ICacheable ],
  members: [
    [ be.METHOD, "CreateObjectFromStream", be.WRAP ],
    [ be.METHOD, "CreateObjectFromFile", be.WRAP ],
    [ be.METHOD, "GetVersionsSupported", be.WRAP, "_GetVersionsSupported" ]
  ],
})(BlackReader);

/**
 * Ours: the reader's method for a member of an embedded record, by the VARTYPE of the wrapper class's row: the method
 * IRootReaderBase's handler for that type calls (blue/src/IRootReader.cpp:121-159, 275-283).
 *
 * @type {Object<number, function(): *>}
 */
const embeddedReaders = {
  [VARTYPE.LONG]: BlackReader.prototype._ReadValue__Int32,
  [VARTYPE.ULONG]: BlackReader.prototype._ReadValue__UInt32,
  [VARTYPE.BYTE]: BlackReader.prototype._ReadValue__UInt8,
  [VARTYPE.SHORT]: BlackReader.prototype._ReadValue__UInt16,
  [VARTYPE.FLOAT]: BlackReader.prototype._ReadValue__Float,
  [VARTYPE.DOUBLE]: BlackReader.prototype._ReadValue__Double,
  [VARTYPE.BOOL]: BlackReader.prototype._ReadValue__Bool,
  [VARTYPE.INT64]: BlackReader.prototype._ReadValue__Int64,
  [VARTYPE.UINT64]: BlackReader.prototype._ReadValue__UInt64
};
