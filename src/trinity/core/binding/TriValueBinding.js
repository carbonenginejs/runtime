import { CjsGraph } from "../../../global/graph/CjsGraph.js";
// Source: trinity/trinity/TriValueBinding.h
// Source: trinity/trinity/TriValueBinding.cpp
// Source: trinity/trinity/TriValueBinding_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { VARTYPE } from "#consts/blue";
import { ClassInfo } from "../../../global/blueexposure/ClassInfo.js";
import { VarEntry } from "../../../global/blueexposure/VarEntry.js";
import { INotify } from "#exposure/INotify";
import { ITriReroutable } from "../ITriReroutable.js";
import { ITr2ValueBinding } from "../../curves/ITr2ValueBinding.js";
import { vec4 } from "#math/vec4";

/**
 * Copies one attribute of a source object onto an attribute of a destination
 * object, applying a scale and per-component offset through a type-checked copy
 * plan built when the endpoints resolve.
 */
@be.define({
  name: "TriValueBinding",
  // TriValueBinding.h:13-15: the C++ base list, in Carbon's order.
  inherit: [ INotify, ITr2ValueBinding ],
  // TriValueBinding_Blue.cpp:12-83, in Carbon's order.
  interfaces: [ ITr2ValueBinding, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "isValid" ],
    [ be.ATTR, "isWeak", be.READ ],
    [ be.ATTR, "isEnabled", be.READWRITE ],
    [ be.ATTR, "sourceObject", be.PERSISTONLY, "_sourceObject" ],
    [ be.PROP, "sourceObject" ],
    [ be.ATTR, "sourceAttribute", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "destinationObject", be.PERSISTONLY, "_destinationObject" ],
    [ be.PROP, "destinationObject" ],
    [ be.ATTR, "destinationAttribute", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "offset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "copyValueCallable", be.READWRITE | be.NOTIFY ]
  ]
})
export class TriValueBinding extends INotify
{
  /**
   * Removes this binding from its current reroutable destination.
   * Carbon: ~TriValueBinding (trinity/trinity/TriValueBinding.cpp:25-32).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    const destination = CjsGraph.cast(this.GetCurrentDestinationObject(), ITriReroutable);
    if (destination) destination.UnregisterBinding(this);
  }

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /**
   * Native readonly validity property.
   *
   * @implemented
   * @returns {boolean} Whether a copy plan exists.
   */
  @type.boolean
  get isValid()
  {
    return this.IsValid();
  }

  /** m_isWeak (bool) [READ] */
  @type.boolean
  isWeak = false;

  /** m_isEnabled (bool) [READWRITE] */
  @type.boolean
  isEnabled = true;

  /** Native persisted endpoint storage; readers bypass the live setter.
   * Carbon: TriValueBinding::m_sourceObject (trinity/trinity/TriValueBinding.h:61); MAP_ATTRIBUTE (trinity/trinity/TriValueBinding_Blue.cpp:40).
   */

  /** Carbon: m_sourceObject (trinity/trinity/TriValueBinding.h:61).
   */
  @type.object.ref.weak("IRoot")
  _sourceObject = null;

  // Native MAP_ATTRIBUTE storage and MAP_PROPERTY access remain separate.

  /**
   * Reads the current source endpoint, resolving a weak reference when used.
   *
   * @implemented
   * @returns {object|null} Binding result.
   */
  @type.rootRef("IRoot")
  get sourceObject()
  {
    return this.GetCurrentSourceObject();
  }

  /**
   * Replaces the source endpoint through its binding setter.
   *
   * @implemented
   * @param {*} value Incoming value.
   * @returns {void} No return value.
   */
  set sourceObject(value)
  {
    this.SetSourceObject(value);
  }

  /** m_sourceAttribute (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.string
  sourceAttribute = "";

  /** Native persisted endpoint storage; readers bypass the live setter.
   * Carbon: TriValueBinding::m_destinationObject (trinity/trinity/TriValueBinding.h:63); MAP_ATTRIBUTE (trinity/trinity/TriValueBinding_Blue.cpp:56).
   */

  /** Carbon: m_destinationObject (trinity/trinity/TriValueBinding.h:63).
   */
  @type.object.ref.weak("IRoot")
  _destinationObject = null;

