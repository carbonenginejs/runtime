// Source: blue/src/YamlWriter.h:16-84 (YamlWriter)
// Source: blue/src/YamlWriter.cpp:15-616
// Source: blue/src/YamlWriter_Blue.cpp:8-51 (BLUE_DEFINE, the exposure)
//
// Red's writer. Carbon adds libyaml emitter events and libyaml writes them as text; here each event is the `yaml`
// package's node for it, made where Carbon adds the event, and the package writes the document once. A double-quoted
// scalar's text is libyaml's, from one function of ours (DoubleQuotedScalarText).
import { Document, YAMLMap, YAMLSeq, Scalar, Alias, Pair, isDocument, isSeq, isCollection } from "yaml";
import { IRoot } from "#exposure/IRoot";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";
import { BLUE_OBJECT_METADATA_KEY } from "../../interfaces/IBlueObjectMetadata.js";
import { BeClasses } from "#exposure/registry";
import { meta, type } from "#schema";
import { exposure as be } from "#be";
import { ClassInfo } from "#exposure/ClassInfo";
import { ClassInfoCompile } from "#exposure/ClassInfoCompile";
import { BlueMemberIterator } from "#exposure/BlueMemberIterator";
import { BlueStructureDataType, VARTYPE } from "#consts/blue";
import * as CcpLog from "#logging";
import { IRootWriter } from "../../format/IRootWriter.js";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { Base64 } from "../../format/Base64.js";
import "../../io/MemStream.js";

const {
  DT_INT8, DT_INT16, DT_INT32, DT_FLOAT16, DT_FLOAT32, DT_SHAREDSTRING, DT_FLOAT32x4, DT_BOOL8,
  DT_TYPE_MASK, DT_UNSIGNED_BIT, DT_SIZE_OFFSET, DT_SIZE_MASK
} = BlueStructureDataType;

/**
 * libyaml's `YAML_ANY_SCALAR_STYLE`: the emitter chooses, plain where it can. A scalar node's format, for which the
 * package's own string tag writes the text.
 */
const YAML_ANY_SCALAR_STYLE = null;

/** libyaml's `YAML_DOUBLE_QUOTED_SCALAR_STYLE`: a scalar node's format, for which YAML_DOUBLE_QUOTED_SCALAR_TAG writes the text. */
const YAML_DOUBLE_QUOTED_SCALAR_STYLE = "YAML_DOUBLE_QUOTED_SCALAR_STYLE";

/** libyaml's `YAML_ANY_SEQUENCE_STYLE`: block, or `[]` when empty; a sequence node without a style. */
const YAML_ANY_SEQUENCE_STYLE = null;

/** libyaml's `YAML_FLOW_SEQUENCE_STYLE`. */
const YAML_FLOW_SEQUENCE_STYLE = true;

/**
 * Ours: the string tag for a scalar of YAML_DOUBLE_QUOTED_SCALAR_STYLE, whose text is libyaml's
 * (DoubleQuotedScalarText). It is the default string tag, so no tag is written.
 */
const YAML_DOUBLE_QUOTED_SCALAR_TAG = {
  tag: "tag:yaml.org,2002:str",
  default: true,
  format: YAML_DOUBLE_QUOTED_SCALAR_STYLE,
  identify: value => typeof value === "string",
  stringify: scalar => DoubleQuotedScalarText(scalar.value)
};

/**
 * The document's options. The failsafe schema resolves no tags, so the package writes Carbon's number text and `null`
 * as plain scalars, as libyaml writes any text Carbon gives it, where the core schema would quote them.
 */
const YAML_DOCUMENT_OPTIONS = { schema: "failsafe", customTags: [ YAML_DOUBLE_QUOTED_SCALAR_TAG ] };

/**
 * The emitter's settings (YamlWriter.cpp:57-67): an indent of 4; canonical and unicode stay off (unicode off is in
 * DoubleQuotedScalarText). As the package takes them: a sequence that is a mapping's value is indented as little as
 * the package allows (`indentSeq`), where libyaml gives it the mapping's indent; flow sequences without inner spaces;
 * and no line is folded (`lineWidth`), where libyaml breaks a flow sequence or a quoted scalar past column 80.
 */
