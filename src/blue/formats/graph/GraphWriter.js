// Modelled on: YamlWriter (blue/src/YamlWriter.h, YamlWriter.cpp, YamlWriter_Blue.cpp), through
// src/blue/formats/yaml/YamlWriter.js, of which this file is a copy.
//
// Graph's writer: YamlWriter.js copied, changed only where Graph's shape allows. Each event is
// a JSON value, made where Red makes the yaml package's node, and the root's value is written once as JSON text.
import { IRoot } from "#exposure/IRoot";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";
import { BLUE_OBJECT_METADATA_KEY } from "../../interfaces/IBlueObjectMetadata.js";
import { BeClasses } from "#exposure/registry";
import { meta, type } from "#schema";
import { ClassInfo } from "#exposure/ClassInfo";
import { ClassInfoCompile } from "#exposure/ClassInfoCompile";
import { BlueMemberIterator } from "#exposure/BlueMemberIterator";
import { BlueVariable } from "#exposure/BlueVariable";
import { BlueStructureDataType, VARTYPE } from "#consts/blue";
import * as CcpLog from "#logging";
import { IRootWriter } from "../../format/IRootWriter.js";
import { Base64 } from "../../format/Base64.js";
import "../../io/MemStream.js";

/** The item types a std::vector holds objects of: written and read as the file's objects. */
const OBJECT_ITEM_TYPES = new Set([ VARTYPE.IROOT, VARTYPE.IROOTPTR, VARTYPE.IROOTWEAKREF ]);

const {
  DT_INT8, DT_INT16, DT_INT32, DT_FLOAT16, DT_FLOAT32, DT_SHAREDSTRING, DT_FLOAT32x4, DT_BOOL8,
  DT_TYPE_MASK, DT_UNSIGNED_BIT, DT_SIZE_OFFSET, DT_SIZE_MASK
} = BlueStructureDataType;

/**
 * `GraphWriter`: writes an object, and what it holds, as Graph's JSON text.
 *
 * Modelled on: YamlWriter (blue/src/YamlWriter.h:16-84)
 *
 * Carbon's constructor calls Cleanup (YamlWriter.cpp:15-18), which sets what the fields start as.
 *
 * Ours: Red's YamlWriter with JSON for YAML (Graph's shape). Each event is a JSON value (an
 * object, an array, a string, a number, a boolean or null), added where Red adds the yaml package's node; Red's `type`
 * is `_type`, an anchor is `_id` on the object and an alias `{ "_ref": <id> }`; the values are JSON's; and our rows
 * are written. `_meta` and `_guid` are reserved and never written.
 */
export class GraphWriter extends IRootWriter
{
  /**
   * IRootWriter's: Graph writes values in the JSON form, which the member's BlueVariable gives by `ConvertToJSON`.
   *
   * @param {object} entry The member's row.
   * @param {*} value The stored value.
   * @returns {*} The value, in the JSON form.
   */
  _ConvertToFormat(entry, value)
  {
    return entry.variable.ConvertToJSON(entry, value);
  }

  /**
   * `m_dataStream`: the stream written to, while a write runs.
   *
   * @type {object|null}
   */
  _dataStream = null;

  /**
   * `m_anchorNumber`: the next anchor's number.
   *
   * @type {number}
   */
  _anchorNumber = 0;

  /**
   * `m_events`: the events added, in order.
   *
   * @adapted the events are JSON values, which hold one another: this holds the document (an array that takes the
   *   root) and the objects and arrays open in it, innermost last, where the next value goes; a key waiting for its
   *   value is above its object.
   * @type {Array<object|Array|string>}
   */
  _events = [];

  /**
   * `m_classEventMap`: each object written to its mapping's start event, which gets an anchor when the object is
   * written again.
   *
   * @type {Map<object, object>}
   */
  _classEventMap = new Map();

  /**
   * Releases the state held by our Graph writer before graph ending.
   *
   * @adapted GraphWriter is ours; its JSON event cleanup belongs in OnDestruct, not a Carbon destructor.
   * @param {object} [options] What Destruct was given; unused.
   */
  OnDestruct(options)
  {
    this._Cleanup();
  }

