// Modelled on: YamlReader (blue/src/YamlReader.h, YamlReader.cpp), through src/blue/formats/yaml/YamlReader.js, of
// which this file is a copy.
//
// Ours: the reader of Graph files, which are Red's document as JSON. It differs from YamlReader.js only where Graph's
// shape allows: the tree is `GraphReader.parseJSON`'s, an object's type
// key is `_type`, its anchor is `_id` and an alias is `{ "_ref": id }`, values are in the JSON form, and our exposed
// rows are found as Carbon's are. Each method that differs says how in a `Graph:` line.
//
// JSON values are touched only in the statics at the end of the class (`parseStream` to `countEvents`); every other
// method sees a node's event type and asks those statics for the rest.
import { IBlueObjectBuilder } from "../../interfaces/IBlueObjectBuilder.js";
import { ICacheable } from "../../interfaces/ICacheable.js";
import { IBlueObjectProxy } from "../../interfaces/IBlueObjectProxy.js";
import { BLUE_OBJECT_METADATA_KEY } from "../../interfaces/IBlueObjectMetadata.js";
import { IRootReader } from "../../format/IRootReader.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { INotify } from "#exposure/interfaces/INotify";
import { BlueClasses } from "#exposure/BlueClasses";
import { BeObjectMetadata } from "../../services/BlueObjectMetadata.js";
import { blue } from "../../blue.js";
import { BeClasses } from "#exposure/registry";
import { ClassInfo } from "#exposure/ClassInfo";
import { ClassInfoCompile } from "#exposure/ClassInfoCompile";
import { BlueStructureDefinition } from "#exposure/BlueStructureDefinition";
import { BlueVariable } from "#exposure/BlueVariable";
import { meta, type } from "#schema";
import { BLUELISTEVENT, BlueStructureDataType, VARTYPE } from "#consts/blue";
import { beMapMemberOffset } from "#exposure/blueUtil";
import * as CcpLog from "#logging";
import { BeTimer } from "#exposure/BeTimer";
import { IRootReaderBase } from "../../format/IRootReaderBase.js";
import { IRootReaderException } from "../../format/IRootReaderException.js";
import { InvalidAttributeException } from "../../format/InvalidAttributeException.js";
import { Base64 } from "../../format/Base64.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { BlueStatistics } from "../../services/BlueStatistics.js";

const BEQI_SILENT = BlueClasses.BLUEQIOPT.BEQI_SILENT;

const {
  DT_INT8, DT_INT16, DT_INT32, DT_FLOAT16, DT_FLOAT32, DT_SHAREDSTRING, DT_FLOAT32x4, DT_BOOL8,
  DT_TYPE_MASK, DT_UNSIGNED_BIT, DT_SIZE_OFFSET, DT_SIZE_MASK
} = BlueStructureDataType;

// libyaml's `yaml_event_type_t`, in the order of Carbon's `s_event2string` (YamlReader.cpp:27-39).
const YAML_NO_EVENT = 0;
const YAML_STREAM_END_EVENT = 2;
const YAML_ALIAS_EVENT = 5;
const YAML_SCALAR_EVENT = 6;
const YAML_SEQUENCE_START_EVENT = 7;
const YAML_SEQUENCE_END_EVENT = 8;
const YAML_MAPPING_START_EVENT = 9;

/** The item types a std::vector holds objects of: written and read as the file's objects. */
const OBJECT_ITEM_TYPES = new Set([ VARTYPE.IROOT, VARTYPE.IROOTPTR, VARTYPE.IROOTWEAKREF ]);
const YAML_MAPPING_END_EVENT = 10;

// libyaml's `yaml_scalar_style_t`.
const YAML_PLAIN_SCALAR_STYLE = 1;
const YAML_SINGLE_QUOTED_SCALAR_STYLE = 2;
const YAML_DOUBLE_QUOTED_SCALAR_STYLE = 3;

/**
 * `s_event2string`: an event type's name, for messages.
 *
 * Carbon: s_event2string (blue/src/YamlReader.cpp:27-39)
 *
 * @type {string[]}
 */
const s_event2string = [
  "NO_EVENT",
  "STREAM_START_EVENT",
  "STREAM_END_EVENT",
  "DOCUMENT_START_EVENT",
  "DOCUMENT_END_EVENT",
  "ALIAS_EVENT",
  "SCALAR_EVENT",
  "SEQUENCE_START_EVENT",
  "SEQUENCE_END_EVENT",
  "MAPPING_START_EVENT",
  "MAPPING_END_EVENT"
];

const utf8 = new TextEncoder();

/**
 * Where the reader is in the parsed tree: a mapping, a sequence or the stream, the nodes it holds and the next of
 * them. A mapping's nodes are each key and then its value, in one flat run, as libyaml gives their events; the end of
 * the run is where Carbon sees the mapping's or sequence's END event.
 *
 * @typedef {object} YamlReaderPosition
 * @property {object|null} node The mapping or sequence; null for the stream.
 * @property {object[]} nodes The nodes held.
 * @property {number} index The next of `nodes`.
 * @property {number} end The `yaml_event_type_t` libyaml gives at the end: a mapping's, a sequence's or the stream's.
 * @property {YamlReaderPosition|null} parent The position this one was entered from.
 */

/**
 * What `parseStream` makes of a file, standing for libyaml's `yaml_parser_t`.
 *
 * @typedef {object} YamlReaderParser
 * @property {YamlReaderPosition} position Where the parser has got to: the stream, which holds the root node of each
 *   document, or a mapping or sequence inside one.
 * @property {string|null} problem Why the file did not parse, or null.
 * @property {null} lineCounter None: `JSON.parse` gives no positions.
 */

/**
 * `GraphReader`: constructs Blue objects from Graph files. Ours: Carbon has no such class.
 *
 * Modelled on: YamlReader (blue/src/YamlReader.h:31-226)
 *
 * It is YamlReader.js copied: the reader is at a position in a mapping, a sequence or the stream of the parsed tree,
 * `GetNextEvent` takes the next node there, and every method reads as Red's does. The tree is `JSON.parse`'s, so a file
 * is one document, a repeated key keeps its last value, a key that is an integer comes before an object's other
 * keys, `_type` included, and a message has no line. A `__proto__` key is an ordinary key: `JSON.parse` makes it an own
 * property, the reader takes keys and values as nodes and assigns none into an object of its own, and the metadata
 * service keeps its keys in a table with no prototype. Values are in the JSON form and
 * go to the member's BlueVariable as they are.
 */
export class GraphReader extends IBlueObjectBuilder
{
  /**
   * `m_parser`: the file being read, parsed, or null when no read is running.
   *
   * @type {YamlReaderParser|null}
   */
  _parser = null;

  /**
   * `m_event`: the node last taken, or null: none yet, or the end of a mapping, a sequence or the stream.
   *
   * @type {object|null}
   */
  _event = null;

  /**
   * `m_event->type`: the `yaml_event_type_t` libyaml gives where the node last taken starts, or for the end taken.
   *
   * @type {number}
   */
  _eventType = YAML_NO_EVENT;

  /**
   * Ours: the mapping or sequence whose end was last taken, for a message's line.
   *
   * @type {object|null}
   */
  _endNode = null;

  /**
   * `m_pushedEvent`: the event `GetNextEvent` gives again.
   *
   * @type {object|null}
   */
  _pushedEvent = null;

  /**
   * `m_pushedEvent->type`.
   *
   * @type {number}
   */
  _pushedEventType = YAML_NO_EVENT;

  /**
   * `m_hasPushedEvent`.
   *
   * @type {boolean}
   */
  _hasPushedEvent = false;

  /**
   * `m_anchorClassMap`: the objects read so far that have an anchor, by anchor id.
   *
   * @type {Map<bigint, object|null>}
   */
  _anchorClassMap = new Map();

  /**
   * `m_eventList`: the file read for caching: its documents' root nodes, where Carbon keeps every event. Null when
   * nothing is cached, where Carbon's list is empty; a cached file's list is never empty in Carbon (it holds the
   * stream's start and end at least), so an array here, even an empty one, is a cached file.
   *
   * @type {object[]|null}
   */
  _eventList = null;

  /**
   * `m_currentEvent`: where the reader is in the cached file. An uncached read's position is the parser's.
   *
   * @type {YamlReaderPosition|null}
   */
  _currentEvent = null;

  /**
   * `m_objectMarkers`: where each object `CreateObject` builds starts: its node, where Carbon keeps its first event.
   *
   * @type {object[]}
   */
  _objectMarkers = [];

  /**
   * `m_fileName`: the file's name, for messages.
   *
   * @type {string}
   */
  _fileName = "";

  /**
   * `m_errorMessage`: the last error message.
   *
   * @type {string}
   */
  _errorMessage = "";

  /**
   * `m_isStrict`: if set, unrecognized classes and attributes are errors and an exception is thrown; otherwise a
   * warning is written to the log.
   *
   * @type {boolean}
   */
  _isStrict = false;

  /**
   * `m_doInitialize`: whether Initialize is called on the objects created.
   *
   * @type {boolean}
   */
  _doInitialize = true;

  /**
   * `m_timeSlice`: the maximum time slice for CreateObjectWithYield, in seconds.
   *
   * @type {number}
   */
  _timeSlice = Math.fround(0.005);

  /**
   * `m_allowYield`: whether the build running may yield; true while a CreateObjectWithYield build is under way, which
   * another build waits for.
   *
   * @type {boolean}
   */
  _allowYield = false;

  /**
   * `m_timeSinceYield`: the time since the build last yielded.
   *
   * @type {BeTimer}
   */
  _timeSinceYield = new BeTimer();

  /**
   * `YR_YIELD_BEHAVIOR` (blue/src/YamlReader.h:73).
   */
  static YR_YIELD_BEHAVIOR = {
    YR_DONT_ALLOW_YIELD: 0,
    YR_ALLOW_YIELD: 1
  };

  /**
   * Drops the cached events held by our Graph reader before graph ending.
   *
   * @adapted GraphReader is ours; cached JSON events are released by OnDestruct, not a Carbon destructor.
   * @param {object} [options] What Destruct was given; unused.
   */
  OnDestruct(options)
  {
    this._ClearCachedEvents();
  }

  /**
   * `YamlReadFromStreamStatic(data, buffer, size, size_read)`: libyaml's read callback.
   *
   * Carbon: YamlReader::YamlReadFromStreamStatic (blue/src/YamlReader.cpp:96-99)
   *
   * @notSupported the file's bytes are parsed whole, so no parser asks for them a buffer at a time
   * @returns {never}
   * @throws {Error} Always.
   */
  static yamlReadFromStreamStatic()
  {
    throw new Error("GraphReader.yamlReadFromStreamStatic: the file's bytes are parsed whole; there is no read callback.");
  }

  /**
   * `YamlReadFromStream(buffer, size, size_read)`: reads the next bytes of the stream for libyaml.
   *
   * Carbon: YamlReader::YamlReadFromStream (blue/src/YamlReader.cpp:101-105)
   *
   * @notSupported the file's bytes are parsed whole, so no parser asks for them a buffer at a time
   * @returns {never}
   * @throws {Error} Always.
   */
  _YamlReadFromStream()
  {
    throw new Error("GraphReader._YamlReadFromStream: the file's bytes are parsed whole; there is no read callback.");
  }

