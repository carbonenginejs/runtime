import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/ITriObserverLocal.h
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";

/** Native IRoot-shaped contract for binding a local placement observer. */
export class ITriObserverLocal extends IRoot
{
  /**
   * Gets the bound placement observer. @returns {object|null} Observer.
   *
   * @abstract
   * @carbon
   */
  GetObserver()
  {
  }

  /**
   * Binds a placement observer. @param {object|null} _observer Observer. @returns {void}
   *
   * @abstract
   * @carbon
   */
  SetObserver(_observer)
  {
  }
}

for (const method of ["GetObserver", "SetObserver"])
{
  CjsSchema.decorateMethod(ITriObserverLocal, method, meta.abstract);
}
be.interface("ITriObserverLocal")(ITriObserverLocal);