  /**
   * `WriteToStreamStatic(data, buffer, size)`: the emitter's output callback, routed to the writer.
   *
   * Carbon: YamlWriter::WriteToStreamStatic (blue/src/YamlWriter.cpp:25-28)
   *
   * @implemented
   * @param {GraphWriter} data The writer.
   * @param {Uint8Array} buffer The bytes.
   * @param {number} size How many.
   * @returns {boolean} Whether they were all written.
   */
  static writeToStreamStatic(data, buffer, size)
  {
    return data._WriteToStream(buffer, size);
  }

  /**
   * The one `JSON.stringify` of Graph files. A negative zero is written 0, so Graph loses a zero's sign. A 64-bit
   * integer reaches it as its [high, low] words (`BlueVariable.convertToJSON__INT64`); a bigint is no JSON value and
   * throws. The library's GraphWriter has the same static, which this one replaces.
   *
   * Ours: Carbon's YamlWriter writes YAML (YamlWriter.cpp).
   *
   * @param {*} value The JSON-form value.
   * @returns {string} JSON text.
   */
  static stringifyJSON(value)
  {
    return JSON.stringify(value);
  }

  /**
   * `WriteToStream(buffer, size)`: writes the bytes to the stream.
   *
   * Carbon: YamlWriter::WriteToStream (blue/src/YamlWriter.cpp:30-34)
   *
   * @adapted the result is a boolean where Carbon returns 1 or 0
   * @param {Uint8Array} buffer The bytes.
   * @param {number} size How many.
   * @returns {boolean} Whether they were all written.
   */
  _WriteToStream(buffer, size)
  {
    const written = this._dataStream.Write(buffer, size);
    return written === size;
  }

  /**
   * `WriteObjectToStream(root, stream)`: writes `root` as one JSON value to the stream.
   *
   * Carbon: YamlWriter::WriteObjectToStream (blue/src/YamlWriter.cpp:36-89)
   *
   * Bug (YamlWriter.cpp:74-79, 86-88; Carbon known defect CE-201): a failed emit is logged and the result is still
   * success.
   *
   * @adapted Graph: the stream and document events are an array that takes the root's value, which is written once
   *   as compact JSON text by `GraphWriter.stringifyJSON`, as UTF-8,
   *   through WriteToStreamStatic. A failed emit writes nothing. The result is null, Carbon's empty `Be::Result`.
   * @param {object} root The object.
   * @param {object} stream The stream (IBlueStream).
   * @returns {null} Success, always.
   */
  WriteObjectToStream(root, stream)
  {
    this._Cleanup();

    this._dataStream = stream;

    // Wrapper events to properly enclose the JSON document:
    this._events.push([]);

    this._WriteIRoot__DefaultInstance(root, null);

    // Terminate JSON document properly
    const document = this._events.pop();

    let text = "";
    try
    {
      text = GraphWriter.stringifyJSON(document[0]);
    }
    catch (error)
    {
      CcpLog.CCP_LOGERR(error.message);
    }

    const output = new TextEncoder().encode(text);
    if (!GraphWriter.writeToStreamStatic(this, output, output.length))
    {
      // The stream took less than the whole text.
      CcpLog.CCP_LOGERR("write error");
    }

    this._Cleanup();

    return null;
  }

  /**
   * `WriteObjectToString(root, output)`: `root` as Graph's JSON text, written to a MemStream.
   *
   * Carbon: YamlWriter::WriteObjectToString (blue/src/YamlWriter.cpp:92-107)
   *
   * @adapted the text is the return value, as Python's wrap returns it, in place of Carbon's output parameter and its
   *   empty `Be::Result`; it is the stream's UTF-8 bytes decoded
   * @param {object} root The object.
   * @returns {string} The text.
   */
  WriteObjectToString(root)
  {
    const ms = BeClasses.CreateInstance("MemStream");

    this.WriteObjectToStream(root, ms);

    const size = ms.GetSize();
    const data = ms.LockData(size);

    const output = new TextDecoder().decode(data.subarray(0, size));
    ms.UnlockData();

    return output;
  }

  /**
   * `WriteFloat(value)`: the value.
   *
   * Carbon: YamlWriter::WriteFloat (blue/src/YamlWriter.cpp:144-152)
   *
   * @adapted Graph: the JSON value, a number or a non-finite one's text, is handed on, where Red prints `%.7f`
   * @param {number|string} value The value.
   * @returns {void}
   */
  _WriteFloat(value)
  {
    this._AddScalarEvent(value);
  }

