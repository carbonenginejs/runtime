import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/ITriReroutable.h:8-16
//
// A value whose storage can be MOVED somewhere else, and which tells its
// bindings when that happens. Five pure methods, no defaults.
//
// Carbon casts to it - `ITriReroutablePtr rp( BlueCastPtr( currvalue ) )` at
// Tr2Effect.cpp:910, and again in TriValueBinding.cpp:415 - so the symbol here
// is a BlueCastPtr port rather than capability discovery. Five donor classes
// map it, and they are exactly the five that implement it here:
// Tr2FloatParameter, Tr2Matrix4Parameter and Tr2Vector2/3/4Parameter.
//
// `GetDestination` is the one adaptation. Carbon returns through two out
// parameters, `void*& dest` and `size_t& size`, which JavaScript has no way to
// express; ours returns `{ dest, size }`, and every implementation here already
// did so before the interface existed.

import { exposure as be } from "#be";


/** A value whose storage can be pointed elsewhere, notifying its bindings. */
export class ITriReroutable extends IRoot
{

  /**
   * Points this value's storage at `dest`, or back at its own with null.
   *
   * @param {Float32Array|null} _dest The external view to write the value into, or null.
   * @param {number} _size The destination's capacity in bytes; too small a size clears the reroute.
   * @carbon
   */
  SetDestination(_dest, _size)
  {
    throw new Error("ITriReroutable.SetDestination must be implemented.");
  }

  /**
   * Where this value currently stores itself.
   *
   * @returns {{dest: *, size: number}} Carbon's two out parameters, as a record.
   * @carbon
   */
  GetDestination()
  {
    throw new Error("ITriReroutable.GetDestination must be implemented.");
  }

  /**
   * Adds a binding to be told when the destination moves.
   *
   * @param {TriValueBinding} _binding The binding to notify.
   * @carbon
   */
  RegisterBinding(_binding)
  {
    throw new Error("ITriReroutable.RegisterBinding must be implemented.");
  }

  /**
   * Removes one. Unknown bindings are ignored.
   *
   * @param {TriValueBinding} _binding The binding to stop notifying.
   * @carbon
   */
  UnregisterBinding(_binding)
  {
    throw new Error("ITriReroutable.UnregisterBinding must be implemented.");
  }

  /**
   * Whether the storage currently points somewhere other than its own.
   *
   * @carbon
   */
  IsRerouted()
  {
    throw new Error("ITriReroutable.IsRerouted must be implemented.");
  }
}


be.interface("ITriReroutable")(ITriReroutable);
