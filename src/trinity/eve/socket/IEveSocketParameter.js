import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/SocketParameters/IEveSocketParameter.h
import { IInitialize } from "../../../blue/exposure/IInitialize.js";


/** Carbon socket-parameter contract with its interface defaults. */
@be.interface({
  name: "IEveSocketParameter",
  inherit: [ IInitialize ]
})
export class IEveSocketParameter extends IRoot
{

  /**
   * Returns Carbon's default empty socket-parameter name.
   *
   * @implemented
   * @carbon
   */

  GetName()
  {
    return "";
  }

  /**
   * Applies an optional socket-parameter name.
   *
   * @adapted
   * @carbon
   */

  SetName(_name)
  {
  }

  /**
   * Initializes the socket parameter and reports success.
   *
   * @implemented
   * @carbon
   */

  Initialize()
  {
    return true;
  }

  /**
   * Clears any bindings owned by the socket parameter.
   *
   * @adapted
   * @carbon
   */

  ClearBindings()
  {
  }

  /**
   * Binds an external parameter and reports success.
   *
   * @implemented
   * @carbon
   */

  BindToExternalParameter(_externalParameter)
  {
    return true;
  }

  /**
   * Resets the socket parameter.
   *
   * @adapted
   * @carbon
   */

  Reset()
  {
  }

  /**
   * Restores the socket parameter's default value.
   *
   * @adapted
   * @carbon
   */

  SetValueToDefault()
  {
  }

  /**
   * Reports whether Carbon considers the socket parameter used.
   *
   * @implemented
   * @carbon
   */

  Used()
  {
    return true;
  }

  /**
   * Propagates the current value to owned bindings.
   *
   * @adapted
   * @carbon
   */

  Propagate()
  {
  }

}