  /**
   * `WriteBinaryBlock(cPersist, propertyName)`: the member's name and its bytes in base 64, when it has any.
   *
   * Carbon: YamlWriter::WriteBinaryBlock (blue/src/YamlWriter.cpp:154-184)
   *
   * Bug (YamlWriter.cpp:158-162; Carbon known defect CE-200): an empty buffer returns without ReleaseWriteBuffer.
   *
   * Fixes CE-199 (YamlWriter.cpp:155-175): the base 64 buffer is twice the bytes, and one byte needs four characters,
   * so ToBase64 fails for a block of one byte and Carbon writes the member's name without a value; here it throws
   * (a known departure that stays).
   *
   * @adapted the buffer is GetWriteBufferAndSize's return value, its length the size. Graph: the base 64 text is a
   *   JSON string; the characters are ASCII, so the text is their codes decoded.
   * @param {object} cPersist The object's ICustomPersist.
   * @param {string} propertyName The member's name.
   * @returns {void}
   */
  _WriteBinaryBlock(cPersist, propertyName)
  {
    const buffer = cPersist.GetWriteBufferAndSize(propertyName);
    const bufferSize = buffer.length;
    if (bufferSize === 0)
    {
      return;
    }
    this._WriteMemberName(propertyName);

    let nLenOut = bufferSize * 2;
    // the outputted size is roughly 1.37 the original size
    // bytes = (string_length(encoded_string) - 814) / 1.37
    // We just play it safe and make it 2x the size.
    const outBuffer = new Uint8Array(nLenOut); // alloc: the encoded output
    nLenOut = Base64.toBase64(buffer, bufferSize, outBuffer, nLenOut);
    if (nLenOut > 0)
    {
      this._AddScalarEvent(new TextDecoder().decode(outBuffer.subarray(0, nLenOut)));
    }
    else
    {
      // Fixes CE-199 (YamlWriter.cpp:155-175): Carbon leaves the name without a value. The buffer is released first,
      // as Carbon releases it whatever ToBase64 gives (:181-182).
      cPersist.ReleaseWriteBuffer(buffer);
      throw new Error("GraphWriter: Carbon's one-byte binary block produces malformed JSON.");
    }
    cPersist.ReleaseWriteBuffer(buffer);
  }

  /**
   * `WriteDouble(value)`: the value.
   *
   * Carbon: YamlWriter::WriteDouble (blue/src/YamlWriter.cpp:186-194)
   *
   * @adapted Graph: the JSON value, a number or a non-finite one's text, is handed on, where Red prints `%.12f`
   *   (and Red's CE-274, the 64-byte buffer, does not arise)
   * @param {number|string} value The value.
   * @returns {void}
   */
  _WriteDouble(value)
  {
    this._AddScalarEvent(value);
  }

  /**
   * `WriteInt8(value)`: as WriteInt32.
   *
   * Carbon: YamlWriter::WriteInt8 (blue/src/YamlWriter.cpp:196-199)
   *
   * @adapted Graph: the JSON value is handed on, a boolean as a boolean; Red's `int8_t` narrowing makes Red's text,
   *   so its CE-275 does not arise
   * @param {number|boolean} value The value.
   * @returns {void}
   */
  _WriteInt8(value)
  {
    this._WriteInt32(value);
  }

  /**
   * `WriteInt16(value)`: as WriteInt32.
   *
   * Carbon: YamlWriter::WriteInt16 (blue/src/YamlWriter.cpp:201-204)
   *
   * @adapted Graph: the JSON value is handed on; Red's `int16_t` narrowing makes Red's text, so its CE-275 does not
   *   arise
   * @param {number} value The value.
   * @returns {void}
   */
  _WriteInt16(value)
  {
    this._WriteInt32(value);
  }

  /**
   * `WriteInt32(value)`: the value.
   *
   * Carbon: YamlWriter::WriteInt32 (blue/src/YamlWriter.cpp:206-211)
   *
   * @adapted Graph: the JSON value is handed on, where Red prints `%d`
   * @param {number|boolean} value The value.
   * @returns {void}
   */
  _WriteInt32(value)
  {
    this._AddScalarEvent(value);
  }

