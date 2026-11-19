import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/IBlueObjectProxy.h:10-27
//
// A holder for one object that can be built on demand and dropped again after
// a period of disuse. Every member is pure in Carbon; `BlueObjectProxy` is the
// one implementation.
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";

/** `IBlueObjectProxy` - a lazily built, unloadable holder for one object. */
export class IBlueObjectProxy extends IRoot
{
  /**
   * `SetBuilder` - who builds the object, and the marker that names it.
   *
   * @abstract
   * @param {import("./IBlueObjectBuilder.js").IBlueObjectBuilder|null} _builder The builder.
   * @param {number} _objectMarker Marker passed back to the builder.
   * @returns {void}
   * @carbon
   */
  SetBuilder(_builder, _objectMarker) {}

  /**
   * `GetObject` - the object, reloaded or built first if needed.
   *
   * @abstract
   * @returns {object|null} The object, or null when there is none and no builder.
   * @carbon
   */
  GetObject() {}

  /**
   * `IsResident` - whether the proxy holds an object.
   *
   * @abstract
   * @returns {boolean} True while an object is held.
   * @carbon
   */
  IsResident() {}

  /**
   * `Freeze` - build the object now and let go of the builder, so the object
   * is never unloaded.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  Freeze() {}

  /**
   * `ClearObject` - drop the object, telling the builder.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  ClearObject() {}

  /**
   * `Update` - unload the object after `timeout` of disuse.
   *
   * @abstract
   * @param {number} _time Simulation time in Blue ticks.
   * @param {number} _timeout Disuse period in Blue ticks; zero never unloads.
   * @returns {boolean} True when the object was unloaded by this call.
   * @carbon
   */
  Update(_time, _timeout) {}

  /**
   * `SetObject` - hold this object and let go of the builder.
   *
   * @abstract
   * @param {object|null} _obj The object.
   * @returns {void}
   * @carbon
   */
  SetObject(_obj) {}

  /**
   * `SetObjectFromBuilder` - replace the object without notifying the builder
   * or letting go of it.
   *
   * @abstract
   * @param {object|null} _obj The object.
   * @returns {void}
   * @carbon
   */
  SetObjectFromBuilder(_obj) {}

  /**
   * `SetTemporary` - mark the held object as a temporary placeholder, even
   * though IsResident may be true.
   *
   * @abstract
   * @param {boolean} _isTemporary Whether the object is a placeholder.
   * @returns {void}
   * @carbon
   */
  SetTemporary(_isTemporary) {}

  /**
   * `IsTemporary` - whether the held object is a temporary placeholder.
   *
   * @abstract
   * @returns {boolean} True for a placeholder.
   * @carbon
   */
  IsTemporary() {}

  /**
   * `OnSelected` - the proxy's object is in use, as the active level of detail.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  OnSelected() {}
}

for (const name of [ "SetBuilder", "GetObject", "IsResident", "Freeze", "ClearObject", "Update",
  "SetObject", "SetObjectFromBuilder", "SetTemporary", "IsTemporary", "OnSelected" ])
{
  CjsSchema.decorateMethod(IBlueObjectProxy, name, meta.abstract);
}

be.interface("IBlueObjectProxy")(IBlueObjectProxy);