  /**
   * `ReadFromStream(stream)`: reads the object the file holds, or null; GetErrorMessage then says why. Every mapping
   * the pump meets is read as an object, and the last is the one returned.
   *
   * Carbon: YamlReader::ReadFromStream (blue/src/YamlReader.cpp:107-158)
   *
   * Bug (YamlReader.cpp:107-155; Carbon known defect CE-213): the anchor map is not cleared, so an alias can resolve
   * to an object an earlier stream defined.
   * Bug (YamlReader.cpp:113-119, 439-443; Carbon known defect CE-277): on a reader that has read a file for caching,
   * GetNextEvent takes from the cached file, so this reads that file again from where its reading was left, and
   * `stream` is never read. Straight after ReadForCachingFromStream that is the cached file's first object. Where
   * the cached reading was left at its end Carbon reads past its event list; here the stream's end is given again and
   * the read fails with "mapping start event not found".
   *
   * @adapted the stream is the file's bytes, parsed whole here (class). The documents' roots are side by side in the
   *   stream, with none of libyaml's DOCUMENT_START and DOCUMENT_END events between them, so a read that has lost its
   *   place at the end of a document goes on into the next, where Carbon's stops at the DOCUMENT_END. Graph: a file is
   *   one JSON value, so it has one document, and a message that names the event says STREAM_END_EVENT where Red's
   *   Carbon says DOCUMENT_END_EVENT
   * @param {Uint8Array} stream The file's bytes.
   * @returns {object|null} The object, or null.
   */
  ReadFromStream(stream)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:109).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadFromStream");
    try
    {
      let ret = null;

      // Ensure state from previous runs is not interfering. It is not enough
      // to clear this after parsing as errors are reported via exception handling

      this._parser = GraphReader.parseStream(stream);

      try
      {
        let foundStart = false;

        // pump the parser
        while (!this._IsParserExhausted())
        {
          this._GetNextEvent();

          if (this._eventType === YAML_MAPPING_START_EVENT)
          {
            foundStart = true;
            // No build is allowed to yield here, so the read's first step is the whole of it.
            ret = this._ReadIRootClassInternal().next().value;
          }
        }

        if (!foundStart)
        {
          this._ReportError("mapping start event not found");
        }
      }
      catch (e)
      {
        // @adapted JavaScript catches every error; testing its class is C++'s catch of IRootReaderException.
        if (!(e instanceof IRootReaderException)) throw e;
        ret = null;
        this._errorMessage = e.message;
      }

      this._event = null;
      this._eventType = YAML_NO_EVENT;
      this._endNode = null;
      this._parser = null;

      return ret;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadForCachingFromStream(stream)`: reads the file and keeps it, so that CreateObject can build its object, more
   * than once. The first mapping in the stream is object marker 0.
   *
   * Carbon: YamlReader::ReadForCachingFromStream (blue/src/YamlReader.cpp:160-245)
   *
   * Bug (YamlReader.cpp:164, 229; Carbon known defect CE-269): the object markers are not cleared with the cached
   * events, so a second read for caching leaves the first read's markers in front of its own; Carbon's then point
   * into freed events, ours at the first file's nodes.
   *
   * @adapted the stream is the file's bytes, parsed whole here; what is kept is the tree, and a marker is a node
   *   (class). Taking a node cannot fail, so Carbon's second catch (:236-240) goes
   * @param {Uint8Array} stream The file's bytes.
   * @returns {boolean} Whether the file holds an object.
   */
  ReadForCachingFromStream(stream)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:162).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadForCachingFromStream");
    try
    {
      this._ClearCachedEvents();

      this._parser = GraphReader.parseStream(stream);

      let ok = false;
      try
      {
        // pump the parser
        if (this._parser.problem !== null)
        {
          this._ReportError(this._parser.problem);
        }
        this._eventList = this._parser.position.nodes;
        ok = true;
      }
      catch (e)
      {
        // @adapted JavaScript catches every error; testing its class is C++'s catch of IRootReaderException.
        if (!(e instanceof IRootReaderException)) throw e;
        this._errorMessage = e.message;
        this._ClearCachedEvents();
      }

      // Take care not to leave m_event set - it is needed for IsParserExhausted
      this._event = null;
      this._eventType = YAML_NO_EVENT;
      this._endNode = null;

      this._parser = null;

      if (ok && this._eventList !== null)
      {
        this._currentEvent = { node: null, nodes: this._eventList, index: 0, end: YAML_STREAM_END_EVENT, parent: null };
        while (CurrentEventType(this._currentEvent) !== YAML_STREAM_END_EVENT && CurrentEventType(this._currentEvent) !== YAML_MAPPING_START_EVENT)
        {
          this._GetNextEvent();
        }

        this._event = null;
        this._eventType = YAML_NO_EVENT;
        this._endNode = null;
        if (CurrentEventType(this._currentEvent) !== YAML_STREAM_END_EVENT)
        {
          this._objectMarkers.push(this._currentEvent.nodes[this._currentEvent.index]);

          // We've got a valid red file
          return true;
        }
      }

      // If we get here, the file is invalid or empty
      return false;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `CreateObjectHelper(objectMarker, callingProxy, yieldBehavior)`: builds the object a marker points at, from the
   * file read for caching. While a build that may yield is under way, another that may yield waits for it to end, and
   * one that may not gets null, logged unless a proxy asked, as a proxy asks again (:263-299).
   *
   * Carbon: YamlReader::CreateObjectHelper (blue/src/YamlReader.cpp:247-333)
   *
   * @adapted JavaScript has no stackful coroutines: a generator, which yields where Carbon's tasklet does, and whose
   *   caller stands in for the tasklet: `PyOS->CanYield()` (:261) is whether the caller can resume the build, which only
   *   CreateObjectWithYield's can, none is killed (TaskletKilledException, :320-324), and Carbon's check that a tasklet
   *   is not waiting for its own build (:285-289) is not ported: a LoadObject made during a build queues a build of its
   *   own, which waits for this one, so an object whose Initialize loads its own file builds again after each build
   *   without end, where Carbon logs that the object references itself and returns null. The reader's state is reset
   *   on every way out, as Carbon resets it after its catches (:326-328). A marker is its object's node alone, so the
   *   position holds that node and then the stream's end, where Carbon's iterator goes on into the events after the object (:308). A read
   *   that has lost its place at the object's end differs: cached, with `m` a float array member of a size other than
   *   3 or 4, a proxy holding `object:` of `type: X`, `bogus: m`, followed by the proxy's own `name: foo`, sets X's
   *   `name` to "foo" in Carbon and stops at the stream's end here
   * @param {number} objectMarker The marker.
   * @param {object|null} callingProxy The proxy asking, or null.
   * @param {number} yieldBehavior A `YR_YIELD_BEHAVIOR`: whether the caller can resume the build.
   * @returns {Generator<boolean|undefined, object|null>} The build, which yields true while it waits for another; its
   *   value is the object, or null.
   */
  *_CreateObjectHelper(objectMarker, callingProxy, yieldBehavior)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:249).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::CreateObjectHelper");
    try
    {
      // CCP_ASSERT( objectMarker < m_objectMarkers.size() ) is compiled out of the release build.

      const taskletCantYield = yieldBehavior !== GraphReader.YR_YIELD_BEHAVIOR.YR_ALLOW_YIELD;

      if (this._allowYield)
      {
        // If m_allowYield is true and we get to this point it's because
        // another tasklet is calling CreateObject for the same .red file.
        // We have to yield until the first one is done. If the new caller
        // can't block, we're in trouble.
        if (taskletCantYield)
        {
          if (callingProxy === null)
          {
            // If this CreateObject request comes from a proxy object we silently
            // return NULL and rely on it to try again.
            CcpLog.CCP_LOGERR("Trying to create an object from '%S' on a non-yielding"
              + "tasklet while another tasklet is still creating an object from it.", this._fileName);
          }
          return null;
        }

        // A waiting build yields true, so the queue resuming it can tell it from a build under way.
        while (this._allowYield)
        {
          yield true;
        }
      }

      this._allowYield = !taskletCantYield;
      this._timeSinceYield.Reset();

      this._currentEvent = { node: null, nodes: [ this._objectMarkers[objectMarker] ], index: 0, end: YAML_STREAM_END_EVENT, parent: null };

      let ret = null;
      try
      {
        ret = yield* this._ReadIRootClass();
      }
      catch (exc)
      {
        // @adapted JavaScript catches every error; testing its class is C++'s catch of IRootReaderException.
        if (!(exc instanceof IRootReaderException)) throw exc;
        this._errorMessage = exc.message;
        ret = null;
      }
      finally
      {
        this._event = null;
        this._eventType = YAML_NO_EVENT;
        this._endNode = null;
        this._anchorClassMap.clear();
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
   * `CreateObjectWithYield(objectMarker, callingProxy)`: builds the object a marker points at.
   *
   * Carbon: YamlReader::CreateObjectWithYield (blue/src/YamlReader.cpp:335-340)
   *
   * @adapted JavaScript has no stackful coroutines: returns the build as a generator, which yields where Carbon yields
   *   its tasklet, and which the caller resumes until it is done
   * @param {number} objectMarker The marker.
   * @param {object|null} callingProxy The proxy asking, or null.
   * @returns {Generator<boolean|undefined, object|null>} The build, which yields true while it waits for another;
   *   its value is the object, or null, when GetErrorMessage says why.
   */
  *CreateObjectWithYield(objectMarker, callingProxy)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:337).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::CreateObjectWithYield");
    try
    {
      return yield* this._CreateObjectHelper(objectMarker, callingProxy, GraphReader.YR_YIELD_BEHAVIOR.YR_ALLOW_YIELD);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `CreateObject(objectMarker, callingProxy)`: builds the object a marker points at.
   *
   * Carbon: YamlReader::CreateObject (blue/src/YamlReader.cpp:342-347)
   *
   * @implemented
   * @param {number} objectMarker The marker.
   * @param {object|null} callingProxy The proxy asking, or null.
   * @returns {object|null} The object, or null; GetErrorMessage then says why.
   */
  CreateObject(objectMarker, callingProxy)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:344).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::CreateObject");
    // A build that may not yield never does, so its first step is the whole of it.
    const object = this._CreateObjectHelper(objectMarker, callingProxy, GraphReader.YR_YIELD_BEHAVIOR.YR_DONT_ALLOW_YIELD).next().value;
    TelemetryZone.end(zone);
    return object;
  }

  /**
   * `ConstructMessage(message)`: the message with the file's name and line in front.
   *
   * Carbon: YamlReader::ConstructMessage (blue/src/YamlReader.cpp:350-381)
   *
   * @adapted Graph: JSON text has no lines here (`markLine` gives 0), so no message names one; Carbon's is where
   *   libyaml's scanner has got to
   * @param {string} message The message.
   * @returns {string} The whole message.
   */
  _ConstructMessage(message)
  {
    let finalMessage = "";
    if (this._fileName !== "")
    {
      finalMessage += this._fileName;
    }

    const line = this._parser === null || this._eventList !== null ? 0 : GraphReader.markLine(this._parser, this._event, this._endNode);
    if (line)
    {
      if (finalMessage !== "")
      {
        finalMessage += ", line ";
      }
      else
      {
        finalMessage += "Line ";
      }
      finalMessage += line;
    }

    if (finalMessage !== "")
    {
      finalMessage += ": ";
    }

    finalMessage += message;

    return finalMessage;
  }

  /**
   * `ReportWarning(message)`: logs a warning, or throws when the reader is strict.
   *
   * Carbon: YamlReader::ReportWarning (blue/src/YamlReader.cpp:383-394)
   *
   * Bug (YamlReader.cpp:392; Carbon known defect CE-278): the message is passed to the log as its format string, so
   * a `%` in it, from a member's or a class's name, is read as a conversion, which has no argument and whose output C
   * leaves undefined; the read goes on.
   *
   * @adapted the message is logged as its text: what C prints for the conversion is undefined, and ccpLog throws for
   *   one with no argument, which would end the read Carbon goes on with
   * @param {string} message The message.
   * @returns {void}
   * @throws {IRootReaderException} When the reader is strict.
   */
  _ReportWarning(message)
  {
    if (this._isStrict)
    {
      this._ReportError(message);
    }
    else
    {
      const finalMessage = this._ConstructMessage(message);
      CcpLog.CCP_LOGWARN("%s", finalMessage);
    }
  }

  /**
   * `ReportError(message)`: throws the message.
   *
   * Carbon: YamlReader::ReportError (blue/src/YamlReader.cpp:396-400)
   *
   * @implemented
   * @param {string} message The message.
   * @returns {never}
   * @throws {IRootReaderException} Always.
   */
  _ReportError(message)
  {
    const finalMessage = this._ConstructMessage(message);
    throw new IRootReaderException(finalMessage);
  }

  /**
   * `VerifyEvent(expectedType)`: whether what was last taken is of a type; it throws when not.
   *
   * Carbon: YamlReader::VerifyEvent (blue/src/YamlReader.cpp:402-417)
   *
   * @adapted the type is the node's, or the end's (class)
   * @param {number} expectedType The `yaml_event_type_t`.
   * @returns {boolean} True.
   * @throws {IRootReaderException} When it is of another type.
   */
  _VerifyEvent(expectedType)
  {
    if (this._eventType === expectedType)
    {
      return true;
    }
    else
    {
      let message = "Expected event ";
      message += s_event2string[expectedType];
      message += " but got ";
      message += s_event2string[this._eventType];
      this._ReportError(message);
      return false;
    }
  }

  /**
   * `GetNextEvent()`: takes the next event: the pushed one, or the next node of the cached file when there is one,
   * or of the file being parsed.
   *
   * Carbon: YamlReader::GetNextEvent (blue/src/YamlReader.cpp:419-475)
   *
   * @adapted the next event is the next node at the position, the cached file's or the parser's (`_TakeNode`). A file
   *   that did not parse is reported here before its first node, where Carbon reports libyaml's failure when it
   *   reaches it. Its tasklet yield (:423-432) is made before each member, in `_ReadMembers`
   * @returns {void}
   * @throws {IRootReaderException} When the file did not parse.
   */
  _GetNextEvent()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:421).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::GetNextEvent");
    if (this._hasPushedEvent)
    {
      this._hasPushedEvent = false;
      this._event = this._pushedEvent;
      this._eventType = this._pushedEventType;
    }
    else if (this._eventList !== null)
    {
      this._currentEvent = this._TakeNode(this._currentEvent);
    }
    else
    {
      if (this._parser.problem !== null)
      {
        this._ReportError(this._parser.problem);
      }
      this._parser.position = this._TakeNode(this._parser.position);
    }
    TelemetryZone.end(zone);
  }

  /**
   * Ours: takes the next node at a position, as `m_event`, and gives the position after it. A mapping or sequence
   * taken is entered: the position after is the first node it holds, as Carbon is inside one after its START event.
   * At the end there is no node (`m_event` is null and its type the end's), and the position after is where that
   * mapping or sequence was entered from, as Carbon is after its END event; the stream's end is given again each
   * time it is asked for.
   *
   * @param {YamlReaderPosition} position The position.
   * @returns {YamlReaderPosition} The position after.
   */
  _TakeNode(position)
  {
    if (position.index < position.nodes.length)
    {
      this._event = position.nodes[position.index++];
      this._eventType = GraphReader.eventType(this._event);
      if (this._eventType === YAML_MAPPING_START_EVENT)
      {
        return { node: this._event, nodes: GraphReader.mappingNodes(this._event), index: 0, end: YAML_MAPPING_END_EVENT, parent: position };
      }
      if (this._eventType === YAML_SEQUENCE_START_EVENT)
      {
        return { node: this._event, nodes: GraphReader.sequenceNodes(this._event), index: 0, end: YAML_SEQUENCE_END_EVENT, parent: position };
      }
      return position;
    }

    this._event = null;
    this._eventType = position.end;
    this._endNode = position.node;
    return position.parent === null ? position : position.parent;
  }

  /**
   * `PushEvent()`: gives the event last taken back, for the next GetNextEvent.
   *
   * Carbon: YamlReader::PushEvent (blue/src/YamlReader.cpp:477-483)
   *
   * @adapted the event's type is kept beside its node, as `m_event`'s is
   * @returns {void}
   */
  _PushEvent()
  {
    // assert( m_hasPushedEvent == false ) is compiled out of the release build.

    this._pushedEvent = this._event;
    this._pushedEventType = this._eventType;
    this._hasPushedEvent = true;
  }

  /**
   * `ReadValueImpl<T>(dst)`: the next scalar's JSON value, which each caller hands on.
   *
   * Carbon: YamlReader::ReadValueImpl (blue/src/YamlReader.cpp:485-499)
   * Graph: the scalar is the JSON value, where Red parses its text (`_atoi_l`).
   *
   * @adapted JavaScript has no templates: the value is returned for every T
   * @returns {*} The JSON value.
   */
  _ReadValueImpl()
  {
    this._GetNextEvent();

    let dst = 0;
    if (this._VerifyEvent(YAML_SCALAR_EVENT))
    {
      dst = GraphReader.scalarValue(this._event);
    }
    return dst;
  }

  /**
   * `ReadValue(int32_t& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:501-504)
   * Graph: the JSON value is handed on with no cast, for the member's BlueVariable to take or refuse.
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The JSON value.
   */
  _ReadValue__Int32()
  {
    return this._ReadValueImpl();
  }

  /**
   * `ReadValue(uint32_t& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:506-521)
   * Graph: the scalar is the JSON value, where Red parses its text (`_strtoul_l`).
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The JSON value.
   */
  _ReadValue__UInt32()
  {
    this._GetNextEvent();

    let dst = 0;
    if (this._VerifyEvent(YAML_SCALAR_EVENT))
    {
      const start = GraphReader.scalarValue(this._event);
      dst = start;
    }
    return dst;
  }

  /**
   * `ReadValue(uint16_t& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:523-526)
   * Graph: the JSON value is handed on with no cast, for the member's BlueVariable to take or refuse.
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The JSON value.
   */
  _ReadValue__UInt16()
  {
    return this._ReadValueImpl();
  }

  /**
   * `ReadValue(uint8_t& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:528-531)
   * Graph: the JSON value is handed on with no cast, for the member's BlueVariable to take or refuse.
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The JSON value.
   */
  _ReadValue__UInt8()
  {
    return this._ReadValueImpl();
  }

  /**
   * `ReadValue(bool& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:533-538)
   * Graph: the scalar is the JSON value, handed on, where Red reads an integer and tests it against 0.
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The value.
   */
  _ReadValue__Bool()
  {
    this._GetNextEvent();

    let dst = false;
    if (this._VerifyEvent(YAML_SCALAR_EVENT))
    {
      dst = GraphReader.scalarValue(this._event);
    }
    return dst;
  }

  /**
   * `ReadBinaryBlock(customPersist, propertyName)`: decodes a binary block from base 64 into a buffer the instance
   * gives, and hands it back.
   *
   * Carbon: YamlReader::ReadBinaryBlock (blue/src/YamlReader.cpp:540-558)
   *
   * @adapted the scalar's characters are its UTF-8 bytes, which is what Carbon holds
   * @param {object} customPersist The instance's ICustomPersist.
   * @param {string} propertyName The member's name.
   * @returns {void}
   */
  _ReadBinaryBlock(customPersist, propertyName)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:542).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadBinaryBlock");
    // The standard way to store binary in text format
    //http://en.wikipedia.org/wiki/Base64

    this._GetNextEvent();

    if (this._VerifyEvent(YAML_SCALAR_EVENT))
    {
      // the outputted size is roughly 1.37 the original size
      // bytes = (string_length(encoded_string) - 814) / 1.37
      // So the text string should be bigger than the original binary data
      const value = utf8.encode(GraphReader.scalarValue(this._event));
      let dataLength = value.length;
      const buffer = customPersist.AllocateReadBuffer(propertyName, dataLength);
      dataLength = Base64.fromBase64(value, dataLength, buffer, dataLength);
      customPersist.SetBufferAndSize(propertyName, buffer, dataLength);
    }
    TelemetryZone.end(zone);
  }

  /**
   * `ReadValue(uint64_t& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:560-577)
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @adapted Graph is JSON, which holds no 64-bit integer: the value is the [high, low] pair of its 32-bit words, as
   *   the writer writes it (`BlueVariable.convertToJSON__INT64`), where Red parses one scalar's text (`_strtoull_l`).
   * @returns {Array<number>|number} The pair, for `_Store` to decode through the row's `ConvertFromJSON`; 0 for no pair.
   */
  _ReadValue__UInt64()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:562).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadValue");
    this._GetNextEvent();
    const dst = this._ReadWords();
    TelemetryZone.end(zone);
    return dst;
  }

  /**
   * Ours: the [high, low] pair of a 64-bit integer's 32-bit words at the current event, Graph's form of the value
   * (`BlueVariable.convertToJSON__INT64`); 0 when the value is no sequence.
   *
   * @returns {Array<number>|number} The words, or 0.
   */
  _ReadWords()
  {
    if (!this._VerifyEvent(YAML_SEQUENCE_START_EVENT)) return 0;

    const words = [];
    this._GetNextEvent();
    while (this._eventType === YAML_SCALAR_EVENT)
    {
      words.push(GraphReader.scalarValue(this._event));
      this._GetNextEvent();
    }
    this._VerifyEvent(YAML_SEQUENCE_END_EVENT);
    return words;
  }

  /**
   * `ReadValue(int64_t& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:579-596)
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @adapted Graph is JSON, which holds no 64-bit integer: the value is the [high, low] pair of its 32-bit words, as
   *   the writer writes it (`BlueVariable.convertToJSON__INT64`), where Red parses one scalar's text (`_atoi64_l`).
   * @returns {Array<number>|number} The pair, for `_Store` to decode through the row's `ConvertFromJSON`; 0 for no pair.
   */
  _ReadValue__Int64()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:581).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadValue");
    this._GetNextEvent();
    const dst = this._ReadWords();
    TelemetryZone.end(zone);
    return dst;
  }

  /**
   * `SkipValue()`: takes the next value and everything in it.
   *
   * Carbon: YamlReader::SkipValue (blue/src/YamlReader.cpp:598-618)
   *
   * @implemented
   * @returns {void}
   */
  _SkipValue()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:600).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::SkipValue");
    this._GetNextEvent();
    const type = this._eventType;

    if (type === YAML_MAPPING_START_EVENT)
    {
      this._ParseUntilMatchingMappingEnd();
    }
    else if (type === YAML_SEQUENCE_START_EVENT)
    {
      this._ParseUntilMatchingSequenceEnd();
    }

    // Other events should not need pumping.  Like alias, scalar,
    // etc will all be consumed by the GetNextEvent() at the
    // beginning of this function.
    TelemetryZone.end(zone);
  }

  /**
   * `ReadValue(double& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:620-635)
   * Graph: the scalar is the JSON value, where Red parses its text (`_atof_l`).
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The JSON value.
   */
  _ReadValue__Double()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:622).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadValue");
    this._GetNextEvent();

    let dst = 0.0;
    if (this._VerifyEvent(YAML_SCALAR_EVENT))
    {
      dst = GraphReader.scalarValue(this._event);
    }
    TelemetryZone.end(zone);
    return dst;
  }

  /**
   * `ReadValue(float& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:637-642)
   * Graph: the JSON value is handed on with no cast, for the member's BlueVariable to take or refuse.
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The JSON value.
   */
  _ReadValue__Float()
  {
    const tmp = this._ReadValue__Double();
    return tmp;
  }

  /**
   * `ReadValue(int16_t& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:644-647)
   * Graph: the JSON value is handed on with no cast, for the member's BlueVariable to take or refuse.
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The JSON value.
   */
  _ReadValue__Int16()
  {
    return this._ReadValueImpl();
  }

  /**
   * `ReadValue(int8_t& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:649-652)
   * Graph: the JSON value is handed on with no cast, for the member's BlueVariable to take or refuse.
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The JSON value.
   */
  _ReadValue__Int8()
  {
    return this._ReadValueImpl();
  }

  /**
   * `ReadValue(BlueSharedString& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:654-657)
   *
   * @adapted a JavaScript string is already shared
   * @returns {string|null} The value.
   */
  _ReadValue__SharedString()
  {
    return this._ReadString();
  }

  /**
   * `ReadValue(Vector4& dst)`.
   *
   * Carbon: YamlReader::ReadValue (blue/src/YamlReader.cpp:659-662)
   *
   * @adapted the Vector4 is the return value, zero where the file gives no float, as the item Carbon reads into is
   *   zeroed (:1594)
   * @returns {number[]} The four floats.
   */
  _ReadValue__Vector4()
  {
    const dst = [ 0, 0, 0, 0 ];
    this._ReadFloatArray(dst, 4);
    return dst;
  }

  /**
   * `ReadFloat16(dst)`: a half float.
   *
   * Carbon: YamlReader::ReadFloat16 (blue/src/YamlReader.cpp:664-669)
   * Graph: the JSON value is handed on, a number, where Red makes a half float's bits of it.
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {*} The JSON value.
   */
  _ReadFloat16()
  {
    const tmp = this._ReadValue__Double();
    return tmp;
  }

  /**
   * `ReadFloatArray(values, count)`: fills the first `count` of `values` from a sequence of floats, or for 3 from a
   * TriVector object and for 4 from a TriColor or TriQuaternion object, which older files hold.
   *
   * Carbon: YamlReader::ReadFloatArray (blue/src/YamlReader.cpp:671-798)
   * Graph: a float is the JSON value, where Red parses its text (`_atof_l`); an older object's key is `_type`.
   *
   * Quirk (YamlReader.cpp:681-697, 699-797; Carbon known defect CE-212): a sequence shorter than `count` leaves the
   * floats after it as they were, and a value that is not a sequence, for a count other than 3 or 4, is taken and
   * changes nothing.
   *
   * @adapted the floats are nodes of the tree (class)
   * @param {Array<number>} values The floats filled.
   * @param {number} count The number of floats.
   * @returns {void}
   * @throws {IRootReaderException} When the value is longer than `count`, or is not floats.
   */
  _ReadFloatArray(values, count)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:673).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadFloatArray");
    try
    {
      this._GetNextEvent();

      if (this._eventType === YAML_SEQUENCE_START_EVENT)
      {
        this._GetNextEvent();

        for (let i = 0; i < count; ++i)
        {
          if (this._eventType === YAML_SCALAR_EVENT)
          {
            values[i] = GraphReader.scalarValue(this._event);
            this._GetNextEvent();
          }
          else
          {
            break;
          }
        }
        this._VerifyEvent(YAML_SEQUENCE_END_EVENT);
      }
      else
      {
        // Here are some hacks to help with transitioning from TriVector, TriColor and TriQuaternion
        if (count === 3)
        {
          // See if we can read a TriVector instead
          const type = this._ReadClassType();

          if (type === null || type !== "TriVector")
          {
            // Not a TriVector, can't make anything of this data
            this._ReportError("Expected a float sequence of 3 floats, or a fallback to TriVector");
            return;
          }

          let x = 0.0;
          let y = 0.0;
          let z = 0.0;

          let memberName;
          while ((memberName = this._ReadMemberName()) !== null)
          {
            const val = this._ReadValue__Float();
            if (memberName === "x")
            {
              x = val;
            }
            else if (memberName === "y")
            {
              y = val;
            }
            else if (memberName === "z")
            {
              z = val;
            }
          }
          values[0] = x;
          values[1] = y;
          values[2] = z;
        }
        else if (count === 4)
        {
          // See if we can read a TriColor instead
          const type = this._ReadClassType();
          if (type === null)
          {
            this._ReportError("Expected a float sequence of 4 floats, or a fallback to TriColor/TriQuaternion");
            return;
          }

          let componentNames = null;
          if (type === "TriColor")
          {
            values[0] = 0.0;
            values[1] = 0.0;
            values[2] = 0.0;
            values[3] = 0.0;

            componentNames = colorComponentNames;
          }
          else if (type === "TriQuaternion")
          {
            values[0] = 0.0;
            values[1] = 0.0;
            values[2] = 0.0;
            values[3] = 1.0;

            componentNames = quatComponentNames;
          }
          else
          {
            // Neither a TriColor nor a TriQuaternion, can't make anything of this data
            this._ReportError("Expected a float sequence of 4 floats, or a fallback to TriColor/TriQuaternion");
            return;
          }

          let memberName;
          while ((memberName = this._ReadMemberName()) !== null)
          {
            const val = this._ReadValue__Float();
            for (let ix = 0; ix < 4; ++ix)
            {
              if (memberName === componentNames[ix])
              {
                values[ix] = val;
                break;
              }
            }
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
   * `ReadWString()`: the next scalar as a wide string, or null for a block scalar.
   *
   * Carbon: YamlReader::ReadWString (blue/src/YamlReader.cpp:800-833)
   * Graph: JSON has no literal or folded scalar, so Red's CE-279 (YamlReader.cpp:811-816) does not arise.
   *
   * @adapted a JavaScript string is already wide, and JavaScript frees it (`m_allocatedStrings`)
   * @returns {string|null} The string.
   */
  _ReadWString()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:802).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadWString");
    try
    {
      this._GetNextEvent();

      if (!this._VerifyEvent(YAML_SCALAR_EVENT))
      {
        return null;
      }

      const style = GraphReader.scalarStyle(this._event);
      if (style !== YAML_DOUBLE_QUOTED_SCALAR_STYLE && style !== YAML_SINGLE_QUOTED_SCALAR_STYLE && style !== YAML_PLAIN_SCALAR_STYLE)
      {
        // asString should be equal to NULL or something of that nature - it's at least no string
        return null;
      }

      return GraphReader.scalarValue(this._event);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadString()`: the next scalar as a string, or null for a block scalar.
   *
   * Carbon: YamlReader::ReadString (blue/src/YamlReader.cpp:835-858)
   * Graph: JSON has no literal or folded scalar, so Red's CE-279 (YamlReader.cpp:846-851) does not arise.
   *
   * @adapted JavaScript frees the string (`m_allocatedStrings`)
   * @returns {string|null} The string.
   */
  _ReadString()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:837).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadString");
    try
    {
      this._GetNextEvent();

      if (!this._VerifyEvent(YAML_SCALAR_EVENT))
      {
        return null;
      }

      const style = GraphReader.scalarStyle(this._event);
      if (style !== YAML_DOUBLE_QUOTED_SCALAR_STYLE && style !== YAML_SINGLE_QUOTED_SCALAR_STYLE && style !== YAML_PLAIN_SCALAR_STYLE)
      {
        // asString should be equal to NULL or something of that nature - it's at least no string
        return null;
      }
      return GraphReader.scalarValue(this._event);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadClsid(clsid)`: the class an object's `type` names. An unknown class is a warning.
   *
   * Carbon: YamlReader::ReadClsid (blue/src/YamlReader.cpp:860-885)
   *
   * @adapted the class id is the return value, null where Carbon returns false
   * @returns {string|null} The class id, or null.
   * @throws {IRootReaderException} When the object does not start with its type.
   */
  _ReadClsid()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:862).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadClsid");
    try
    {
      // Read the type
      const type = this._ReadClassType();

      if (type === null)
      {
        // No type specified
        this._ReportError("Type of object is not specified");
        return null;
      }

      // Find the type
      const clsid = BeClasses.FindClsid__Module(null, type);
      if (clsid === null)
      {
        // 'type' not found
        const message = "Type '" + type + "' not found in Blue class registry";
        this._ReportWarning(message);
        return null;
      }

      return clsid;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadIRoot(instance)`: reads an embedded object's members; the file's object must be of the instance's class.
   *
   * Carbon: YamlReader::ReadIRoot (blue/src/YamlReader.cpp:887-928)
   *
   * @adapted `BlueCastPtr` is `QueryThisInterface` on the instance
   * @adapted JavaScript has no stackful coroutines: a generator, so its members can yield the build
   * @param {object} instance The object.
   * @returns {Generator<undefined, void>} The read.
   */
  *_ReadIRoot(instance)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:889).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadIRoot");
    try
    {
      // We have essentially four types of values, SCALARS, ALIASES, SEQUENCES and MAPPINGS.
      // By reading the next event we can find out which of these we will get.
      this._GetNextEvent();

      if (this._VerifyEvent(YAML_MAPPING_START_EVENT))
      {
        // Read the type
        const clsid = this._ReadClsid();
        if (clsid === null)
        {
          // Cannot do anything intelligent with this object data - pump it away
          this._ParseUntilMatchingMappingEnd();
          return;
        }

        // assert that the types match:
        if (ClassInfo.exposeToBlue(instance.constructor).classId !== clsid)
        {
          const message = "Expected type '" + ClassInfo.exposeToBlue(instance.constructor).classId + "' but got object of type '" + clsid + "' - skipping it";
          this._ReportWarning(message);
          this._ParseUntilMatchingMappingEnd();
          return;
        }

        yield* this._ReadMembers(instance);

        if (this._doInitialize)
        {
          // Call Initialize, if IInitialize is provided
          const init = BeClasses.QueryThisInterface(instance, IInitialize, instance.constructor, BEQI_SILENT);
          if (init !== null)
          {
            init.Initialize();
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
   * Ours: a wrapped math member, read in its storage form, the flat array Graph writes.
   *
   * Modelled on: YamlReader._ReadWrapped (YamlReader.js)
   *
   * @adapted Graph: wrapped members are in their storage form, as matrices are written flat; the FLOATARRAY
   *   variable, in JSON form, is the type system's storage form for a wrapped row. A non-finite number is
   *   read as 0 after this, by IRootReaderBase's rule for a wrapped member in every format
   * @param {object} entry The wrapped member's row.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @returns {void}
   */
  _ReadWrapped(entry, holder, key)
  {
    const values = Array.from(holder[key]); // alloc: the member's floats, filled
    this._ReadFloatArray(values, entry.length);
    if (!BlueVariable.getBlueVariableFromVarType(VARTYPE.FLOATARRAY).ConvertFromJSON(entry, holder, key, values))
    {
      throw new IRootReaderException("Incorrect type for member");
    }
  }

  /**
   * `ExtractAnchorFromMappingStart()`: the id of the anchor on the event last taken, 0 when it has none.
   *
   * Carbon: YamlReader::ExtractAnchorFromMappingStart (blue/src/YamlReader.cpp:930-949)
   *
   * Bug (YamlReader.cpp:936-944; Carbon known defect CE-209): only the anchor's first eight bytes make the id, so
   * longer anchors that share them are one anchor.
   *
   * @adapted a `uint64_t` is a bigint
   * @returns {bigint} The anchor id.
   */
  _ExtractAnchorFromMappingStart()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:932).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ExtractAnchorFromMappingStart");
    let anchorID = 0n;
    const anchor = GraphReader.eventAnchor(this._event);
    if (anchor !== null)
    {
      // convert anchor to id - support 8 characters in anchor
      const bytes = utf8.encode(anchor);
      let count = bytes.length;
      const anchorIDSize = 8;
      if (count > anchorIDSize)
      {
        count = anchorIDSize;
      }
      anchorID = memcpy__UInt64(bytes, count);
    }

    TelemetryZone.end(zone);
    return anchorID;
  }

  /**
   * `ReadIRootClassInternal()`: creates the object the mapping last taken describes, and reads its members. In a
   * cached read a proxy's `object` is not read: the proxy is given this reader and a marker to build it from later.
   *
   * Carbon: YamlReader::ReadIRootClassInternal (blue/src/YamlReader.cpp:951-1040)
   *
   * Quirk (YamlReader.cpp:1034-1037; Carbon known defect CE-210): the anchor is kept only once the object is read, so
   * an alias to the object itself, or to one that holds it, does not resolve.
   * Bug (YamlReader.cpp:988-995; Carbon known defect CE-270): the anchor of a proxy's `object` is read from the
   * event whatever its type, and an alias event holds the name it refers to, so `object: *name` sets that anchor's
   * object to null.
   *
   * @adapted `BlueCastPtr` is `QueryThisInterface` on the instance; the marker is the `object`'s node, the
   *   next the cached position gives, where Carbon's is the iterator `m_currentEvent`
   * @adapted JavaScript has no stackful coroutines: a generator, so its members can yield the build
   * @returns {Generator<undefined, object|null>} The read; its value is the object, or null for an unknown class.
   */
  *_ReadIRootClassInternal()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:953).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadIRootClassInternal");
    try
    {
      // We have a class. Can be of any derived type from IRoot.

      // See if the class has an anchor first:
      const anchorID = this._ExtractAnchorFromMappingStart();

      // Read the type
      const clsid = this._ReadClsid();
      if (clsid === null)
      {
        this._ParseUntilMatchingMappingEnd();
        return null;
      }

      // need to create our own using the factory
      const instance = BeClasses.CreateInstance(clsid);

      try
      {
        const proxy = BeClasses.QueryThisInterface(instance, IBlueObjectProxy, instance.constructor, BEQI_SILENT);
        if (this._eventList !== null && proxy !== null)
        {
          const name = this._ReadMemberName();

          if (name !== null)
          {
            if (name === "object")
            {
              const objectMarker = this._objectMarkers.length;
              this._objectMarkers.push(this._currentEvent.nodes[this._currentEvent.index]);
              proxy.SetBuilder(this, objectMarker);
              // Check to see if there's an anchor
              this._GetNextEvent();
              const anchorID = this._ExtractAnchorFromMappingStart();
              if (anchorID)
              {
                // This is a proxy object so we insert a NULL which is safe
                // and actually makes sense. <halldor 2009-09-07>
                this._anchorClassMap.set(anchorID, null);
              }
              this._PushEvent();
              this._ParseUntilMatchingMappingEnd();
            }
            else
            {
              // Bug (YamlReader.cpp:1001-1002; Carbon known defect CE-280): Carbon formats into char msg[256] with sprintf_s, which
              // ends the process past 255 characters; the message is kept whole here, as a process abort is not reproduced.
              const msg = "Error handling property '" + name + "' - skipping it";
              this._ReportError(msg);
            }
          }
        }
        else
        {
          // Read members
          yield* this._ReadMembers(instance);
        }
      }
      catch (e)
      {
        // @adapted JavaScript catches every error; testing its class is C++'s catch of IRootReaderException.
        if (!(e instanceof IRootReaderException)) throw e;
        if (this._isStrict && instance !== null)
        {
          // in case we clean up using exceptions: release `instance` as it is not guaranteed to happen otherwise
          instance.Unlock();
        }
        throw e;
      }

      if (this._doInitialize)
      {
        // Call Initialize, if IInitialize is provided
        const init = BeClasses.QueryThisInterface(instance, IInitialize, instance.constructor, BEQI_SILENT);
        if (init !== null)
        {
          // BLUE_STATS_ZONE (YamlReader.cpp:1029).
          const telemetryZone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "Blue/yamlReader/init");
          init.Initialize();
          TelemetryZone.end(telemetryZone);
        }
      }

      if (anchorID)
      {
        this._anchorClassMap.set(anchorID, instance);
      }

      return instance;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadIRootClass()`: the object the file holds next: null for `null` or `~`, a new object for a mapping, and for
   * an alias the object its anchor names.
   *
   * Carbon: YamlReader::ReadIRootClass (blue/src/YamlReader.cpp:1042-1124)
   * Graph: no object is JSON's null, where Red's is the text `null` or `~`.
   *
   * Bug (YamlReader.cpp:1075-1085; Carbon known defect CE-209): only the anchor's first eight bytes make the id.
   *
   * @adapted a `uint64_t` is a bigint
   * @adapted JavaScript has no stackful coroutines: a generator, so its members can yield the build
   * @returns {Generator<undefined, object|null>} The read; its value is the object, or null.
   * @throws {IRootReaderException} When the value is not an object, or the alias names no anchor.
   */
  *_ReadIRootClass()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1044).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadIRootClass");
    let instance = null;
    // We have essentially three types of values, SCALARS, SEQUENCES and MAPPINGS.
    // By reading the next event we can find out which of these we will get.
    this._GetNextEvent();

    if (this._eventType === YAML_SCALAR_EVENT)
    {
      // The only supported value here is null
      const value = GraphReader.scalarValue(this._event);
      if (value !== null)
      {
        let message = "Expected null but got: ";
        message += value;
        this._ReportError(message);
      }
    }
    else if (this._eventType === YAML_MAPPING_START_EVENT)
    {
      instance = yield* this._ReadIRootClassInternal();
    }
    else if (this._eventType === YAML_ALIAS_EVENT)
    {
      // We have an alias to another already read-in class
      const anchor = GraphReader.eventAnchor(this._event);
      if (anchor !== null)
      {
        const bytes = utf8.encode(anchor);
        let count = bytes.length;
        const anchorIDSize = 8;
        if (count > anchorIDSize)
        {
          count = anchorIDSize;
        }
        const anchorID = memcpy__UInt64(bytes, count);

        if (this._anchorClassMap.has(anchorID))
        {
          instance = this._anchorClassMap.get(anchorID);
          if (instance !== null)
          {
            instance.Lock();
          }
          else
          {
            // Did not find the aliased anchor in our map!
            let message = "Reference to anchor '";
            message += anchor;
            message += "' that hasn't been previously set - referencing inside a proxy?";
            this._ReportWarning(message);
          }
        }
        else
        {
          // Did not find the aliased anchor in our map!
          let message = "Reference to anchor '";
          message += anchor;
          message += "' that hasn't been previously defined!";
          this._ReportError(message);
        }
      }
      else
      {
        // bogus YAML file
        this._ReportError("Expected reference to an anchor but no anchor specified!");
      }
    }
    else
    {
      this._ReportError("Expected description of class (SCALAR, MAPPING, or ALIAS) but got other event");
    }

    TelemetryZone.end(zone);
    return instance;
  }

  /**
   * `ReadVectorBegin()`: takes the start of a sequence; any other value but a mapping is given back.
   *
   * Carbon: YamlReader::ReadVectorBegin (blue/src/YamlReader.cpp:1126-1150)
   *
   * @implemented
   * @returns {boolean} Whether a sequence starts.
   * @throws {IRootReaderException} When the value is a mapping.
   */
  _ReadVectorBegin()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1128).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadVectorBegin");
    try
    {
      this._GetNextEvent();

      if (this._eventType === YAML_SEQUENCE_START_EVENT)
      {
        return true;
      }
      else if (this._eventType === YAML_MAPPING_START_EVENT)
      {
        // Type mismatch, expected to read vector but got object!
        this._ReportError("Expected to read list of objects but got an object instead!");
        this._ParseUntilMatchingMappingEnd();
      }
      else
      {
        // Other types of trouble?  How do we handle these - for now push and see if
        // that handles all other cases gracefully.
        this._PushEvent();
      }

      return false;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadVectorNext()`: whether the sequence holds another item, which is given back for its reader.
   *
   * Carbon: YamlReader::ReadVectorNext (blue/src/YamlReader.cpp:1152-1167)
   *
   * @implemented
   * @returns {boolean} False at the sequence's end.
   */
  _ReadVectorNext()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1154).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadVectorNext");
    try
    {
      this._GetNextEvent();

      if (this._eventType === YAML_SEQUENCE_END_EVENT)
      {
        return false;
      }
      else
      {
        this._PushEvent();
        return true;
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadVectorEnd()`: whether the event last taken ends a sequence; any other is given back.
   *
   * Carbon: YamlReader::ReadVectorEnd (blue/src/YamlReader.cpp:1169-1182)
   *
   * @implemented
   * @returns {boolean} Whether a sequence ended.
   */
  _ReadVectorEnd()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1171).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadVectorEnd");
    try
    {
      if (this._eventType === YAML_SEQUENCE_END_EVENT)
      {
        return true;
      }
      else
      {
        this._PushEvent();
        return false;
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadClassType(type)`: the value of an object's `type` key, which must come first.
   *
   * Carbon: YamlReader::ReadClassType (blue/src/YamlReader.cpp:1184-1198)
   * Graph: the key is `_type`, where Red's is `type`.
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {string|null} The type, or null when the first key is not `_type`.
   */
  _ReadClassType()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1186).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadClassType");
    let type;
    const key = this._ReadScalar();
    if (key !== null && key === "_type")
    {
      type = this._ReadScalar();
    }
    else
    {
      type = null;
    }
    TelemetryZone.end(zone);
    return type;
  }

  /**
   * `ReadMemberName(name)`: takes the next node, a member's name when it is a scalar.
   *
   * Carbon: YamlReader::ReadMemberName (blue/src/YamlReader.cpp:1200-1217)
   * Graph: the name is the scalar as text, as Red's is its text: a key is a string already, and a value misread as
   *   a name (CE-208) may be null, a number or a boolean, which must not read as "no name".
   *
   * @adapted the name is the return value, null where Carbon returns false
   * @returns {string|null} The name, or null when what was taken is not a scalar.
   */
  _ReadMemberName()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1202).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadMemberName");
    try
    {
      // Pump YAML for scalar event
      this._GetNextEvent();

      if (this._eventType === YAML_SCALAR_EVENT)
      {
        return String(GraphReader.scalarValue(this._event));
      }
      else
      {
        return null;
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadScalar(scalar)`: the next event's text; it must be a scalar.
   *
   * Carbon: YamlReader::ReadScalar (blue/src/YamlReader.cpp:1220-1235)
   * Graph: the text is the JSON value as text, as Red's is the scalar's text: a type or a metadata value that is null,
   *   a number or a boolean must not read as "no scalar".
   *
   * @adapted the value is the return value in place of Carbon's output reference
   * @returns {string|null} The text.
   * @throws {IRootReaderException} When the event is not a scalar.
   */
  _ReadScalar()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1222).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadScalar");
    try
    {
      // Pump YAML for scalar event
      this._GetNextEvent();

      if (this._VerifyEvent(YAML_SCALAR_EVENT))
      {
        return String(GraphReader.scalarValue(this._event));
      }
      else
      {
        return null;
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `IsParserExhausted()`: whether the stream's end has been taken.
   *
   * Carbon: YamlReader::IsParserExhausted (blue/src/YamlReader.cpp:1237-1248)
   *
   * @adapted a file that did not parse is reported by GetNextEvent before its first node, so there is no later
   *   parser error to test for (:1241-1245)
   * @returns {boolean} Whether it has.
   */
  _IsParserExhausted()
  {
    const isDone = this._eventType === YAML_STREAM_END_EVENT;

    return isDone;
  }

  /**
   * `ParseUntilMatchingEnd(start, end)`: takes events up to the end of the mapping, or of the sequence, the reader
   * is in.
   *
   * Carbon: YamlReader::ParseUntilMatchingEnd (blue/src/YamlReader.cpp:1250-1267)
   *
   * @implemented
   * @param {number} start The `yaml_event_type_t` that starts one.
   * @param {number} end The `yaml_event_type_t` that ends one.
   * @returns {void}
   */
  _ParseUntilMatchingEnd(start, end)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1252).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ParseUntilMatchingEnd");
    let level = 1;
    while (level && !this._IsParserExhausted())
    {
      this._GetNextEvent();
      if (this._eventType === start)
      {
        ++level;
      }
      else if (this._eventType === end)
      {
        --level;
      }
    }
    TelemetryZone.end(zone);
  }

  /**
   * `ParseUntilMatchingMappingEnd()`.
   *
   * Carbon: YamlReader::ParseUntilMatchingMappingEnd (blue/src/YamlReader.cpp:1269-1274)
   *
   * @implemented
   * @returns {void}
   */
  _ParseUntilMatchingMappingEnd()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1271).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ParseUntilMatchingMappingEnd");
    this._ParseUntilMatchingEnd(YAML_MAPPING_START_EVENT, YAML_MAPPING_END_EVENT);
    TelemetryZone.end(zone);
  }

  /**
   * `ParseUntilMatchingSequenceEnd()`.
   *
   * Carbon: YamlReader::ParseUntilMatchingSequenceEnd (blue/src/YamlReader.cpp:1276-1281)
   *
   * @implemented
   * @returns {void}
   */
  _ParseUntilMatchingSequenceEnd()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1278).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ParseUntilMatchingSequenceEnd");
    this._ParseUntilMatchingEnd(YAML_SEQUENCE_START_EVENT, YAML_SEQUENCE_END_EVENT);
    TelemetryZone.end(zone);
  }

  /**
   * `ClearCachedEvents()`: drops the file read for caching.
   *
   * Carbon: YamlReader::ClearCachedEvents (blue/src/YamlReader.cpp:1283-1303)
   *
   * @adapted JavaScript frees the tree; there is no event pool to compact
   * @returns {void}
   */
  _ClearCachedEvents()
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1285).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ClearCachedEvents");
    this._eventList = null;
    TelemetryZone.end(zone);
  }

  /**
   * `ReadMetadata(instance)`: reads an object's `__bluemetadata__` mapping into Blue's object metadata.
   *
   * Carbon: YamlReader::ReadMetadata (blue/src/YamlReader.cpp:1305-1340)
   *
   * @adapted every JavaScript object can be held weakly, so the cast to IWeakObject is the instance
   * @param {object} instance The object.
   * @returns {void}
   */
  _ReadMetadata(instance)
  {
    const weak = instance;

    this._GetNextEvent();
    if (this._VerifyEvent(YAML_MAPPING_START_EVENT))
    {
      this._GetNextEvent();
      while (this._eventType !== YAML_MAPPING_END_EVENT)
      {
        let key;
        if (this._VerifyEvent(YAML_SCALAR_EVENT))
        {
          key = GraphReader.scalarValue(this._event);
        }
        else
        {
          this._ParseUntilMatchingMappingEnd();
          break;
        }

        const value = this._ReadScalar();
        if (value === null)
        {
          this._ParseUntilMatchingMappingEnd();
          break;
        }
        if (weak !== null)
        {
          BeObjectMetadata.Set(weak, key, value);
        }
        this._GetNextEvent();
      }
    }
  }

  /**
   * `ReadMembers(instance)`: reads each member the file gives for an object, up to the end of its mapping. A member
   * the class does not persist is a warning.
   *
   * Carbon: YamlReader::ReadMembers (blue/src/YamlReader.cpp:1342-1379)
   *
   * Bug (YamlReader.cpp:1366-1376; Carbon known defect CE-208): the value of a member the class does not persist is
   * not taken, so it is read as the next member's name: a scalar value is warned about as a second unknown member,
   * and a mapping or sequence ends the object's members there, with the reader inside it.
   *
   * @adapted `BlueCastPtr` is `QueryThisInterface` on the instance
   * @adapted JavaScript has no stackful coroutines: a generator, which yields before a member once the time slice is
   *   spent, where Carbon yields in GetNextEvent (:424-430) before any event, as scalar reads are not generators; a
   *   member that holds objects is read through the generator HandleAttribute returns
   * @param {object} instance The object.
   * @returns {Generator<undefined, void>} The read.
   */
  *_ReadMembers(instance)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1344).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadMembers");
    try
    {
      let name;

      const init = BeClasses.QueryThisInterface(instance, IInitialize, instance.constructor, BEQI_SILENT);
      let notify = BeClasses.QueryThisInterface(instance, INotify, instance.constructor, BEQI_SILENT);
      if (init !== null)
      {
        // If IInitialize is provided, don't do individual notifications
        notify = null;
      }

      let first = true;

      while ((name = this._ReadMemberName()) !== null)
      {
        if (first && name === BLUE_OBJECT_METADATA_KEY)
        {
          this._ReadMetadata(instance);
          first = false;
          continue;
        }
        first = false;

        if (this._allowYield && (this._timeSinceYield.GetSeconds() > this._timeSlice))
        {
          yield;
          this._timeSinceYield.Reset();
        }

        try
        {
          const reading = this._HandleAttribute(name, instance, notify);
          if (reading !== null) yield* reading;
        }
        catch (e)
        {
          // @adapted JavaScript catches every error; testing its class is C++'s catch of InvalidAttributeException.
          if (!(e instanceof InvalidAttributeException)) throw e;
          // Bug (YamlReader.cpp:1374-1375; Carbon known defect CE-280): Carbon formats into char msg[256] with sprintf_s, which
          // ends the process past 255 characters; the message is kept whole here, as a process abort is not reproduced.
          const msg = "Error handling attribute '" + name + "' - skipping it";
          this._ReportWarning(msg);
        }
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReportTypeMismatch(expected, actual)`: logs a warning.
   *
   * Carbon: YamlReader::ReportTypeMismatch (blue/src/YamlReader.cpp:1381-1384)
   *
   * @implemented
   * @param {string} expected The type expected.
   * @param {string} actual The type found.
   * @returns {void}
   */
  _ReportTypeMismatch(expected, actual)
  {
    CcpLog.CCP_LOGWARN("Expected a type of '%s' (or derived) but got '%s'", expected, actual);
  }

  /**
   * `IsMemoryUsageKnown()`.
   *
   * Carbon: YamlReader::IsMemoryUsageKnown (blue/src/YamlReader.cpp:1386-1389)
   *
   * @implemented
   * @returns {boolean} True.
   */
  IsMemoryUsageKnown()
  {
    return true;
  }

  /**
   * `GetMemoryUsage()`: a rough estimate, 64 bytes for each cached event.
   *
   * Carbon: YamlReader::GetMemoryUsage (blue/src/YamlReader.cpp:1391-1395)
   *
   * @adapted the tree holds no event list, so the events libyaml gives for it are counted: one for a scalar or an
   *   alias, two around a mapping, a sequence and a document, and two around the stream, which an empty file has too
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    // Todo: This is a rough estimate
    let size = 0;
    if (this._eventList !== null)
    {
      size = 2;
      for (let i = 0; i < this._eventList.length; ++i)
      {
        size += 2 + GraphReader.countEvents(this._eventList[i]);
      }
    }
    return 128 + size * 64;
  }

  /**
   * `ReadList(list)`: empties a list member, then fills it from a sequence of objects, telling the list's observer
   * once at the end.
   *
   * Carbon: YamlReader::ReadList (blue/src/YamlReader.cpp:1397-1430)
   *
   * @adapted `ListInfo` is a plain record, which the library's `GetInfo` fills
   * @adapted JavaScript has no stackful coroutines: a generator, so its objects can yield the build
   * @param {object} list The list.
   * @returns {Generator<undefined, void>} The read.
   * @throws {IRootReaderException} When the value is not a sequence.
   */
  *_ReadList(list)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1399).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadList");
    try
    {
      list.Remove(-1);

      if (this._ReadVectorBegin())
      {
        const info = {};
        list.GetInfo(info);
        list.SetNotify(null);

        while (this._ReadVectorNext())
        {
          const p = yield* this._ReadIRootClass();
          if (p !== null)
          {
            list.Insert(-1, p);
            p.Unlock(); // List now owns the object
          }
        }
        this._ReadVectorEnd();

        list.SetNotify(info.notify);
        if (info.notify !== null)
        {
          info.notify.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, list);
        }
      }
      else
      {
        throw new IRootReaderException("Error reading list");
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadDict(dict)`: fills a dictionary member from a sequence of a name and an object, in turn.
   *
   * Carbon: YamlReader::ReadDict (blue/src/YamlReader.cpp:1432-1454)
   *
   * @adapted JavaScript has no stackful coroutines: a generator, so its objects can yield the build
   * @param {object} dict The dictionary.
   * @returns {Generator<undefined, void>} The read.
   * @throws {IRootReaderException} When the value is not a sequence.
   */
  *_ReadDict(dict)
  {
    // BLUE_STATS_ZONE (YamlReader.cpp:1434).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "YamlReader::ReadDict");
    try
    {
      if (this._ReadVectorBegin())
      {
        while (this._ReadVectorNext())
        {
          const key = this._ReadString();
          const p = yield* this._ReadIRootClass();
          if (p !== null)
          {
            dict.AssignSubscript(key, p);
            p.Unlock(); // Dict now owns the object
          }
        }
        this._ReadVectorEnd();
      }
      else
      {
        throw new IRootReaderException("Error reading dict");
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `ReadStructureList(structureList)`: appends to a structure list member the items of a mapping of `structure`,
   * the members' definitions, and `items`. When the file's definitions are not the list's, the items are read and
   * dropped.
   *
   * Carbon: YamlReader::ReadStructureList (blue/src/YamlReader.cpp:1482-1617)
   *
   * @adapted each member read goes to its
   *   BlueVariable, through the item class's layout field (`ClassInfoCompile.structureLayout`), so an item is read into
   *   a new item of the list (`Resize` by one, as BlackReader's items are made) where Carbon reads into a zeroed buffer
   *   and `Append`s a copy of it: IBlueStructureList gives no other way to make an item. A read that fails part-way
   *   leaves the half-read item in the list, where Carbon's buffer is never appended. A dropped item's members are
   *   read and not stored, so Carbon's scratch storage, its reset of the offsets and its ending record go.
   *   `ON_BLOCK_EXIT` is a `finally`
   * @param {object} structureList The structure list.
   * @returns {void}
   * @throws {IRootReaderException} When the value is not a structure list's mapping.
   */
  _ReadStructureList(structureList)
  {
    this._GetNextEvent();

    if (this._eventType !== YAML_MAPPING_START_EVENT)
    {
      this._ReportError("Expected a mapping start event while reading a structure list");
    }

    let memberName = this._ReadMemberName();
    if (memberName === null)
    {
      this._ReportError("Expected 'structure'");
    }

    if (memberName !== "structure")
    {
      // Bug (YamlReader.cpp:1499-1500; Carbon known defect CE-280): Carbon formats into char msg[256] with sprintf_s, which
      // ends the process past 255 characters; the message is kept whole here, as a process abort is not reproduced.
      const msg = "Expected 'structure' - got '" + memberName + "'";
      this._ReportError(msg);
    }

    const structureDef = [];

    if (this._ReadVectorBegin())
    {
      while (this._ReadVectorNext())
      {
        this._ReadVectorBegin();

        this._ReadVectorNext();
        const name = this._ReadString();

        this._ReadVectorNext();
        const dataType = this._ReadValue__Int32();

        this._ReadVectorNext();
        const offset = this._ReadValue__UInt32();

        this._ReadVectorNext();
        this._ReadVectorEnd();

        structureDef.push(BlueStructureDefinition.create__AllFields(name, dataType >>> 0, offset));
      }

      this._ReadVectorEnd();
    }
    else
    {
      this._ReportError("Error reading structure list");
    }

    memberName = this._ReadMemberName();
    if (memberName === null)
    {
      this._ReportError("Error reading structure list");
    }

    if (memberName !== "items")
    {
      // Bug (YamlReader.cpp:1545-1546; Carbon known defect CE-280): Carbon formats into char msg[256] with sprintf_s, which
      // ends the process past 255 characters; the message is kept whole here, as a process abort is not reproduced.
      const msg = "Expected 'items' - got '" + memberName + "'";
      this._ReportError(msg);
    }

    const sdFromList = structureList.GetStructureDefinition();

    if (this._ReadVectorBegin())
    {
      if (!CompareStructureListDefinitions(structureDef, sdFromList))
      {
        CcpLog.CCP_LOGWARN("Structure list definition in the .red file does not match run-time definition. Skipping structure list.");

        while (this._ReadVectorNext())
        {
          this._ReadVectorBegin();
          this._ReadVectorNext();

          this._ReadStructureListItem(structureDef, null);

          this._ReadVectorNext();
          this._ReadVectorEnd();
        }
      }
      else
      {
        let fields = null;

        const notify = structureList.SetNotify(null);
        try
        {
          while (this._ReadVectorNext())
          {
            this._ReadVectorBegin();
            this._ReadVectorNext();

            structureList.Resize(structureList.GetSize() + 1);
            const item = structureList.GetAt(structureList.GetSize() - 1);

            if (fields === null)
            {
              fields = ClassInfoCompile.structureLayout(item.constructor).fields;
            }

            this._ReadStructureListItem(fields, item);

            this._ReadVectorNext();
            this._ReadVectorEnd();
          }
        }
        finally
        {
          structureList.SetNotify(notify);
        }
      }
      this._ReadVectorEnd();
    }
    else
    {
      throw new IRootReaderException("Error reading structure list");
    }

    this._GetNextEvent();

    if (this._eventType !== YAML_MAPPING_END_EVENT)
    {
      this._ReportError("Expected a mapping end event while reading a structure list");
    }
  }

  /**
   * `ReadStructureListItem(memberDef, item)`: reads each member of an item, by its data type.
   *
   * Carbon: YamlReader::ReadStructureListItem (blue/src/YamlReader.cpp:1619-1681)
   *
   * @adapted the members are the item class's layout fields, or the file's definitions for an item that is dropped;
   *   their length ends the walk, where Carbon stops at the record with no name
   * @param {object[]} memberDef The members: layout fields, or BlueStructureDefinitions.
   * @param {object|null} item The item, or null for one that is dropped.
   * @returns {void}
   * @throws {IRootReaderException} For a data type the reader does not read.
   */
  _ReadStructureListItem(memberDef, item)
  {
    for (let ix = 0; ix < memberDef.length; ++ix)
    {
      const type = memberDef[ix].dataType & DT_TYPE_MASK;

      switch (type)
      {
        // TODO: Support more types
        case DT_INT8:
          if (memberDef[ix].dataType & DT_UNSIGNED_BIT)
          {
            this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__UInt8);
          }
          else
          {
            this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__Int8);
          }
          break;
        case DT_INT16:
          if (memberDef[ix].dataType & DT_UNSIGNED_BIT)
          {
            this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__UInt16);
          }
          else
          {
            this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__Int16);
          }
          break;
        case DT_INT32:
          if (memberDef[ix].dataType & DT_UNSIGNED_BIT)
          {
            this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__UInt32);
          }
          else
          {
            this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__Int32);
          }
          break;
        case DT_FLOAT32:
          this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__Float);
          break;
        case DT_FLOAT16:
          this._ReadStructureListItemMember(memberDef[ix], item, this._ReadFloat16);
          break;
        case DT_FLOAT32x4:
          this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__Vector4);
          break;
        case DT_BOOL8:
          this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__Bool);
          break;
        case DT_SHAREDSTRING:
          this._ReadStructureListItemMember(memberDef[ix], item, this._ReadValue__SharedString);
          break;

        default:
          {
            this._ReportError("Unsupported type for structured lists");
          }
      }
    }
  }

  /**
   * `ReadStructureListItemMember<T, TypeSize>(memberDef, item, conversionFunc)`: reads one member of an item, a
   * sequence of its components when it has more than one.
   *
   * Carbon: YamlReader::ReadStructureListItemMember (blue/src/YamlReader.h:152-172)
   *
   * @adapted the member's value goes to its BlueVariable, which stores it (class), where Carbon writes each component
   *   at `m_offset`, stepping by `TypeSize`: one component is its value, more are an array of them, and Vector4
   *   components are their floats in one array, as the record's bytes lie. A dropped item's member is not stored. A
   *   non-finite FLOAT32 or FLOAT32x4 float reads as 0, not in Carbon; a
   *   FLOAT16 member is kept as read, and no layout has one yet
   * @param {object} memberDef The member: its layout field, or its BlueStructureDefinition for a dropped item.
   * @param {object|null} item The item, or null for one that is dropped.
   * @param {function(): *} conversionFunc The reader's method that reads one component.
   * @returns {void}
   * @throws {IRootReaderException} When the member's type does not take the value.
   */
  _ReadStructureListItemMember(memberDef, item, conversionFunc)
  {
    const size = ((memberDef.dataType & DT_SIZE_MASK) >> DT_SIZE_OFFSET) + 1;
    const member = [];
    if (size > 1)
    {
      this._ReadVectorBegin();
      this._ReadVectorNext();
    }
    for (let compIx = 0; compIx < size; ++compIx)
    {
      member.push(conversionFunc.call(this));
    }
    if (size > 1)
    {
      this._ReadVectorNext();
      this._ReadVectorEnd();
    }

    if (item !== null)
    {
      const type = memberDef.dataType & DT_TYPE_MASK;
      const components = type === DT_FLOAT32x4 ? member.flat() : member;
      if (type === DT_FLOAT32 || type === DT_FLOAT32x4)
      {
        for (let i = 0; i < components.length; ++i)
        {
          components[i] = IRootReaderBase.finiteOrZero(components[i], memberDef);
        }
      }
      const value = components.length > 1 ? components : components[0];
      this._Store(memberDef, memberDef.index < 0 ? item : item[memberDef.key], memberDef.index < 0 ? memberDef.key : memberDef.index, value);
    }
  }

  /**
   * `SetFileName(name)`: the file's name, for messages. Call it before a read.
   *
   * Carbon: YamlReader::SetFileName (blue/src/YamlReader.cpp:1683-1686)
   *
   * @implemented
   * @param {string} name The name.
   * @returns {void}
   */
  SetFileName(name)
  {
    this._fileName = name;
  }

  /**
   * `SetDoInitialize(b)`.
   *
   * Carbon: YamlReader::SetDoInitialize (blue/src/YamlReader.cpp:1688-1691)
   *
   * @implemented
   * @param {boolean} b Whether Initialize is called on the objects created.
   * @returns {void}
   */
  SetDoInitialize(b)
  {
    this._doInitialize = b;
  }

  /**
   * `SetTimeSlice(t)`: the maximum time slice for CreateObjectWithYield, not below 0.
   *
   * Carbon: YamlReader::SetTimeSlice (blue/src/YamlReader.cpp:1693-1701)
   *
   * @implemented
   * @param {number} t Seconds.
   * @returns {void}
   */
  SetTimeSlice(t)
  {
    this._timeSlice = Math.fround(t);

    if (this._timeSlice < 0.0)
    {
      this._timeSlice = 0.0;
    }
  }

  /**
   * `GetErrorMessage(msg)`: why the last read returned null.
   *
   * Carbon: YamlReader::GetErrorMessage (blue/src/YamlReader.cpp:1703-1706)
   *
   * @adapted the message is the return value in place of Carbon's output reference
   * @returns {string} The message.
   */
  GetErrorMessage()
  {
    return this._errorMessage;
  }

  /**
   * `CreateObjectFromString(s, obj)`: the object a string of JSON describes.
   *
   * Carbon: YamlReader::CreateObjectFromString (blue/src/YamlReader.cpp:1708-1714)
   *
   * @adapted the stream is the string's UTF-8 bytes, where Carbon sets them as a MemStream's buffer; the output `obj`
   *   is returned and a failed `Be::Result` is thrown
   * @param {string} s The JSON.
   * @returns {object} The object.
   * @throws {Error} When no object could be created.
   */
  CreateObjectFromString(s)
  {
    const ms = utf8.encode(s);
    return this.CreateObjectFromStream(ms);
  }

  /**
   * `CreateObjectFromStream(stream, obj)`: the object a file's JSON describes.
   *
   * Carbon: YamlReader::CreateObjectFromStream (blue/src/YamlReader.cpp:1716-1734)
   * Graph: the message says JSON.
   *
   * @adapted the stream is the file's bytes (class); the output `obj` is returned and a failed `Be::Result` is thrown
   * @param {Uint8Array} stream The file's bytes.
   * @returns {object} The object.
   * @throws {Error} When no object could be created.
   */
  CreateObjectFromStream(stream)
  {
    const res = this.ReadFromStream(stream);
    if (res !== null)
    {
      return res;
    }
    else
    {
      let msg = this.GetErrorMessage();
      if (msg === "")
      {
        msg = "Failed to create an object from JSON";
      }
      throw new Error(msg);
    }
  }

  /**
   * `CreateObjectFromFile(filename, obj)`: the object the JSON in a file describes.
   *
   * Carbon: YamlReader::CreateObjectFromFile (blue/src/YamlReader.cpp:1736-1751)
   *
   * @adapted BePaths reads a file asynchronously in a browser, so this is async; the stream is the file's bytes; the
   *   output `obj` is returned and a failed `Be::Result` is thrown
   * @param {string} filename The file's res path.
   * @returns {Promise<object>} The object.
   * @throws {Error} When the file could not be opened, or no object could be created.
   */
  async CreateObjectFromFile(filename)
  {
    const stream = await blue.paths.GetStreamFromPath(filename);
    const isOK = stream !== null;

    if (!isOK)
    {
      let msg = "Couldn't open file ";
      msg += filename;
      throw new Error(msg);
    }

    this.SetFileName(filename);

    return this.CreateObjectFromStream(stream.data);
  }

  /**
   * `HandleAttribute(attributeName, instance, notify)`.
   *
   * Carbon: IRootReaderBase::HandleAttribute (blue/src/IRootReader.cpp:57-119)
   *
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript
   *   parent; ours, a std::vector row (VARTYPE.STD_VECTOR, above the VARTYPE_MAX IRootReaderBase refuses) is read as
   *   a sequence (`_HandlePropertyVector`), its error and notification as a handler's that reads objects
   * @param {string} attributeName The attribute's name.
   * @param {object} instance The object.
   * @param {object|null} notify The object's INotify, or null.
   * @returns {Generator<undefined, void>|null} The member's read, for a member that holds objects or a vector;
   *   otherwise null.
   */
  _HandleAttribute(attributeName, instance, notify)
  {
    const entry = this._FindEntry(attributeName, ClassInfo.exposeToBlue(instance.constructor));
    if (entry === null || entry.type !== VARTYPE.STD_VECTOR)
    {
      return IRootReaderBase.prototype._HandleAttribute.call(this, attributeName, instance, notify);
    }

    return this._HandleObjectAttribute(GraphReader.prototype._HandlePropertyVector, attributeName, beMapMemberOffset(instance, entry),
      entry.slot, entry, notify);
  }

  /**
   * Ours: a std::vector member, read as a sequence (`_ReadVector`) and stored through the row's `ConvertFromJSON`.
   *
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {Generator<undefined, void>} The member's read, a generator as its object items can yield the build.
   * @throws {IRootReaderException} When the value is not a sequence, or the row does not take it.
   */
  *_HandlePropertyVector(holder, key, entry)
  {
    this._Store(entry, holder, key, yield* this._ReadVector(entry.item));
  }

  /**
   * Ours: a std::vector's items, for its row's `ConvertFromJSON`: null as null, an object item as the file's object
   * (`_ReadIRootClass`), a vector item as a vector, any other as its JSON value.
   *
   * @param {object} item The vector's item row.
   * @returns {Generator<undefined, Array>} The read, a generator as its object items can yield the build; its value is
   *   the items, in the JSON form.
   * @throws {IRootReaderException} When the value is not a sequence.
   */
  *_ReadVector(item)
  {
    if (!this._ReadVectorBegin()) throw new IRootReaderException("Error reading vector");

    const values = [];
    while (this._ReadVectorNext())
    {
      if (OBJECT_ITEM_TYPES.has(item.type))
      {
        values.push(yield* this._ReadIRootClass());
        continue;
      }

      this._GetNextEvent();
      if (item.type === VARTYPE.STD_VECTOR && this._eventType !== YAML_SCALAR_EVENT)
      {
        this._PushEvent();
        values.push(yield* this._ReadVector(item.item));
        continue;
      }

      // The node is the item's JSON value whole; the reader steps past what it holds.
      values.push(this._event);
      if (this._eventType === YAML_SEQUENCE_START_EVENT) this._ParseUntilMatchingSequenceEnd();
      else if (this._eventType === YAML_MAPPING_START_EVENT) this._ParseUntilMatchingMappingEnd();
    }
    this._ReadVectorEnd();
    return values;
  }

  /**
   * `HandlePropertyInt64(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyInt64 (blue/src/IRootReader.cpp:275-278)
   *
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * `HandlePropertyCString(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyCString (blue/src/IRootReader.cpp:248-251)
   *
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * `HandlePropertyIRootPtr(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyIRootPtr (blue/src/IRootReader.cpp:190-214)
   *
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {Generator<undefined, void>} The member's read.
   * @delegates IRootReaderBase#_HandlePropertyIRootPtr
   */
  _HandlePropertyIRootPtr(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyIRootPtr.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyIRootWeakRef(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyIRootWeakRef (blue/src/IRootReader.cpp:216-246)
   *
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {Generator<undefined, void>} The member's read.
   * @delegates IRootReaderBase#_HandlePropertyIRootWeakRef
   */
  _HandlePropertyIRootWeakRef(holder, key, entry)
  {
    return IRootReaderBase.prototype._HandlePropertyIRootWeakRef.call(this, holder, key, entry);
  }

  /**
   * `HandlePropertyIRoot(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyIRoot (blue/src/IRootReader.cpp:161-188)
   *
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * `HandlePropertyFloatArray(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyFloatArray (blue/src/IRootReader.cpp:146-149)
   *
   * @adapted IRootReaderBase's method, reading the member's floats in the JSON form (`ConvertToJSON`), where Graph's
   *   values are; a non-finite number reads as 0, not in Carbon
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {object} entry The member's row.
   * @returns {void}
   */
  _HandlePropertyFloatArray(holder, key, entry)
  {
    const values = Array.from(entry.variable.ConvertToJSON(entry, holder[key])); // alloc: the member's floats, filled
    this._ReadFloatArray(values, entry.GetFloatArraySize());
    for (let i = 0; i < values.length; i++)
    {
      values[i] = IRootReaderBase.finiteOrZero(values[i], entry);
    }
    this._Store(entry, holder, key, values);
  }

  /**
   * `HandlePropertyFloat(var, entry)`.
   *
   * Carbon: IRootReaderBase::HandlePropertyFloat (blue/src/IRootReader.cpp:141-144)
   *
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * `HandlePropertyBinaryBlock(var, entry)`.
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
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
   * `FindEntry(name, type, offs)`.
   *
   * Carbon: IRootReaderBase::FindEntry (blue/src/IRootReader.cpp:304-321)
   * Graph: our exposed rows are found too (`includeImposters`), where Red finds Carbon's only.
   *
   * @adapted IRootReaderBase's method with its adaptations, declared here because IRootReaderBase is not the JavaScript parent
   * @param {string} name The member's name.
   * @param {object} type The class's ClassInfo.
   * @returns {object|null} The row, or null.
   * @delegates IRootReaderBase#_FindEntry
   */
  _FindEntry(name, type)
  {
    return IRootReaderBase.prototype._FindEntry.call(this, name, type, true);
  }

  /**
   * Ours, IRootReaderBase's: gives a value read to the member's BlueVariable, which stores it. Graph's values are in the
   * JSON form (`ConvertFromJSON`).
   *
   * @param {object} entry The member's row.
   * @param {object} holder The member's holder.
   * @param {string|number} key The member's key in it.
   * @param {*} value The value, in the JSON form.
   * @returns {void}
   * @throws {IRootReaderException} When the member's type does not take the value.
   */
  _Store(entry, holder, key, value)
  {
    if (!entry.variable.ConvertFromJSON(entry, holder, key, value))
    {
      throw new IRootReaderException("Incorrect type for member");
    }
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

  /**
   * Ours: parses a file's bytes into the tree the reader reads: Red's document as JSON (`parseJSON`), one root. JSON
   * is UTF-8, so Red's choice of UTF-16 by byte-order mark, which is libyaml's, is not made.
   *
   * @param {Uint8Array} stream The file's bytes, UTF-8.
   * @returns {YamlReaderParser} The parsed file, at its start.
   */
  static parseStream(stream)
  {
    const nodes = [];
    let problem = null;
    try
    {
      nodes.push(GraphReader.parseJSON(new TextDecoder("utf-8", { fatal: true }).decode(stream)));
    }
    catch (e)
    {
      problem = e.message;
    }
    return { position: { node: null, nodes, index: 0, end: YAML_STREAM_END_EVENT, parent: null }, problem, lineCounter: null };
  }

  /**
   * The one `JSON.parse` of Graph files. The library's GraphReader has the same static, which this one replaces.
   *
   * Ours: Carbon's YamlReader parses YAML (YamlReader.cpp).
   *
   * @param {string} text JSON text.
   * @returns {*} The parsed JSON value.
   */
  static parseJSON(text)
  {
    return JSON.parse(text);
  }

  /**
   * Ours: the libyaml event type Red's node for a JSON value starts with: an array is a sequence, an object with
   * `_ref` an alias, any other object a mapping, and anything else a scalar.
   *
   * @param {*} node The JSON value.
   * @returns {number} The `yaml_event_type_t`.
   */
  static eventType(node)
  {
    if (Array.isArray(node)) return YAML_SEQUENCE_START_EVENT;
    if (node !== null && typeof node === "object") return "_ref" in node ? YAML_ALIAS_EVENT : YAML_MAPPING_START_EVENT;
    return YAML_SCALAR_EVENT;
  }

  /**
   * Ours: the nodes in a mapping, each key and then its value, as libyaml gives their events. `_id` is the object's
   * anchor, not a key, so it is not among them.
   *
   * @param {object} node The JSON object.
   * @returns {Array<*>} The nodes.
   */
  static mappingNodes(node)
  {
    const nodes = [];
    for (const key in node)
    {
      if (key !== "_id")
      {
        nodes.push(key, node[key]);
      }
    }
    return nodes;
  }

  /**
   * Ours: the nodes in a sequence.
   *
   * @param {Array<*>} node The JSON array.
   * @returns {Array<*>} The nodes.
   */
  static sequenceNodes(node)
  {
    return node;
  }

  /**
   * Ours: a scalar's value: the JSON value itself, where Red's is libyaml's text.
   *
   * @param {*} node The JSON value.
   * @returns {*} The value.
   */
  static scalarValue(node)
  {
    return node;
  }

  /**
   * Ours: a scalar's libyaml style. JSON has no block scalars: every scalar is plain.
   *
   * @param {*} node The JSON value.
   * @returns {number} The `yaml_scalar_style_t`.
   */
  static scalarStyle(node)
  {
    return YAML_PLAIN_SCALAR_STYLE;
  }

  /**
   * Ours: the anchor Red's event for a node holds: `_id` on an object, at its first definition, and for an alias
   * (`{ "_ref": id }`) the id it refers to, as text. Anything else has none.
   *
   * @param {*} node The JSON value.
   * @returns {string|null} The anchor, or null.
   */
  static eventAnchor(node)
  {
    if (node === null || typeof node !== "object") return null;
    if ("_ref" in node) return String(node._ref);
    return "_id" in node ? String(node._id) : null;
  }

  /**
   * Ours: the line for a message, standing for `parser.mark.line`. `JSON.parse` gives no positions, so there is none.
   *
   * @param {YamlReaderParser} parser The parsed file.
   * @param {*} node The node last taken.
   * @param {*} endNode The mapping or sequence whose end was last taken.
   * @returns {number} 0.
   */
  static markLine(parser, node, endNode)
  {
    return 0;
  }

  /**
   * Ours: the number of events libyaml gives for a node and what it holds, for GetMemoryUsage.
   *
   * @param {object} node The node.
   * @returns {number} The number of events.
   */
  static countEvents(node)
  {
    const type = GraphReader.eventType(node);
    if (type !== YAML_MAPPING_START_EVENT && type !== YAML_SEQUENCE_START_EVENT) return 1;

    const nodes = type === YAML_MAPPING_START_EVENT ? GraphReader.mappingNodes(node) : GraphReader.sequenceNodes(node);
    let count = 2;
    for (let i = 0; i < nodes.length; ++i)
    {
      count += GraphReader.countEvents(nodes[i]);
    }
    return count;
  }
}


meta.decorateField(GraphReader, "_isStrict", type.boolean);
meta.decorateField(GraphReader, "_doInitialize", type.boolean);
// Graph is ours, so its class and rows are declared with `meta` where Red's, a Carbon class, use `be`.
meta.define({
  name: "GraphReader",
  inherit: [ IBlueObjectBuilder, ICacheable, IRootReader, IRootReaderBase ],
  interfaces: [ GraphReader, IRootReader, IBlueObjectBuilder, ICacheable ],
  members: [
    [ meta.ICACHEABLE_METHODS ],
    [ meta.ATTR, "isStrict", meta.READWRITE, "_isStrict" ],
    [ meta.ATTR, "doInitialize", meta.READWRITE, "_doInitialize" ],
    [ meta.METHOD, "CreateObjectFromString", meta.WRAP ],
    [ meta.METHOD, "CreateObjectFromStream", meta.WRAP ],
    [ meta.METHOD, "CreateObjectFromFile", meta.WRAP ]
  ],
})(GraphReader);

/**
 * `colorComponentNames` (blue/src/YamlReader.cpp:755).
 *
 * @type {string[]}
 */
const colorComponentNames = [ "r", "g", "b", "a" ];

/**
 * `quatComponentNames` (blue/src/YamlReader.cpp:766).
 *
 * @type {string[]}
 */
const quatComponentNames = [ "x", "y", "z", "w" ];

/**
 * Ours: the type of the event a position gives next, which Carbon reads through its iterator
 * (`( *m_currentEvent )->type`, blue/src/YamlReader.cpp:221): the next node's, or the end's.
 *
 * @param {YamlReaderPosition} position The position.
 * @returns {number} The `yaml_event_type_t`.
 */
function CurrentEventType(position)
{
  return position.index < position.nodes.length ? GraphReader.eventType(position.nodes[position.index]) : position.end;
}

/**
 * `CompareStructureListDefinitions(def1, def2)`: whether a file's member definitions are a list's: the same names,
 * data types and offsets, in the same order.
 *
 * Carbon: CompareStructureListDefinitions (blue/src/YamlReader.cpp:1459-1478)
 *
 * @adapted `def2` is a JavaScript array, which carries its length, where Carbon's ends at the record with no name
 * @param {object[]} def1 The file's definitions.
 * @param {object[]} def2 The list's definitions.
 * @returns {boolean} Whether they match.
 */
function CompareStructureListDefinitions(def1, def2)
{
  let ix = 0;
  for (let it = 0; it < def1.length; ++it)
  {
    if (ix === def2.length)
    {
      return false;
    }
    if (def1[it].name !== def2[ix].name)
    {
      return false;
    }
    if (def1[it].dataType !== def2[ix].dataType || def1[it].offset !== def2[ix].offset)
    {
      return false;
    }
    ++ix;
  }
  return ix === def2.length;
}

/**
 * Ours: stands for `memcpy( &anchorID, anchor, count )` into a zeroed `uint64_t`, least significant byte first.
 *
 * @param {Uint8Array} bytes The anchor's bytes.
 * @param {number} count How many to copy, 8 at most.
 * @returns {bigint} The `uint64_t`.
 */
function memcpy__UInt64(bytes, count)
{
  let value = 0n;
  for (let i = 0; i < count; ++i)
  {
    value |= BigInt(bytes[i]) << BigInt(i * 8);
  }
  return value;
}