  /**
   * `WriteUInt32(value)`: the value.
   *
   * Carbon: YamlWriter::WriteUInt32 (blue/src/YamlWriter.cpp:213-218)
   *
   * @adapted Graph: the JSON value is handed on, where Red prints `%u`
   * @param {number} value The value.
   * @returns {void}
   */
  _WriteUInt32(value)
  {
    this._AddScalarEvent(value);
  }

  /**
   * `WriteInt64(value)`: the value.
   *
   * Carbon: YamlWriter::WriteInt64 (blue/src/YamlWriter.cpp:220-231)
   *
   * @adapted Graph: the JSON value is handed on, where Red prints `%I64d`: a 64-bit member's [high, low] words, or an
   *   unsigned 32-bit struct field's number
   * @param {number|number[]} value The value.
   * @returns {void}
   */
  _WriteInt64(value)
  {
    this._AddScalarEvent(value);
  }

  /**
   * `WriteUInt64(value)`: the value.
   *
   * Carbon: YamlWriter::WriteUInt64 (blue/src/YamlWriter.cpp:233-244)
   *
   * @adapted Graph: the JSON value is handed on, where Red prints `%I64u`: a 64-bit member's [high, low] words
   * @param {number[]} value The value.
   * @returns {void}
   */
  _WriteUInt64(value)
  {
    this._AddScalarEvent(value);
  }

  /**
   * `WriteWChar(value)`: the string, or null for none.
   *
   * Carbon: YamlWriter::WriteWChar (blue/src/YamlWriter.cpp:246-265)
   *
   * @adapted a JavaScript string is already its characters, which become UTF-8 when the document is written; Carbon
   *   converts the wide string to UTF-8 here. Graph: the string, or none as JSON's null, is handed on in one call, where
   *   Red writes YAML's plain `null` for none and a quoted scalar for a string.
   * @param {string|null} value The string.
   * @returns {void}
   */
  _WriteWChar(value)
  {
    this._AddScalarEvent(value);
  }

  /**
   * `WriteChar(value)`: the string.
   *
   * Carbon: YamlWriter::WriteChar (blue/src/YamlWriter.cpp:267-270)
   *
   * @adapted Graph: the string is a JSON string, and a null one JSON's null, so Red's CE-276 (libyaml refuses the
   *   unchecked null) does not arise
   * @param {string|null} value The string.
   * @returns {void}
   */
  _WriteChar(value)
  {
    this._AddScalarEvent(value);
  }

  /**
   * `WriteVectorBegin(size)`: starts an array.
   *
   * Carbon: YamlWriter::WriteVectorBegin (blue/src/YamlWriter.cpp:272-276)
   *
   * @adapted Graph: the event is a JSON array
   * @param {number} size The number of items; unused, as in Carbon.
   * @returns {void}
   */
  _WriteVectorBegin(size)
  {
    const evt = [];
    this._AddEvent(evt);
  }

  /**
   * `WriteVectorEnd(size)`: ends the sequence.
   *
   * Carbon: YamlWriter::WriteVectorEnd (blue/src/YamlWriter.cpp:278-282)
   *
   * @adapted the sequence node is complete, so it is no longer where the next events go
   * @param {number} size The number of items; unused, as in Carbon.
   * @returns {void}
   */
  _WriteVectorEnd(size)
  {
    this._events.pop();
  }

  /**
   * `Cleanup()`: drops the stream, the events and the objects written, and restarts the anchors.
   *
   * Carbon: YamlWriter::Cleanup (blue/src/YamlWriter.cpp:284-294)
   *
   * @adapted JavaScript frees the events
   * @returns {void}
   */
  _Cleanup()
  {
    this._dataStream = null;
    this._anchorNumber = 0;
    this._events.length = 0;
    this._classEventMap.clear();
  }

  /**
   * `AddEvent()`: adds an event, in order.
   *
   * Carbon: YamlWriter::AddEvent (blue/src/YamlWriter.cpp:296-301)
   *
   * @adapted Carbon's AddEvent makes an empty event for its caller to fill; here the caller makes the event's value and
   *   it goes where the JSON document holds it. Graph: an item of the open array (the document's is the root), or
   *   the open object's next key or value, a key waiting on `_events` above its object. A start event's value, an
   *   object or an array, is then where the next values go, until its end event pops it from `_events`.
   * @param {object|Array|string|number|boolean|null} node The event's value.
   * @returns {void}
   */
  _AddEvent(node)
  {
    const parent = this._events[this._events.length - 1];
    if (Array.isArray(parent))
    {
      parent.push(node);
    }
    else if (typeof parent === "string")
    {
      this._events.pop();
      this._events[this._events.length - 1][parent] = node;
    }
    else
    {
      this._events.push(node);
    }

    if (node !== null && typeof node === "object")
    {
      this._events.push(node);
    }
  }

