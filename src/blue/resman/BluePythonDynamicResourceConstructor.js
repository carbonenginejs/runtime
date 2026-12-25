// Source: blue/src/BlueResMan.h
// Source: blue/src/BlueResMan.cpp
import { IBlueDynamicResourceConstructor } from "../interfaces/IBlueDynamicResourceConstructor.js";
import { BlueScriptCallback } from "#exposure/BlueScriptCallback";
import * as CcpLog from "#logging";
import { meta } from "#schema";

/** `s_ch = CCP_LOG_DEFINE_CHANNEL( "ResMan" )` (BlueResMan.cpp:32): resMan's log channel. */
const s_ch = CcpLog.CCP_LOG_DEFINE_CHANNEL("ResMan", "blue");

/**
 * The dynamic resource constructor a script registers: it builds the resource a `dynamic:/<name>/<query>` path names
 * by calling the script's callable with the query.
 *
 * Carbon: BluePythonDynamicResourceConstructor (blue/src/BlueResMan.h:161-170)
 *
 * @carbon
 */
export class BluePythonDynamicResourceConstructor extends IBlueDynamicResourceConstructor
{
  /**
   * m_callable (BlueScriptCallback, BlueResMan.h:169): the script's constructor. @type {BlueScriptCallback|null}
   *
   * @carbon
   */
  _callable = null;

  /**
   * Carbon's only constructor, taking the callable (BlueResMan.cpp:1046-1049).
   *
   * @param {BlueScriptCallback|Function} callable The script's constructor.
   * @returns {BluePythonDynamicResourceConstructor} The constructor.
   */
  static create__Callable(callable)
  {
    const constructor = new BluePythonDynamicResourceConstructor();
    constructor._callable = BlueScriptCallback.from(callable);
    return constructor;
  }

  /**
   * Calls the script's constructor with the query (BlueResMan.cpp:1051-1072).
   *
   * @adapted a throw from the callable is Carbon's failed Call; JavaScript has no conversion of the returned value.
   * @param {string} query The part of the path after `dynamic:/<name>/`.
   * @returns {import("../interfaces/IBlueResource.js").IBlueResource|null} The resource, or null.
   * @carbon
   */
  GetResource(query)
  {
    if (this._callable === null)
    {
      return null;
    }

    let result = null;
    try
    {
      result = this._callable.Call(query) ?? null;
    }
    catch
    {
      CcpLog.CCP_LOGERR_CH(s_ch, "Error while calling script dynamic resource constructor");
      return null;
    }

    if (result === null)
    {
      CcpLog.CCP_LOGERR_CH(s_ch, "Python dynamic resource constructor returned incorrect value (IBlueResource is expected)");
    }

    return result;
  }
}

meta.define({
  name: "BluePythonDynamicResourceConstructor",
  interfaces: [ IBlueDynamicResourceConstructor ]
})(BluePythonDynamicResourceConstructor);