const YAML_EMITTER_OPTIONS = {
  indent: 4,
  indentSeq: false,
  flowCollectionPadding: false,
  lineWidth: 0
};

/**
 * `YamlWriter`: writes an object, and what it holds, as Red text.
 *
 * Carbon: YamlWriter (blue/src/YamlWriter.h:16-84)
 *
 * Carbon's constructor calls Cleanup (YamlWriter.cpp:15-18), which sets what the fields start as.
 *
 * @adapted Carbon hands libyaml emitter events and libyaml writes the text (YamlWriter.cpp:52-84); JavaScript has no
 *   libyaml, so each event is the `yaml` package's node for it, added where Carbon adds the event, and the package
 *   writes the document once, with the options that come closest to libyaml's output for Carbon's settings.
 */
export class YamlWriter extends IRootWriter
{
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
   * @adapted the events are the yaml package's nodes, which hold one another: this holds the document and the
   *   collections open in it, innermost last, where the next node goes.
   * @type {Array<Document|YAMLMap|YAMLSeq>}
   */
  _events = [];

  /**
   * `m_classEventMap`: each object written to its mapping's start event, which gets an anchor when the object is
   * written again.
   *
   * @type {Map<object, YAMLMap>}
   */
  _classEventMap = new Map();

  /**
   * Cleanup, as Carbon's.
   *
   * Carbon: ~YamlWriter (blue/src/YamlWriter.cpp:20-23).
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this._Cleanup();
  }

  /**
   * `WriteToStreamStatic(data, buffer, size)`: the emitter's output callback, routed to the writer.
   *
   * Carbon: YamlWriter::WriteToStreamStatic (blue/src/YamlWriter.cpp:25-28)
   *
   * @implemented
   * @param {YamlWriter} data The writer.
   * @param {Uint8Array} buffer The bytes.
   * @param {number} size How many.
   * @returns {boolean} Whether they were all written.
   */
  static writeToStreamStatic(data, buffer, size)
  {
    return data._WriteToStream(buffer, size);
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
   * `WriteObjectToStream(root, stream)`: writes `root` as one YAML document to the stream.
   *
   * Carbon: YamlWriter::WriteObjectToStream (blue/src/YamlWriter.cpp:36-89)
   *
   * Bug (YamlWriter.cpp:74-79, 86-88; Carbon known defect CE-201): a failed emit is logged and the result is still
   * success.
   *
   * @adapted the stream and document events are the yaml package's document, which writes itself once, as UTF-8,
   *   through WriteToStreamStatic; Carbon feeds libyaml one event at a time. A failed emit writes nothing, where
   *   libyaml has written the text before the failure: the package builds the text whole, so it has none to write.
   *   The result is null, Carbon's empty `Be::Result`.
   * @param {object} root The object.
   * @param {object} stream The stream (IBlueStream).
   * @returns {null} Success, always.
   */
  WriteObjectToStream(root, stream)
  {
    this._Cleanup();

    this._dataStream = stream;

    // Wrapper events to properly enclose the YAML document:
    this._events.push(new Document(undefined, YAML_DOCUMENT_OPTIONS));

    this._WriteIRoot__DefaultInstance(root, null);

    // Terminate YAML document properly
    const document = this._events.pop();

    let text = "";
    try
    {
      text = document.toString(YAML_EMITTER_OPTIONS);
    }
    catch (error)
    {
      CcpLog.CCP_LOGERR(error.message);
    }

    const output = new TextEncoder().encode(text);
    if (!YamlWriter.writeToStreamStatic(this, output, output.length))
    {
      // libyaml's problem when its output callback fails.
      CcpLog.CCP_LOGERR("write error");
    }

    this._Cleanup();

    return null;
  }

  /**
   * `WriteObjectToString(root, output)`: `root` as Red text, written to a MemStream.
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
   * `WriteFloat(value)`: `%.7f`, its trailing zeroes trimmed.
   *
   * Carbon: YamlWriter::WriteFloat (blue/src/YamlWriter.cpp:144-152)
   *
   * @adapted the parameter is a float, so the number is rounded to one first (`Math.fround`), as C++ converts the
   *   argument; `sprintf_s` is FormatFixed
   * @param {number} value The value.
   * @returns {void}
   */
  _WriteFloat(value)
  {
    const buffer = TrimTrailingZeroes(FormatFixed(Math.fround(value), 7));

    this._AddScalarEvent(buffer);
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
   * @adapted the buffer is GetWriteBufferAndSize's return value, its length the size. Carbon's scalar carries the tag
   *   `!!binary` with plain_implicit set, and libyaml writes no tag for such an event, so the scalar is
   *   AddScalarEvent's for YAML_ANY_SCALAR_STYLE; the characters are ASCII, so the text is their codes decoded.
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
      throw new Error("YamlWriter: Carbon's one-byte binary block produces malformed YAML.");
    }
    cPersist.ReleaseWriteBuffer(buffer);
  }