  /**
   * `AddScalarEvent(value)`: a scalar.
   *
   * Carbon: YamlWriter::AddScalarEvent (blue/src/YamlWriter.cpp:303-313)
   *
   * @adapted Graph: the scalar is the JSON value itself, and has no style. A whole value that is an object or an
   *   array (an alias, a JSON float array) is complete as it is given, so it is not left open.
   * @param {string|number|boolean|null|object|Array} value The value.
   * @returns {void}
   */
  _AddScalarEvent(value)
  {
    this._AddEvent(value);
    if (value !== null && typeof value === "object")
    {
      this._events.pop();
    }
  }

  /**
   * `AddMappingStartEvent()`: starts an object.
   *
   * Carbon: YamlWriter::AddMappingStartEvent (blue/src/YamlWriter.cpp:315-320)
   *
   * @adapted Graph: the event is a JSON object, which the next events go into until AddMappingEndEvent. Its first key
   *   is `_id`, the event's anchor, undefined (Carbon's NULL) until WriteIRoot sets it; JSON.stringify writes no
   *   undefined value, and a set `_id` keeps the first place, where Red writes the anchor.
   * @returns {object} The event.
   */
  _AddMappingStartEvent()
  {
    const event = { _id: undefined };
    this._AddEvent(event);
    return event;
  }

  /**
   * `WriteIRoot(const IRoot& instance, IRoot* defaultInstance)`: the object as an object: its `_type`, its metadata,
   * then its members.
   *
   * Carbon: YamlWriter::WriteIRoot (blue/src/YamlWriter.cpp:322-346)
   *
   * @adapted every JavaScript object is weakly holdable, so Carbon's IWeakObject cast passes (a known departure that stays);
   *   the metadata's order is the store's, where Carbon's is its unordered map's.
   *   Graph: Red's `type` key is `_type`.
   * @param {object} instance The object.
   * @param {object|null} defaultInstance The object it is compared with, or null.
   * @returns {void}
   */
  _WriteIRoot__DefaultInstance(instance, defaultInstance)
  {
    this._classEventMap.set(instance, this._AddMappingStartEvent());

    this._AddScalarEvent("_type");
    this._AddScalarEvent(ClassInfo.exposeToBlue(instance.constructor).classId);

    const metadata = BeObjectMetadata.GetMetadata(instance);
    if (metadata !== null)
    {
      this._AddScalarEvent(BLUE_OBJECT_METADATA_KEY);
      this._AddMappingStartEvent();
      for (const key of Object.keys(metadata))
      {
        this._AddScalarEvent(key);
        this._AddScalarEvent(metadata[key]);
      }
      this._AddMappingEndEvent();
    }
    this._WriteMembers(instance, defaultInstance);

    this._AddMappingEndEvent();
  }

  /**
   * `WriteIRoot(const IRoot* instance)`: null, an alias of the object when it was written before, or the object.
   *
   * Carbon: YamlWriter::WriteIRoot (blue/src/YamlWriter.cpp:348-382)
   *
   * @adapted the anchor is set on the object when it is written a second time, as Carbon sets it on the mapping's
   *   start event. Graph: the anchor is `_id` on the object, and null is JSON's null.
   * @param {object|null} instance The object.
   * @returns {void}
   */
  _WriteIRoot(instance)
  {
    // Note that we never add NULL to the class-anchor map because that would be just silly.
    if (instance === null)
    {
      this._AddScalarEvent(null);
      return;
    }

    // Carbon queries IRoot for the object's canonical pointer; a JavaScript object is its own identity.
    const theRawRoot = instance;

    const event = this._classEventMap.get(theRawRoot);
    if (event !== undefined)
    {
      // We've already written this class, use alias.
      // First determine if we have an anchor already:
      if (event._id === undefined)
      {
        // Create anchor
        event._id = "ID" + this._anchorNumber++;
      }

      this._AddAliasEvent(event._id);
    }
    else
    {
      this._WriteIRoot__DefaultInstance(theRawRoot, null);
    }
  }