  // Native MAP_ATTRIBUTE storage and MAP_PROPERTY access remain separate.

  /**
   * Reads the current destination endpoint, resolving a weak reference when
   * used.
   *
   * @implemented
   * @returns {object|null} Binding result.
   */
  @type.rootRef("IRoot")
  get destinationObject()
  {
    return this.GetCurrentDestinationObject();
  }

  /**
   * Replaces the destination endpoint through its binding setter.
   *
   * @implemented
   * @param {*} value Incoming value.
   * @returns {void} No return value.
   */
  set destinationObject(value)
  {
    this.SetDestinationObject(value);
  }

  /** m_destinationAttribute (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.string
  destinationAttribute = "";

  /** m_scale (float) [READWRITE, PERSIST] */

  @type.float32
  scale = 1;

  /** m_offset (Vector4) [READWRITE, PERSIST] */

  @type.vec4
  offset = vec4.create();

  /** m_copyValueCallable (BlueScriptCallback) [READWRITE, NOTIFY] */
  @type.scriptCallback
  copyValueCallable = null;

  /**
   * Runtime source state for the portable binding adapter.
   *
   * @carbon
   */
  _source = null;

  /**
   * Runtime destination state for the portable binding adapter.
   *
   * @carbon
   */
  _destination = null;

  /** Runtime source offset state for the portable binding adapter. */
  _sourceOffset = -1;

  /** Runtime destination offset state for the portable binding adapter. */
  _destinationOffset = -1;

  /**
   * Runtime source object weak state for the portable binding adapter.
   *
   * @carbon
   */
  _sourceObjectWeak = null;

  /**
   * Runtime destination object weak state for the portable binding adapter.
   *
   * @carbon
   */
  _destinationObjectWeak = null;

  /** Runtime copy plan state for the portable binding adapter. */
  _copyPlan = null;

  /** Runtime callback ready state for the portable binding adapter. */
  _callbackReady = false;

  /** Runtime notify destination state for the portable binding adapter. */
  _notifyDestination = false;

  /** Runtime reroutable destination state for the portable binding adapter. */
  _reroutableDestination = null;

  /** Runtime rerouted destination state for the portable binding adapter. */
  _reroutedDestination = null;

  /** Cached portable copy-plan validity; callback-only bindings remain invalid. */
  _isValid = false;

  /**
   * Resolves both endpoints, builds the copy plan and sets isValid; a callable
   * copyValueCallable short-circuits the whole plan, and an ITriReroutable
   * destination is registered with and its rerouted buffer cached when it is
   * large enough for the plan.
   * Source: trinity/trinity/TriValueBinding.cpp:406-432
   *
   * @adapted GetDestination returns the native pointer and size as a JavaScript record.
   *   Adapted: a found row's JavaScript key stands in for BLUEMAPMEMBEROFFSET, and the copy plan covers the portable runtime's numeric, vector, boolean, and callback value families.
   * @returns {void} No return value.
   * @carbon
   */

