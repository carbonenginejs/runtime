import { IRoot } from "#exposure/IRoot";
// Source: blue/include/IBlueObjectBuilder.h:8-25
//
// What builds the object behind a BlueObjectProxy. The proxy hands back the
// marker it was given in SetBuilder, so one builder (a reader holding a whole
// file) can serve many proxies. BlackReader is Carbon's own builder
// (BlackReader.cpp:199-209); here the resource manager's object builders
// already describe themselves as this interface.
//
// Two members have bodies in Carbon (`{}`): OnObjectDestroyed and OnSelected.
// They stay concrete here, so an implementer that does not care about them
// inherits the empty body, as a C++ subclass does.
import { meta } from "#schema";
import { exposure as be } from "#be";

/** `IBlueObjectBuilder` - creates the object a proxy stands for, from a marker. */
export class IBlueObjectBuilder extends IRoot
{
  /**
   * `CreateObjectWithYield` - create the object from its marker; may yield the
   * calling tasklet. LoadObject builds with it, so every object builder has it.
   *
   * @abstract
   * @adapted JavaScript has no stackful coroutines: returns the build as a generator, which yields where Carbon yields
   *   the tasklet and is resumed until it is done
   * @param {number} _objectMarker Marker the proxy was given in SetBuilder.
   * @param {object} _callingProxy The proxy asking.
   * @returns {Generator<undefined, object|null>} The build; its value is the new object, or null, when GetErrorMessage
   *   says why.
   * @carbon
   */
  CreateObjectWithYield(_objectMarker, _callingProxy) {}

  /**
   * `CreateObject` - create the object from its marker, without yielding.
   *
   * @abstract
   * @param {number} _objectMarker Marker the proxy was given in SetBuilder.
   * @param {object} _callingProxy The proxy asking.
   * @returns {object|null} The new object, or null; GetErrorMessage then says why.
   * @carbon
   */
  CreateObject(_objectMarker, _callingProxy) {}

  /**
   * `OnObjectDestroyed` - the proxy is about to drop the object this builder
   * made, so an asynchronous build for it can stop. Empty in Carbon.
   *
   * @implemented
   * @param {number} _objectMarker Marker of the object being dropped.
   * @param {object} _callingProxy The proxy dropping it.
   * @returns {void}
   * @carbon
   */
  OnObjectDestroyed(_objectMarker, _callingProxy) {}

  /**
   * `OnSelected` - the proxy's object is now the active level of detail. Empty
   * in Carbon.
   *
   * @implemented
   * @param {number} _objectMarker Marker of the selected object.
   * @param {object} _callingProxy The proxy that was selected.
   * @returns {void}
   * @carbon
   */
  OnSelected(_objectMarker, _callingProxy) {}

  /**
   * `GetErrorMessage` - why CreateObject returned null.
   *
   * Adapted: Carbon writes into a `std::string&`; JavaScript returns the text.
   *
   * @abstract
   * @returns {string} The error message.
   * @carbon
   */
  GetErrorMessage() {}
}

for (const name of [ "CreateObjectWithYield", "CreateObject", "GetErrorMessage" ])
{
  meta.decorateMethod(IBlueObjectBuilder, name, meta.abstract);
}

be.interface("IBlueObjectBuilder")(IBlueObjectBuilder);