  /**
   * `ReportError(message)`: logs the message with the file's name. Carbon does not call it.
   *
   * Carbon: YamlWriter::ReportError (blue/src/YamlWriter.cpp:384-387)
   *
   * @implemented
   * @param {string} message The message.
   * @returns {void}
   */
  _ReportError(message)
  {
    CcpLog.CCP_LOGERR("%s : %s", this._fileName, message);
  }

  /**
   * `WriteFloatSequence(values, count)`: an array of the values.
   *
   * Carbon: YamlWriter::WriteFloatSequence (blue/src/YamlWriter.cpp:389-399)
   *
   * @adapted Graph: the JSON value, an array of the values (a non-finite one as its text), is handed on as JSON, where
   *   Red starts a sequence and prints each `%g`
   * @param {Array<number|string>|null} values The values.
   * @param {number} count How many; the array has them.
   * @returns {void}
   */
  _WriteFloatSequence(values, count)
  {
    this._AddScalarEvent(values);
  }

  /**
   * `AddMappingEndEvent()`: ends the mapping.
   *
   * Carbon: YamlWriter::AddMappingEndEvent (blue/src/YamlWriter.cpp:401-404)
   *
   * @adapted the mapping node is complete, so it is no longer where the next events go
   * @returns {void}
   */
  _AddMappingEndEvent()
  {
    this._events.pop();
  }

  /**
   * `AddAliasEvent(anchor)`: an alias of the anchored object.
   *
   * Carbon: YamlWriter::AddAliasEvent (blue/src/YamlWriter.cpp:406-409)
   *
   * @adapted Graph: the event is the object `{ "_ref": <id> }`, a whole value, as AddScalarEvent adds one
   * @param {string} anchor The anchor.
   * @returns {void}
   */
  _AddAliasEvent(anchor)
  {
    this._AddScalarEvent({ _ref: anchor });
  }

  /**
   * `WriteMemberName(key)`: the name, a plain scalar.
   *
   * Carbon: YamlWriter::WriteMemberName (blue/src/YamlWriter.cpp:411-414)
   *
   * @implemented
   * @param {string} key The name.
   * @returns {void}
   */
  _WriteMemberName(key)
  {
    this._AddScalarEvent(key);
  }

  /**
   * `WriteFloatArray(values, numValues)`: the values.
   *
   * Carbon: YamlWriter::WriteFloatArray (blue/src/YamlWriter.cpp:416-428)
   *
   * @adapted Graph: the JSON value, an array of the floats (a non-finite one as its text), is handed on as JSON, where
   *   Red starts a sequence and writes each with WriteFloat
   * @param {Array<number|string>} values The values.
   * @param {number} numValues How many; the array has them.
   * @returns {void}
   */
  _WriteFloatArray(values, numValues)
  {
    this._AddScalarEvent(values);
  }

  /**
   * `WriteFloatMatrix(values, numRows, numColumns)`: a block sequence of the rows, each a WriteFloatArray. Carbon does
   * not call it: a matrix member is written flat, as a float array (IRootWriter.cpp:96-98).
   *
   * Carbon: YamlWriter::WriteFloatMatrix (blue/src/YamlWriter.cpp:430-440)
   *
   * @adapted a row is the values from its first index, where Carbon steps a pointer
   * @param {ArrayLike<number>} values The values, row by row.
   * @param {number} numRows The number of rows.
   * @param {number} numColumns The number of columns.
   * @returns {void}
   */
  _WriteFloatMatrix(values, numRows, numColumns)
  {
    this._WriteVectorBegin(numRows);
    let currentRow = 0;
    for (let i = 0; i < numRows; ++i)
    {
      this._WriteFloatArray(values.slice(currentRow, currentRow + numColumns), numColumns);
      currentRow += numColumns;
    }
    this._WriteVectorEnd(numRows);
  }