  Initialize()
  {
    this._GetReroutableDestination()?.UnregisterBinding(this);
    this._reroutableDestination = null;
    this._reroutedDestination = null;
    this._source = null;
    this._destination = null;
    this._sourceOffset = -1;
    this._destinationOffset = -1;
    this._copyPlan = null;
    this._callbackReady = false;
    this._notifyDestination = false;
    this._isValid = false;

    const sourceObject = this.GetCurrentSourceObject();
    const destinationObject = this.GetCurrentDestinationObject();
    if (!sourceObject || !destinationObject) return;
    if (typeof this.copyValueCallable === "function")
    {
      this._callbackReady = true;
      return;
    }

    const source = TriValueBinding._parseAttribute(this.sourceAttribute);
    const destination = TriValueBinding._parseAttribute(this.destinationAttribute);
    if (!source || !destination) return;
    // TriValueBinding.cpp:386-387: each endpoint's row, by Carbon's FindEntry.
    const srcEntry = TriValueBinding.findEntry(source.name, TriValueBinding._classTypeOf(sourceObject));
    const dstEntry = TriValueBinding.findEntry(destination.name, TriValueBinding._classTypeOf(destinationObject));
    if (!srcEntry || !dstEntry) return;
    const sourceValue = sourceObject[srcEntry.key];
    const destinationValue = destinationObject[dstEntry.key];
    if (!TriValueBinding._canUseOffset(sourceValue, source.offset) || !TriValueBinding._canUseOffset(destinationValue, destination.offset)) return;
    const copyPlan = TriValueBinding._createCopyPlan(
      TriValueBinding._describeValue(srcEntry),
      source.offset,
      TriValueBinding._describeValue(dstEntry),
      destination.offset
    );
    if (!copyPlan) return;

    this._source = { name: srcEntry.key };
    this._destination = { name: dstEntry.key };
    this._sourceOffset = source.offset;
    this._destinationOffset = destination.offset;
    this._copyPlan = copyPlan;
    // TriValueBinding.cpp:406-409.
    this._notifyDestination = dstEntry.notify;
    this._isValid = true;

    const reroutable = CjsGraph.cast(destinationObject, ITriReroutable);
    if (reroutable)
    {
      reroutable.RegisterBinding(this);
      this._reroutableDestination = this.isWeak && typeof WeakRef === "function"
        ? new WeakRef(destinationObject)
        : destinationObject;
      const { dest, size } = reroutable.GetDestination();
      if (size >= copyPlan.requiredBytes)
      {
        this._reroutedDestination = dest;
      }
    }
  }

  /**
   * Runs the callback or the planned copy once, writing through the rerouted
   * buffer when one is installed and notifying the destination when its field
   * declares notify; returns whether any value actually changed.
   * Source: trinity/trinity/TriValueBinding.cpp:44-64
   *
   * @adapted Copies portable JavaScript values instead of invoking Carbon's native typed copy-function table; scalar reroute records synchronize the exposed value property.
   * @returns {boolean} Binding result.
   * @carbon
   */

  CopyValue()
  {
    if (!this.isEnabled) return false;
    if (!this._isValid && !this._callbackReady) this.Initialize();
    if (!this._isValid && !this._callbackReady) return false;

    const sourceObject = this.GetCurrentSourceObject();
    const destinationObject = this.GetCurrentDestinationObject();
    if (!sourceObject || !destinationObject) return false;
    if (typeof this.copyValueCallable === "function")
    {
      this.copyValueCallable(sourceObject, destinationObject);
      return true;
    }

    const sourceValue = sourceObject[this._source.name];
    const logicalDestination = destinationObject[this._destination.name];
    const destinationValue = this._reroutedDestination ?? logicalDestination;
    const changed = TriValueBinding._applyCopyPlan(
      this._copyPlan,
      destinationObject,
      this._destination.name,
      sourceValue,
      destinationValue,
      this.scale,
      this.offset
    );
    if (changed && this._notifyDestination)
    {
      TriValueBinding._notify(destinationObject, this._destination.name);
    }
    return changed;
  }

  /**
   * Re-resolves the endpoints and copy plan after any field change.
   *
   * @implemented
   * @param {string|null} [_value] Changed member name.
   * @returns {boolean} Binding result.
   * @carbon
   */

  OnModified(_value = null)
  {
    this.Initialize();
    return true;
  }

  /**
   * The destination attribute string, including any .x/.r component suffix.
   *
   * @implemented
   * @returns {string} Binding result.
   * @carbon
   */

  GetDestinationAttributeName()
  {
    return this.destinationAttribute;
  }

  /**
   * Rebinds the source endpoint, drops weak and reroute state, and leaves the
   * binding invalid until the next Initialize.
   *
   * @adapted Normalizes JavaScript endpoint inputs, detaches any cached reroute and invalidates the copy plan; native SetSource only assigns its endpoint fields.
   * @param {string} sourceAttribute Source member name with an optional component.
   * @param {object|null} sourceObject Source endpoint.
   * @returns {void} No return value.
   * @carbon
   */

  SetSource(sourceAttribute, sourceObject)
  {
    this._GetReroutableDestination()?.UnregisterBinding(this);
    this._reroutableDestination = null;
    this._reroutedDestination = null;
    this.isWeak = false;
    this._sourceObjectWeak = null;
    this.sourceAttribute = String(sourceAttribute ?? "");
    this._sourceObject = sourceObject ?? null;
    this._isValid = false;
  }