  /**
   * `WriteDouble(value)`: `%.12f`, its trailing zeroes trimmed.
   *
   * Carbon: YamlWriter::WriteDouble (blue/src/YamlWriter.cpp:186-194)
   *
   * Bug (YamlWriter.cpp:188-189; Carbon known defect CE-274): the buffer is 64 bytes, and a double of 10^50 or
   * more, or -10^49 or less, prints longer, so `sprintf_s` calls the invalid parameter handler; here the digits are
   * written, as JavaScript has no fixed buffer to overrun.
   *
   * @adapted `sprintf_s` is FormatFixed
   * @param {number} value The value.
   * @returns {void}
   */
  _WriteDouble(value)
  {
    const buffer = TrimTrailingZeroes(FormatFixed(value, 12));

    this._AddScalarEvent(buffer);
  }

  /**
   * `WriteInt8(value)`: as WriteInt32.
   *
   * Carbon: YamlWriter::WriteInt8 (blue/src/YamlWriter.cpp:196-199)
   *
   * Bug (IRootWriter.cpp:84-85; Carbon known defect CE-275): a BYTE member's value is a `uint8_t`
   * (BlueTypes.h:269) and the parameter an `int8_t`, so 128 to 255 is written as -128 to -1; the reader casts it back.
   *
   * @adapted the parameter is an `int8_t`, so the number is cast to one first, as C++ converts the argument (a bool is
   *   1 or 0)
   * @param {number|boolean} value The value.
   * @returns {void}
   */
  _WriteInt8(value)
  {
    this._WriteInt32((value << 24) >> 24);
  }

  /**
   * `WriteInt16(value)`: as WriteInt32.
   *
   * Carbon: YamlWriter::WriteInt16 (blue/src/YamlWriter.cpp:201-204)
   *
   * Bug (IRootWriter.cpp:88-89; Carbon known defect CE-275): a SHORT member's value is a `uint16_t`
   * (BlueTypes.h:270) and the parameter an `int16_t`, so 32768 to 65535 is written as -32768 to -1; the reader casts it
   * back.
   *
   * @adapted the parameter is an `int16_t`, so the number is cast to one first, as C++ converts the argument
   * @param {number} value The value.
   * @returns {void}
   */
  _WriteInt16(value)
  {
    this._WriteInt32((value << 16) >> 16);
  }

  /**
   * `WriteInt32(value)`: `%d`.
   *
   * Carbon: YamlWriter::WriteInt32 (blue/src/YamlWriter.cpp:206-211)
   *
   * @implemented
   * @param {number} value The value.
   * @returns {void}
   */
  _WriteInt32(value)
  {
    const buffer = String(value);
    this._AddScalarEvent(buffer);
  }

  /**
   * `WriteUInt32(value)`: `%u`.
   *
   * Carbon: YamlWriter::WriteUInt32 (blue/src/YamlWriter.cpp:213-218)
   *
   * @implemented
   * @param {number} value The value.
   * @returns {void}
   */
  _WriteUInt32(value)
  {
    const buffer = String(value);
    this._AddScalarEvent(buffer);
  }

  /**
   * `WriteInt64(value)`: `%I64d`.
   *
   * Carbon: YamlWriter::WriteInt64 (blue/src/YamlWriter.cpp:220-231)
   *
   * @adapted the value is a number, or a bigint beyond a safe integer, as a 64-bit member holds it
   * @param {number|bigint} value The value.
   * @returns {void}
   */
  _WriteInt64(value)
  {
    const buffer = String(value);
    this._AddScalarEvent(buffer);
  }