  /**
   * `WriteStructureList(structureList)`: a mapping of the structure definition, a flow sequence of `[ name, dataType,
   * offset ]` for each member, and the items, a flow sequence of each item's members.
   *
   * Carbon: YamlWriter::WriteStructureList (blue/src/YamlWriter.cpp:442-616)
   *
   * @adapted the definition's length ends each walk, where Carbon stops at the record with no name. A member's value is
   *   its field's in the item class's layout (ClassInfoCompile.structureLayout), through the field's variable
   *   (`ConvertToJSON`), where Carbon reads the item at `m_offset`: a value, or an array of its components (a
   *   FLOAT32x4 component is four of its floats). The layout has no FLOAT16 or FLOAT32x4 field yet, so those cases
   *   are not reached. Graph: a start event is a JSON array, and its end pops it.
   * @param {object} structureList The structure list (IBlueStructureList).
   * @returns {void}
   */
  _WriteStructureList(structureList)
  {
    const n = structureList.GetSize();
    const sd = structureList.GetStructureDefinition();

    //
    // Write structure definition to allow validation on load
    //

    this._AddMappingStartEvent();

    this._WriteMemberName("structure");

    let evt = [];
    this._AddEvent(evt);

    for (let ix = 0; ix < sd.length; ++ix)
    {
      const memberDef = sd[ix];
      evt = [];
      this._AddEvent(evt);

      this._WriteChar(memberDef.name);
      this._WriteInt32(memberDef.dataType);
      this._WriteInt32(memberDef.offset);

      this._events.pop();
    }

    this._events.pop();

    //
    // Write the vector of structures
    //

    this._WriteMemberName("items");

    this._WriteVectorBegin(n);

    for (let i = 0; i < n; ++i)
    {
      evt = [];
      this._AddEvent(evt);

      const item = structureList.GetAt(i);
      const fields = ClassInfoCompile.structureLayout(item.constructor).fields;

      for (let ix = 0; ix < sd.length; ++ix)
      {
        const memberDef = sd[ix];
        const type = memberDef.dataType & DT_TYPE_MASK;
        const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
        const field = fields[ix];
        const holder = field.index < 0 ? item : item[field.key];
        const member = field.variable.ConvertToJSON(field, holder[field.index < 0 ? field.key : field.index]);

        if (size > 1)
        {
          evt = [];
          this._AddEvent(evt);
        }

        switch (type)
        {
          case DT_INT8:
            if (memberDef.dataType & DT_UNSIGNED_BIT)
            {
              for (let compIx = 0; compIx < size; ++compIx)
              {
                this._WriteInt32(Component(member, size, compIx));
              }
            }
            else
            {
              for (let compIx = 0; compIx < size; ++compIx)
              {
                this._WriteInt8(Component(member, size, compIx));
              }
            }
            break;
          case DT_INT16:
            if (memberDef.dataType & DT_UNSIGNED_BIT)
            {
              for (let compIx = 0; compIx < size; ++compIx)
              {
                this._WriteInt32(Component(member, size, compIx));
              }
            }
            else
            {
              for (let compIx = 0; compIx < size; ++compIx)
              {
                this._WriteInt32(Component(member, size, compIx));
              }
            }
            break;
          case DT_INT32:
            if (memberDef.dataType & DT_UNSIGNED_BIT)
            {
              for (let compIx = 0; compIx < size; ++compIx)
              {
                this._WriteInt64(Component(member, size, compIx));
              }
            }
            else
            {
              for (let compIx = 0; compIx < size; ++compIx)
              {
                this._WriteInt32(Component(member, size, compIx));
              }
            }
            break;
          case DT_FLOAT32:
            for (let compIx = 0; compIx < size; ++compIx)
            {
              this._WriteFloat(Component(member, size, compIx));
            }
            break;
          case DT_FLOAT16:
            for (let compIx = 0; compIx < size; ++compIx)
            {
              // Graph: the field's JSON value is handed on, as GraphReader's ReadFloat16 takes it; Red's text is
              // the half float's bits made a float (BlueFloat16To32).
              this._WriteFloat(Component(member, size, compIx));
            }
            break;
          case DT_SHAREDSTRING:
            for (let compIx = 0; compIx < size; ++compIx)
            {
              this._WriteChar(Component(member, size, compIx));
            }
            break;
          case DT_FLOAT32x4:
            for (let compIx = 0; compIx < size; ++compIx)
            {
              this._WriteFloatSequence(member.slice(compIx * 4, compIx * 4 + 4), 4);
            }
            break;
          case DT_BOOL8:
            for (let compIx = 0; compIx < size; ++compIx)
            {
              this._WriteInt8(Component(member, size, compIx));
            }
            break;
        }

        if (size > 1)
        {
          this._events.pop();
        }
      }

      this._events.pop();
    }

    this._WriteVectorEnd(n);

    this._AddMappingEndEvent();
  }