  /**
   * Rebinds the destination endpoint, unregistering from any reroutable
   * destination, and leaves the binding invalid until the next Initialize.
   *
   * @adapted Normalizes JavaScript endpoint inputs, detaches any cached reroute and invalidates the copy plan; native SetDestination only assigns its endpoint fields.
   * @param {string} destinationAttribute Destination member name with an optional component.
   * @param {object|null} destinationObject Destination endpoint.
   * @returns {void} No return value.
   * @carbon
   */

  SetDestination(destinationAttribute, destinationObject)
  {
    this._GetReroutableDestination()?.UnregisterBinding(this);
    this._reroutableDestination = null;
    this._reroutedDestination = null;
    this.isWeak = false;
    this._destinationObjectWeak = null;
    this.destinationAttribute = String(destinationAttribute ?? "");
    this._destinationObject = destinationObject ?? null;
    this._isValid = false;
  }

  /**
   * Sets the multiplier applied to the source value before the offset is added.
   *
   * @adapted Normalizes the JavaScript argument to a number before assigning the native float multiplier.
   * @param {number} scale Source multiplier.
   * @returns {void} No return value.
   * @carbon
   */

  SetScale(scale)
  {
    this.scale = Number(scale);
  }

  /**
   * Binds both endpoints through WeakRef so the binding keeps neither object
   * alive, sets the scale and four-component offset, then initializes and
   * returns whether the result is valid.
   *
   * @adapted Uses WeakRef for Carbon's BlueWeakRef endpoints and returns validity as a JavaScript convenience.
   * @param {*} source Source value or endpoint.
   * @param {string} sourceAttribute Source member name with an optional component.
   * @param {*} destination Destination storage or endpoint.
   * @param {string} destinationAttribute Destination member name with an optional component.
   * @param {number} [scale] Source multiplier.
   * @param {ArrayLike|number} [offset] Component offset or four-component value offset.
   * @returns {boolean} Binding result.
   * @carbon
   */

  CreateWeakBinding(source, sourceAttribute, destination, destinationAttribute, scale = 1, offset = [0, 0, 0, 0])
  {
    this._GetReroutableDestination()?.UnregisterBinding(this);
    this._reroutableDestination = null;
    if (
      !TriValueBinding._isReference(source) ||
      !TriValueBinding._isReference(destination)
    )
    {
      this._isValid = false;
      return false;
    }
    this.isWeak = true;
    this._sourceObject = null;
    this._destinationObject = null;
    this._sourceObjectWeak = source && typeof WeakRef === "function" ? new WeakRef(source) : { deref: () => source };
    this._destinationObjectWeak = destination && typeof WeakRef === "function" ? new WeakRef(destination) : { deref: () => destination };
    this.sourceAttribute = String(sourceAttribute ?? "");
    this.destinationAttribute = String(destinationAttribute ?? "");
    this.scale = Number(scale);
    for (let index = 0; index < 4; index++) this.offset[index] = Number(offset?.[index] ?? 0);
    this.Initialize();
    return this._isValid;
  }

  /**
   * Whether the last Initialize produced a usable copy plan.
   *
   * @implemented
   * @returns {boolean} Binding result.
   * @carbon
   */

  IsValid()
  {
    return this._isValid;
  }

  /**
   * Dereferences the source endpoint, honouring weak mode; null once a weakly
   * held source has been collected.
   *
   * @implemented
   * @returns {object|null} Binding result.
   * @carbon
   */

  GetCurrentSourceObject()
  {
    return this.isWeak ? this._sourceObjectWeak?.deref?.() ?? null : this._sourceObject;
  }

  /**
   * Dereferences the destination endpoint, honouring weak mode; null once a
   * weakly held destination has been collected.
   *
   * @implemented
   * @returns {object|null} Binding result.
   * @carbon
   */

  GetCurrentDestinationObject()
  {
    return this.isWeak ? this._destinationObjectWeak?.deref?.() ?? null : this._destinationObject;
  }