  /**
   * `WriteUInt64(value)`: `%I64u`.
   *
   * Carbon: YamlWriter::WriteUInt64 (blue/src/YamlWriter.cpp:233-244)
   *
   * @adapted the value is a number, or a bigint beyond a safe integer, as a 64-bit member holds it
   * @param {number|bigint} value The value.
   * @returns {void}
   */
  _WriteUInt64(value)
  {
    const buffer = String(value);
    this._AddScalarEvent(buffer);
  }

  /**
   * `WriteWChar(value)`: the string double-quoted, or a plain `null` for none.
   *
   * Carbon: YamlWriter::WriteWChar (blue/src/YamlWriter.cpp:246-265)
   *
   * @adapted a JavaScript string is already its characters, which become UTF-8 when the document is written; Carbon
   *   converts the wide string to UTF-8 here
   * @param {string|null} value The string.
   * @returns {void}
   */
  _WriteWChar(value)
  {
    if (value !== null)
    {
      this._AddScalarEvent(value, YAML_DOUBLE_QUOTED_SCALAR_STYLE);
    }
    else
    {
      this._AddScalarEvent("null");
    }
  }

  /**
   * `WriteChar(value)`: the string double-quoted.
   *
   * Carbon: YamlWriter::WriteChar (blue/src/YamlWriter.cpp:267-270)
   *
   * Bug (YamlWriter.cpp:267-270; Carbon known defect CE-276): unlike WriteWChar, a null string is not checked, and
   * libyaml asserts on a null value, then reads it; here the emitter fails at the end, which WriteObjectToStream logs.
   *
   * @implemented
   * @param {string|null} value The string.
   * @returns {void}
   */
  _WriteChar(value)
  {
    this._AddScalarEvent(value, YAML_DOUBLE_QUOTED_SCALAR_STYLE);
  }