  /**
   * Ours (IRootWriter's seam): a wrapped math member, written in its wrapped (storage) form, the flat array of its
   * storage's elements, as the JSON value.
   *
   * Modelled on: IRootWriter::WriteMembers, its IROOT case (blue/src/IRootWriter.cpp:108-139)
   *
   * @adapted the wrapper is never instantiated. Graph: Graph writes the wrapped (storage) form,
   *   never a TriMatrix record (Graph's shape: matrices are written flat), where Red writes the wrapper's record as an
   *   embedded object; the storage is written whole, as a FLOATARRAY member is, so skipDefaults leaves out the member
   *   or nothing of it
   * @param {object} entry The member's row (`entry.wrapped` is the wrapper class).
   * @param {*} member The member's storage.
   * @param {*} defaultMember The default instance's storage; unused, as the storage is written whole.
   * @returns {void}
   */
  _WriteWrapped(entry, member, defaultMember)
  {
    // The FLOATARRAY variable is the type system's storage form for a wrapped row.
    this._AddScalarEvent(BlueVariable.getBlueVariableFromVarType(VARTYPE.FLOATARRAY).ConvertToJSON(entry, member));
  }

  /**
   * Ours, IRootWriter's: a std::vector row (VARTYPE.STD_VECTOR) written as a sequence of the items its JSON pair
   * (`ConvertToJSON`) gives.
   *
   * @param {object} entry The member's row.
   * @param {*} value The stored array.
   * @returns {boolean} Whether the member was written: true for a std::vector row, false for any other.
   */
  _WriteMemberOfOurType(entry, value)
  {
    if (entry.type !== VARTYPE.STD_VECTOR) return false;
    this._WriteVector(entry.item, this._ConvertToFormat(entry, value));
    return true;
  }

  /**
   * Ours: a std::vector's items as a sequence: null as null, an object item as the file's object (`_WriteIRoot`: an
   * alias when it was written before), a vector item as a sequence, any other as its JSON value.
   *
   * @param {object} item The vector's item row.
   * @param {Array} values The items, in the JSON form.
   * @returns {void}
   */
  _WriteVector(item, values)
  {
    this._WriteVectorBegin(values.length);
    for (const value of values)
    {
      if (value === null) this._AddScalarEvent(null);
      else if (item.type === VARTYPE.STD_VECTOR) this._WriteVector(item.item, value);
      else if (OBJECT_ITEM_TYPES.has(item.type)) this._WriteIRoot(value);
      else this._AddScalarEvent(value);
    }
    this._WriteVectorEnd(values.length);
  }

  /**
   * Ours: the member iterator, over Carbon's rows and ours (`ClassInfo.valuesOrigins`), so our rows are written
   * (Graph's lookups add our rows). Overrides IRootWriter's seam.
   *
   * @param {object} instance The object.
   * @returns {BlueMemberIterator} The iterator.
   */
  _CreateMemberIterator(instance)
  {
    return new BlueMemberIterator(instance, ClassInfo.valuesOrigins);
  }
}

// m_skipDefaults is IRootWriter's (IRootWriter.h:87-89); GraphWriter exposes it, as YamlWriter does (YamlWriter_Blue.cpp:15-21).
meta.decorateField(GraphWriter, "skipDefaults", type.boolean);
// Graph is ours, so its class and rows are declared with `meta` where Red's, a Carbon class, use `be`.
meta.define({
  name: "GraphWriter",
  inherit: [ IRootWriter ],
  interfaces: [ GraphWriter ],
  members: [
    [ meta.ATTR, "skipDefaults", meta.READWRITE ],
    [ meta.METHOD, "WriteObjectToString", meta.WRAP ],
    [ meta.METHOD, "WriteObjectToStream", meta.WRAP ],
    [ meta.METHOD, "WriteObjectToFile", meta.WRAP ]
  ],
})(GraphWriter);

/**
 * Ours: a structure member's component at `compIx`, of the value its layout field's variable gives: a member of one
 * component is the value, one of more an array of them. Carbon reads each at `m_offset`, stepping by its size.
 *
 * @param {*} member The member.
 * @param {number} size The number of components.
 * @param {number} compIx The component's index.
 * @returns {*} The component.
 */
function Component(member, size, compIx)
{
  return size > 1 ? member[compIx] : member;
}