  /**
   * Carbon's second name for GetCurrentSourceObject.
   *
   * @implemented
   * @returns {object|null} Binding result.
   * @carbon
   */

  GetSourceObject()
  {
    return this.GetCurrentSourceObject();
  }

  /**
   * Rebinds the source object in place - weakly when the binding is weak - and
   * re-initializes, keeping the attribute names.
   *
   * @adapted Keeps the portable WeakRef or strong endpoint representation, normalizes nullish inputs, and rebuilds the copy plan.
   * @param {object|null} sourceObject Source endpoint.
   * @returns {void} No return value.
   * @carbon
   */

  SetSourceObject(sourceObject)
  {
    if (this.isWeak)
    {
      this._sourceObjectWeak = sourceObject && typeof WeakRef === "function"
        ? new WeakRef(sourceObject)
        : { deref: () => sourceObject ?? null };
    }
    else
    {
      this._sourceObject = sourceObject ?? null;
    }
    this.Initialize();
  }

  /**
   * Carbon's second name for GetCurrentDestinationObject.
   *
   * @implemented
   * @returns {object|null} Binding result.
   * @carbon
   */

  GetDestinationObject()
  {
    return this.GetCurrentDestinationObject();
  }

  /**
   * Rebinds the destination object in place - weakly when the binding is weak -
   * unregistering from any previous reroutable destination, and re-initializes.
   *
   * @adapted Keeps the portable WeakRef or strong endpoint representation, normalizes nullish inputs, detaches the old reroute and rebuilds the copy plan.
   * @param {object|null} destinationObject Destination endpoint.
   * @returns {void} No return value.
   * @carbon
   */

  SetDestinationObject(destinationObject)
  {
    this._GetReroutableDestination()?.UnregisterBinding(this);
    this._reroutableDestination = null;
    if (this.isWeak)
    {
      this._destinationObjectWeak = destinationObject && typeof WeakRef === "function"
        ? new WeakRef(destinationObject)
        : { deref: () => destinationObject ?? null };
    }
    else
    {
      this._destinationObject = destinationObject ?? null;
    }
    this.Initialize();
  }

  /**
   * Installs the buffer an ITriReroutable destination wants written instead of
   * its own field; null restores direct field writes.
   *
   * @adapted Swaps the portable array or scalar-holder destination supplied by ITriReroutable instead of Carbon's raw byte pointer.
   * @param {*} destination Destination storage or endpoint.
   * @returns {void} No return value.
   * @carbon
   */

  RerouteDestination(destination)
  {
    this._reroutedDestination = destination ?? null;
  }

  /**
   * Dereferences the registered reroutable destination, which is held weakly for
   * weak bindings.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @returns {object|null} Binding result.
   */
  _GetReroutableDestination()
  {
    return this._reroutableDestination instanceof WeakRef
      ? this._reroutableDestination.deref() ?? null
      : this._reroutableDestination;
  }

  /**
   * Finds the attribute row of a name along the class's exposure chain: its
   * own table, then each parent's, the first row with no getter and the name.
   * Carbon: TriValueBinding::FindEntry (trinity/trinity/TriValueBinding.cpp:280-296)
   *
   * @adapted No byte offset is accumulated: the row's JavaScript key locates the member. Only Carbon's rows (origin BLUE) are searched, as Carbon's table holds only its own.
   * @param {string} name The exposed member name.
   * @param {ClassInfo|null} type The class information to search from, or null.
   * @returns {VarEntry|null} The row, or null.
   */
  static findEntry(name, type)
  {
    // Loop over all entries - this double loop covers chaining
    for (; type; type = type.parentClassInfo)
    {
      for (const entry of type.memberTable)
      {
        if (entry.origin === ClassInfo.Origin.BLUE && !entry.getProperty && entry.name === name)
        {
          return entry;
        }
      }
    }
    return null;
  }

  /**
   * The class information of an endpoint, or null for a JavaScript object with
   * no class record, which has no rows.
   * Custom: Carbon's endpoint is an IRoot, whose ClassType() always answers.
   * @param {object} object An endpoint.
   * @returns {ClassInfo|null} Its class information, or null.
   */
  static _classTypeOf(object)
  {
    for (let type = object.constructor; typeof type === "function" && type !== Function.prototype; type = Object.getPrototypeOf(type))
    {
      const info = ClassInfo.getData(type);
      if (info !== null) return info;
    }
    return null;
  }