  /**
   * `WriteVectorBegin(size)`: starts a block sequence.
   *
   * Carbon: YamlWriter::WriteVectorBegin (blue/src/YamlWriter.cpp:272-276)
   *
   * @adapted the event is a sequence node; libyaml uses `implicit` only to write a tag, and there is none
   * @param {number} size The number of items; unused, as in Carbon.
   * @returns {void}
   */
  _WriteVectorBegin(size)
  {
    const evt = new YAMLSeq();
    evt.flow = YAML_ANY_SEQUENCE_STYLE;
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
   * @adapted Carbon's AddEvent makes an empty event for its caller to fill; here the caller makes the event's node and
   *   it goes where libyaml's emitter puts the event: the document's value, an item of the open sequence, or the open
   *   mapping's next key or value, a key waiting as a pair with no value. A start event's node, a mapping or a
   *   sequence, is then where the next nodes go, until its end event pops it from `_events`.
   * @param {YAMLMap|YAMLSeq|Scalar|Alias} node The event's node.
   * @returns {void}
   */
  _AddEvent(node)
  {
    const parent = this._events[this._events.length - 1];
    if (isDocument(parent))
    {
      parent.contents = node;
    }
    else if (isSeq(parent))
    {
      parent.items.push(node);
    }
    else
    {
      const pair = parent.items[parent.items.length - 1];
      if (pair !== undefined && pair.value === null)
      {
        pair.value = node;
      }
      else
      {
        parent.items.push(new Pair(node, null));
      }
    }

    if (isCollection(node))
    {
      this._events.push(node);
    }
  }

  /**
   * `AddScalarEvent(value, style = YAML_ANY_SCALAR_STYLE)`: a scalar.
   *
   * Carbon: YamlWriter::AddScalarEvent (blue/src/YamlWriter.cpp:303-313)
   *
   * @adapted the style is the node's format, which picks the tag that writes its text; the node carries no implicit
   *   flags: libyaml uses them only to write a tag, and Carbon's scalars have none. JavaScript strings are cut at
   *   their first NUL, matching libyaml's length=-1 C-string input; null still reaches the emitter (CE-276).
   * @param {string|null} value The text.
   * @param {string|null} [style=YAML_ANY_SCALAR_STYLE] The style.
   * @returns {void}
   */
  _AddScalarEvent(value, style = YAML_ANY_SCALAR_STYLE)
  {
    if (value !== null)
    {
      const end = value.indexOf("\0");
      if (end !== -1)
      {
        value = value.slice(0, end);
      }
    }
    const scalar = new Scalar(value);
    scalar.format = style;
    this._AddEvent(scalar);
  }

  /**
   * `AddMappingStartEvent()`: starts a block mapping.
   *
   * Carbon: YamlWriter::AddMappingStartEvent (blue/src/YamlWriter.cpp:315-320)
   *
   * @adapted the event is a mapping node, which the next events go into until AddMappingEndEvent
   * @returns {YAMLMap} The event.
   */
  _AddMappingStartEvent()
  {
    const event = new YAMLMap();
    this._AddEvent(event);
    return event;
  }

  /**
   * `WriteIRoot(const IRoot& instance, IRoot* defaultInstance)`: the object as a mapping: its type, its metadata,
   * then its members.
   *
   * Carbon: YamlWriter::WriteIRoot (blue/src/YamlWriter.cpp:322-346)
   *
   * @adapted every JavaScript object is weakly holdable, so Carbon's IWeakObject cast passes (a known departure that stays);
   *   the metadata's order is the store's, where Carbon's is its unordered map's
   * @param {object} instance The object.
   * @param {object|null} defaultInstance The object it is compared with, or null.
   * @returns {void}
   */
  _WriteIRoot__DefaultInstance(instance, defaultInstance)
  {
    this._classEventMap.set(instance, this._AddMappingStartEvent());

    this._AddScalarEvent("type");
    const info = ClassInfo.exposeToBlue(instance.constructor);
    this._AddScalarEvent(info.replaces ?? info.classId);

    const metadata = BeObjectMetadata.GetMetadata(instance);
    if (metadata !== null)
    {
      this._AddScalarEvent(BLUE_OBJECT_METADATA_KEY);
      this._AddMappingStartEvent();
      for (const key of Object.keys(metadata))
      {
        this._AddScalarEvent(key, YAML_DOUBLE_QUOTED_SCALAR_STYLE);
        this._AddScalarEvent(metadata[key], YAML_DOUBLE_QUOTED_SCALAR_STYLE);
      }
      this._AddMappingEndEvent();
    }
    this._WriteMembers(instance, defaultInstance);

    this._AddMappingEndEvent();
  }

  /**
   * `WriteIRoot(const IRoot* instance)`: `null`, an alias of the object when it was written before, or the object.
   *
   * Carbon: YamlWriter::WriteIRoot (blue/src/YamlWriter.cpp:348-382)
   *
   * @adapted the anchor is the mapping node's, set when the object is written a second time, as Carbon sets it on the
   *   mapping's start event
   * @param {object|null} instance The object.
   * @returns {void}
   */
  _WriteIRoot(instance)
  {
    // Note that we never add NULL to the class-anchor map because that would be just silly.
    if (instance === null)
    {
      this._AddScalarEvent("null");
      return;
    }

    // Carbon queries IRoot for the object's canonical pointer; a JavaScript object is its own identity.
    const theRawRoot = instance;

    const event = this._classEventMap.get(theRawRoot);
    if (event !== undefined)
    {
      // We've already written this class, use alias.
      // First determine if we have an anchor already:
      if (event.anchor === undefined)
      {
        // Create anchor
        event.anchor = "ID" + this._anchorNumber++;
      }

      this._AddAliasEvent(event.anchor);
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
   * `WriteFloatSequence(values, count)`: a flow sequence of the floats, `%g` each.
   *
   * Carbon: YamlWriter::WriteFloatSequence (blue/src/YamlWriter.cpp:389-399)
   *
   * @adapted the values are floats, so each is rounded to one (`Math.fround`); `sprintf_s` is FormatGeneral; the start
   *   event is a sequence node, and the end pops it
   * @param {ArrayLike<number>} values The values.
   * @param {number} count How many.
   * @returns {void}
   */
  _WriteFloatSequence(values, count)
  {
    const evt = new YAMLSeq();
    evt.flow = YAML_FLOW_SEQUENCE_STYLE;
    this._AddEvent(evt);
    for (let i = 0; i < count; ++i)
    {
      const buffer = FormatGeneral(Math.fround(values[i]));
      this._AddScalarEvent(buffer);
    }
    this._events.pop();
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
   * @adapted the event is an alias node
   * @param {string} anchor The anchor.
   * @returns {void}
   */
  _AddAliasEvent(anchor)
  {
    this._AddEvent(new Alias(anchor));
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
   * `WriteFloatArray(values, numValues)`: a flow sequence of the floats, WriteFloat each.
   *
   * Carbon: YamlWriter::WriteFloatArray (blue/src/YamlWriter.cpp:416-428)
   *
   * @adapted the start event is a sequence node, and the end pops it
   * @param {ArrayLike<number>} values The values.
   * @param {number} numValues How many.
   * @returns {void}
   */
  _WriteFloatArray(values, numValues)
  {
    const evt = new YAMLSeq();
    evt.flow = YAML_FLOW_SEQUENCE_STYLE;
    this._AddEvent(evt);

    for (let i = 0; i < numValues; ++i)
    {
      this._WriteFloat(values[i]);
    }

    this._events.pop();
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
   *   (`ConvertToCarbon`), where Carbon reads the item at `m_offset`: a value, or an array of its components (a
   *   FLOAT32x4 component is four of its floats). The layout has no FLOAT16 or FLOAT32x4 field yet, so those cases
   *   are not reached. A start event is a sequence node, and its end pops it.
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

    let evt = new YAMLSeq();
    evt.flow = YAML_FLOW_SEQUENCE_STYLE;
    this._AddEvent(evt);

    for (let ix = 0; ix < sd.length; ++ix)
    {
      const memberDef = sd[ix];
      evt = new YAMLSeq();
      evt.flow = YAML_FLOW_SEQUENCE_STYLE;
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
      evt = new YAMLSeq();
      evt.flow = YAML_FLOW_SEQUENCE_STYLE;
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
        const member = field.variable.ConvertToCarbon(field, holder[field.index < 0 ? field.key : field.index]);

        if (size > 1)
        {
          evt = new YAMLSeq();
          evt.flow = YAML_FLOW_SEQUENCE_STYLE;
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
              this._WriteFloat(BlueStructureList.blueFloat16To32(Component(member, size, compIx)));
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
   * Ours (IRootWriter's seam): a wrapped math member, written as Carbon writes the member's embedded wrapper object
   * (IRootWriter.cpp:108-139, `WriteIRoot( *var, defaultVar )`): the wrapper's record, as an embedded object of the
   * wrapper class (WriteEmbeddedRecord).
   *
   * Modelled on: IRootWriter::WriteMembers, its IROOT case (blue/src/IRootWriter.cpp:108-139)
   *
   * @adapted the wrapper is never instantiated: the member holds the storage, and the wrapper's
   *   static `writeWrapped` gives the record of its members, less those equal to the default's when defaults are skipped
   * @param {object} entry The member's row (`entry.wrapped` is the wrapper class).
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
   * Ours: a wrapped math member's record, written as Carbon writes the member's embedded wrapper object, WriteIRoot of
   * it: a mapping of the wrapper's `type`, then each member the record holds, in the wrapper's row order, written as
   * WriteMembers writes its type (IRootWriter.cpp:71-218), as YamlReader's `embeddedReaders` reads it.
   *
   * Modelled on: YamlWriter::WriteIRoot (blue/src/YamlWriter.cpp:322-346)
   *
   * @adapted the wrapper is never instantiated: the record its `writeWrapped` gives stands for the
   *   embedded object, its members less those equal to the default's when defaults are skipped, as WriteMembers skips
   *   them. The object has no metadata, and nothing refers to it, so it has no place in `_classEventMap`. A value
   *   comes from its row's BlueVariable (`ConvertToCarbon`), as WriteMembers' do. The failure log names the class
   *   without a module, which a JavaScript class does not have.
   * @param {string} className The wrapper class's name.
   * @param {Object<string, number>} record The members to write, by exposed name.
   * @param {object} definition The wrapper class's ClassInfo.
   * @returns {void}
   */
  _WriteEmbeddedRecord(className, record, definition)
  {
    this._AddMappingStartEvent();

    this._AddScalarEvent("type");
    this._AddScalarEvent(className);

    for (const it = BlueMemberIterator.create__ClassInfo(definition); !it.Eof(); it.Next())
    {
      const entry = it.Entry();
      if (!(entry.name in record))
      {
        continue;
      }
      this._WriteMemberName(entry.name);

      const value = entry.variable.ConvertToCarbon(entry, record[entry.name]);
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

    this._AddMappingEndEvent();
  }
}

// m_skipDefaults is IRootWriter's (IRootWriter.h:87-89); YamlWriter exposes it (YamlWriter_Blue.cpp:15-21).
meta.decorateField(YamlWriter, "_skipDefaults", type.boolean);
be.define({
  name: "YamlWriter",
  inherit: [ IRootWriter ],
  interfaces: [ YamlWriter ],
  members: [
    [ be.ATTR, "skipDefaults", be.READWRITE, "_skipDefaults" ],
    [ be.METHOD, "WriteObjectToString", be.WRAP ],
    [ be.METHOD, "WriteObjectToStream", be.WRAP ],
    [ be.METHOD, "WriteObjectToFile", be.WRAP ]
  ],
})(YamlWriter);

/**
 * `TrimTrailingZeroes(buffer)`: drops the zeroes after the last decimal point, keeping one digit after it. Carbon
 * prints floats with `%f`, as `e` notation troubles Python's yaml module, and `%f` has no maximum number of digits.
 *
 * Carbon: TrimTrailingZeroes (blue/src/YamlWriter.cpp:109-142)
 *
 * @adapted a JavaScript string is immutable, so the trimmed text is returned where Carbon writes the terminator into
 *   the buffer
 * @param {string} buffer The text.
 * @returns {string} The text, trimmed.
 */
function TrimTrailingZeroes(buffer)
{
  let decimalPoint = -1;
  let p;
  for (p = 0; p < buffer.length; ++p)
  {
    if (buffer[p] === ".")
    {
      decimalPoint = p;
    }
  }

  // p is now at the zero terminator
  if (decimalPoint !== -1)
  {
    --p;
    while (p > decimalPoint + 1)
    {
      if (buffer[p] === "0")
      {
        --p;
      }
      else
      {
        break;
      }
    }
    return buffer.substring(0, p + 1);
  }
  return buffer;
}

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

/** libyaml's short escapes in a double-quoted scalar, by code point. */
const DOUBLE_QUOTED_ESCAPES = new Map([
  [ 0x00, "0" ], [ 0x07, "a" ], [ 0x08, "b" ], [ 0x09, "t" ], [ 0x0A, "n" ], [ 0x0B, "v" ], [ 0x0C, "f" ], [ 0x0D, "r" ],
  [ 0x1B, "e" ], [ 0x22, "\"" ], [ 0x5C, "\\" ], [ 0x85, "N" ], [ 0xA0, "_" ], [ 0x2028, "L" ], [ 0x2029, "P" ]
]);

/**
 * Ours: the text libyaml writes for a double-quoted scalar with unicode off, as Carbon's emitter has it
 * (YamlWriter.cpp:62-65). libyaml escapes a character that is not printable, not ASCII while unicode is off, a byte
 * order mark, a line break, `"` or `\`: with unicode off, every character outside 0x20-0x7E, and `"` and `\`. The
 * escape is its short one where it has one (DOUBLE_QUOTED_ESCAPES), else `\x`, `\u` or `\U` and the code in two, four
 * or eight upper-case hex digits. libyaml also breaks the text at a space past column 80, which this does not
 * (YAML_EMITTER_OPTIONS, `lineWidth`).
 *
 * Modelled on: yaml_emitter_write_double_quoted_scalar (libyaml 0.2.5, src/emitter.c)
 *
 * @param {string} value The string.
 * @returns {string} The scalar's text, its quotes included.
 */
function DoubleQuotedScalarText(value)
{
  let text = "\"";
  for (const character of value)
  {
    const code = character.codePointAt(0);
    if (code >= 0x20 && code <= 0x7E && code !== 0x22 && code !== 0x5C)
    {
      text += character;
    }
    else if (DOUBLE_QUOTED_ESCAPES.has(code))
    {
      text += "\\" + DOUBLE_QUOTED_ESCAPES.get(code);
    }
    else
    {
      const [ prefix, width ] = code <= 0xFF ? [ "x", 2 ] : code <= 0xFFFF ? [ "u", 4 ] : [ "U", 8 ];
      text += "\\" + prefix + code.toString(16).toUpperCase().padStart(width, "0");
    }
  }
  return text + "\"";
}

/**
 * Ours: stands for the C runtime's `sprintf_s( buffer, "%.<precision>f", value )`: the exact value in fixed notation,
 * rounded to `precision` decimals, a halfway value to even; `inf`, `-inf` and `nan` as the Microsoft runtime prints them
 * (a NaN's sign is not kept). JavaScript's toFixed rounds a halfway value up and gives exponents from 10^21.
 *
 * @param {number} value The value.
 * @param {number} precision The number of decimals.
 * @returns {string} The text.
 */
function FormatFixed(value, precision)
{
  if (Number.isNaN(value))
  {
    return "nan";
  }
  const sign = value < 0 || Object.is(value, -0) ? "-" : "";
  const magnitude = Math.abs(value);
  if (magnitude === Infinity)
  {
    return sign + "inf";
  }
  const text = magnitude < 1e21 ? magnitude.toFixed(precision) : BigInt(magnitude).toString() + "." + "0".repeat(precision);
  return sign + RoundTieToEven(text, magnitude, -precision);
}

/**
 * Ours: stands for the C runtime's `sprintf_s( buffer, "%g", value )`: six significant digits, in `e` notation (an
 * exponent of at least two digits) when the exponent is below -4 or above 5, otherwise fixed, without trailing zeroes
 * or a bare decimal point; a halfway value rounds to even.
 *
 * @param {number} value The value.
 * @returns {string} The text.
 */
function FormatGeneral(value)
{
  if (Number.isNaN(value))
  {
    return "nan";
  }
  const sign = value < 0 || Object.is(value, -0) ? "-" : "";
  const magnitude = Math.abs(value);
  if (magnitude === Infinity)
  {
    return sign + "inf";
  }
  const [ digits, exponentText ] = magnitude.toExponential(5).split("e");
  const exponent = Number(exponentText);
  if (exponent < -4 || exponent >= 6)
  {
    const mantissa = DropZeroes(RoundTieToEven(digits, magnitude, exponent - 5));
    return sign + mantissa + "e" + (exponent < 0 ? "-" : "+") + String(Math.abs(exponent)).padStart(2, "0");
  }
  return sign + DropZeroes(FormatFixed(magnitude, 5 - exponent));
}

/**
 * Ours: `%g`'s trimming: the zeroes after a decimal point, and the point when nothing follows it.
 *
 * @param {string} text The digits.
 * @returns {string} The digits, trimmed.
 */
function DropZeroes(text)
{
  return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text;
}

/**
 * Ours: `text`, `magnitude` rounded at the digit worth 10^`exponent` by JavaScript, with a halfway value rounded to even
 * as the C runtime rounds it, where JavaScript rounds it up. Exactly halfway, the value is an odd multiple of half that
 * digit; rounded up, its last digit is odd unless the rounding carried, so the even one is one less.
 *
 * @param {string} text The rounded digits.
 * @param {number} magnitude The value, not negative.
 * @param {number} exponent The power of ten of the last digit.
 * @returns {string} The digits.
 */
function RoundTieToEven(text, magnitude, exponent)
{
  let halfway = false;
  if (exponent <= 0)
  {
    // An odd multiple of 10^exponent / 2 has exactly 1 - exponent binary fraction digits.
    const scaled = magnitude * 2 ** (1 - exponent);
    halfway = Number.isInteger(scaled) && scaled % 2 === 1;
  }
  else if (Number.isInteger(magnitude))
  {
    const unit = 10n ** BigInt(exponent);
    const twice = BigInt(magnitude) * 2n;
    halfway = twice % unit === 0n && (twice / unit) % 2n === 1n;
  }

  const last = text.charCodeAt(text.length - 1) - 48;
  return halfway && last % 2 === 1 ? text.slice(0, -1) + String(last - 1) : text;
}