  /**
   * Splits `field` or `field.x` into a name plus a component index (x/r zero
   * through w/a three); null for an empty name or an unrecognized suffix.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {string} attribute Member expression.
   * @returns {object|null} Binding result.
   */
  static _parseAttribute(attribute)
  {
    const value = String(attribute ?? "");
    const dot = value.indexOf(".");
    if (dot === -1) return value ? { name: value, offset: -1 } : null;
    const offsets = { x: 0, r: 0, y: 1, g: 1, z: 2, b: 2, w: 3, a: 3 };
    const component = value.slice(dot + 1);
    return component.length === 1 && offsets[component] !== undefined ? { name: value.slice(0, dot), offset: offsets[component] } : null;
  }

  /**
   * Whether a component index is usable: either absent, or the value is
   * array-like and long enough to hold it.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {*} value Incoming value.
   * @param {ArrayLike|number} offset Component offset or four-component value offset.
   * @returns {boolean} Binding result.
   */
  static _canUseOffset(value, offset)
  {
    return offset === -1 || (TriValueBinding._isArrayLike(value) && value.length > offset);
  }

  /**
   * Classifies a row as a scalar or a fixed-length float array from its type
   * name, VARTYPE and float count; null when neither applies.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {VarEntry} entry The member's row.
   * @returns {object|null} Binding result.
   */
  static _describeValue(entry)
  {
    const kind = VarEntry.typeNameOf(entry);
    if (kind === "boolean" || TriValueBinding._scalarKinds.has(kind))
    {
      return { category: "scalar", kind };
    }
    if (entry.type === VARTYPE.FLOATARRAY && entry.length)
    {
      return { category: "floatArray", kind, length: entry.length };
    }
    return null;
  }

  /** The numeric type names a binding copies as a scalar. */
  static _scalarKinds = new Set([
    "int8", "uint8", "int16", "uint16", "int32", "uint32",
    "int64", "uint64", "float32", "float64"
  ]);

  /**
   * Chooses the copy strategy for a source/destination category pair, or null
   * when the types are incompatible; the plan also records the byte size a
   * rerouted destination buffer must provide.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {*} source Source value or endpoint.
   * @param {number} sourceOffset Source component offset, or -1.
   * @param {*} destination Destination storage or endpoint.
   * @param {number} destinationOffset Destination component offset, or -1.
   * @returns {object|null} Binding result.
   */
  static _createCopyPlan(source, sourceOffset, destination, destinationOffset)
  {
    if (!source || !destination) return null;
    if (sourceOffset !== -1 && source.category !== "floatArray") return null;
    if (destinationOffset !== -1 && destination.category !== "floatArray") return null;

    if (source.category === "scalar" && destination.category === "scalar")
    {
      const same = source.kind === destination.kind;
      const floatPair = (
        (source.kind === "float32" && destination.kind === "float64") ||
        (source.kind === "float64" && destination.kind === "float32")
      );
      const floatToBoolean = source.kind === "float32" && destination.kind === "boolean";
      if (!same && !floatPair && !floatToBoolean) return null;
      return {
        kind: floatToBoolean
          ? "floatToBoolean"
          : (same && ["int64", "uint64"].includes(source.kind) ? "rawScalar" : "scalar"),
        destinationKind: destination.kind,
        requiredBytes: floatPair ? 1 : TriValueBinding._scalarBytes(destination.kind)
      };
    }

    if (source.category === "floatArray" && sourceOffset !== -1)
    {
      if (destination.category === "scalar" && ["float32", "float64"].includes(destination.kind))
      {
        return {
          kind: "componentToScalar",
          sourceOffset,
          destinationKind: destination.kind,
          requiredBytes: TriValueBinding._scalarBytes(destination.kind)
        };
      }
      if (destination.category === "floatArray" && destinationOffset !== -1)
      {
        return { kind: "componentToComponent", sourceOffset, destinationOffset, requiredBytes: 4 };
      }
      if (destination.category === "floatArray" && [3, 4].includes(destination.length))
      {
        return {
          kind: "broadcast",
          sourceOffset,
          count: destination.length,
          requiredBytes: destination.length * 4
        };
      }
      return null;
    }

    if (
      source.category === "scalar" &&
      source.kind === "float32" &&
      destination.category === "floatArray"
    )
    {
      if (destinationOffset !== -1)
      {
        return { kind: "scalarToComponent", destinationOffset, requiredBytes: 4 };
      }
      if ([3, 4].includes(destination.length))
      {
        return { kind: "broadcast", sourceOffset: -1, count: destination.length, requiredBytes: destination.length * 4 };
      }
      return null;
    }

    if (
      source.category === "floatArray" &&
      destination.category === "floatArray" &&
      destinationOffset === -1
    )
    {
      if (source.length === 16 && [3, 4].includes(destination.length))
      {
        return {
          kind: "matrixTranslation",
          count: destination.length,
          requiredBytes: destination.length * 4
        };
      }
      if ([2, 3, 4].includes(source.length) && [2, 3, 4].includes(destination.length))
      {
        const count = Math.min(source.length, destination.length);
        const requiredBytes = source.length <= destination.length
          ? ({ 2: 12, 3: 12, 4: 16 })[source.length]
          : destination.length * 4;
        return { kind: "vector", count, requiredBytes };
      }
      if (source.length === 16 && destination.length >= 16)
      {
        return { kind: "matrix", count: 16, requiredBytes: 64 };
      }
    }
    return null;
  }

  /**
   * Executes a copy plan, applying the scale and per-component offset, and
   * returns whether any component actually changed.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {object} plan Resolved portable copy plan.
   * @param {object} object Destination owner.
   * @param {string} name Member or root name.
   * @param {*} source Source value or endpoint.
   * @param {*} destination Destination storage or endpoint.
   * @param {number} scale Source multiplier.
   * @param {ArrayLike|number} offset Component offset or four-component value offset.
   * @returns {boolean} Binding result.
   */
  static _applyCopyPlan(plan, object, name, source, destination, scale, offset)
  {
    switch (plan.kind)
    {
      case "scalar":
      {
        const next = TriValueBinding._castScalar(
          plan.destinationKind,
          Number(source) * scale + Number(offset[0] ?? 0)
        );
        return TriValueBinding._writeScalar(object, name, destination, next);
      }
      case "rawScalar":
        return TriValueBinding._writeScalar(object, name, destination, source);
      case "floatToBoolean":
        return TriValueBinding._writeScalar(object, name, destination, Boolean(source));
      case "componentToScalar":
      {
        const next = TriValueBinding._castScalar(
          plan.destinationKind,
          Number(source[plan.sourceOffset]) * scale + Number(offset[0] ?? 0)
        );
        return TriValueBinding._writeScalar(object, name, destination, next);
      }
      case "componentToComponent":
        return TriValueBinding._writeArrayComponent(
          destination,
          plan.destinationOffset,
          Number(source[plan.sourceOffset]) * scale + Number(offset[0] ?? 0)
        );
      case "scalarToComponent":
        return TriValueBinding._writeArrayComponent(
          destination,
          plan.destinationOffset,
          Number(source) * scale + Number(offset[0] ?? 0)
        );
      case "broadcast":
      {
        const value = plan.sourceOffset === -1 ? Number(source) : Number(source[plan.sourceOffset]);
        let changed = false;
        for (let index = 0; index < plan.count; index++)
        {
          changed = TriValueBinding._writeArrayComponent(
            destination,
            index,
            value * scale + Number(offset[index] ?? 0)
          ) || changed;
        }
        return changed;
      }
      case "matrixTranslation":
      {
        let changed = false;
        for (let index = 0; index < plan.count; index++)
        {
          changed = TriValueBinding._writeArrayComponent(
            destination,
            index,
            Number(source[12 + index]) * scale + Number(offset[index] ?? 0)
          ) || changed;
        }
        return changed;
      }
      case "vector":
      {
        let changed = false;
        for (let index = 0; index < plan.count; index++)
        {
          changed = TriValueBinding._writeArrayComponent(
            destination,
            index,
            Number(source[index]) * scale + Number(offset[index] ?? 0)
          ) || changed;
        }
        return changed;
      }
      case "matrix":
      {
        let changed = false;
        for (let index = 0; index < 16; index++)
        {
          changed = TriValueBinding._writeArrayComponent(destination, index, Number(source[index])) || changed;
        }
        return changed;
      }
      default:
        return false;
    }
  }

  /**
   * Writes a scalar through whichever destination shape applies - a setter
   * function, an array's first slot, a { value } holder, or the object's own
   * field - returning false when the value is already equal.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {object} object Destination owner.
   * @param {string} name Member or root name.
   * @param {*} destination Destination storage or endpoint.
   * @param {*} value Incoming value.
   * @returns {boolean} Binding result.
   */
  static _writeScalar(object, name, destination, value)
  {
    if (typeof destination === "function")
    {
      destination(value);
      return true;
    }
    if (TriValueBinding._isArrayLike(destination) && destination.length)
    {
      if (Object.is(destination[0], value)) return false;
      destination[0] = value;
      return true;
    }
    if (
      destination &&
      typeof destination === "object" &&
      "value" in destination &&
      typeof destination.value === "number"
    )
    {
      if (Object.is(destination.value, value)) return false;
      destination.value = value;
      return true;
    }
    if (Object.is(destination, value)) return false;
    object[name] = value;
    return true;
  }

  /**
   * Writes one array component, returning false when the index is out of range
   * or the value is unchanged.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {*} destination Destination storage or endpoint.
   * @param {number} index Array component index.
   * @param {*} value Incoming value.
   * @returns {boolean} Binding result.
   */
  static _writeArrayComponent(destination, index, value)
  {
    if (!TriValueBinding._isArrayLike(destination) || destination.length <= index) return false;
    if (Object.is(destination[index], value)) return false;
    destination[index] = value;
    return true;
  }

  /**
   * Truncates a number to the destination's integer or boolean kind; float kinds
   * pass through unchanged.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {string} kind Declared numeric kind.
   * @param {*} value Incoming value.
   * @returns {number|boolean} Binding result.
   */
  static _castScalar(kind, value)
  {
    switch (kind)
    {
      case "boolean": return Boolean(value);
      case "int8": return value << 24 >> 24;
      case "uint8": return value & 0xff;
      case "int16": return value << 16 >> 16;
      case "uint16": return value & 0xffff;
      case "int32": return value | 0;
      case "uint32": return value >>> 0;
      default: return Number(value);
    }
  }

  /**
   * Byte size of a scalar kind, used to size the rerouted-buffer requirement
   * recorded in the copy plan.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {string} kind Declared numeric kind.
   * @returns {number} Binding result.
   */
  static _scalarBytes(kind)
  {
    if (["int8", "uint8", "boolean"].includes(kind)) return 1;
    if (["int16", "uint16"].includes(kind)) return 2;
    if (["float64", "int64", "uint64"].includes(kind)) return 8;
    return 4;
  }

  /**
   * Notifies a destination that implements the native INotify contract.
   * Source: trinity/trinity/TriValueBinding.cpp:53-55,406-409
   * Custom: the JavaScript member name represents Carbon's destination member pointer.
   * @param {object} object Destination owner.
   * @param {string} name Member or root name.
   * @returns {void} No return value.
   */
  static _notify(object, name)
  {
    const notify = CjsGraph.cast(object, INotify);
    if (notify) notify.OnModified(name);
  }

  /**
   * Whether the value is an array or a typed-array view.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {*} value Incoming value.
   * @returns {boolean} Binding result.
   */
  static _isArrayLike(value)
  {
    return Array.isArray(value) || ArrayBuffer.isView(value);
  }

  /**
   * Whether a value can be held by WeakRef, i.e. an object or a function.
   * Custom: implements the existing portable value, path or endpoint adapter.
   * @param {*} value Incoming value.
   * @returns {boolean} Binding result.
   */
  static _isReference(value)
  {
    return value !== null && (typeof value === "object" || typeof value === "function");
  }
}

// TriValueBinding_Blue.cpp: concrete self, binding, notify; EXPOSURE_END.
