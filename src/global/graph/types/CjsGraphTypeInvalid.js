/**
 * A member with no value type. It describes and walks, and every value operation refuses.
 * Modelled on: Be::INVALID (blueexposure/include/BlueTypes.h:219)
 *
 * Fails before reading or changing anything.
 */
export class CjsGraphTypeInvalid
{

  /** Refuses. */
  Get(_holder, key)
  {
    throw new TypeError(`Invalid type handler cannot get property ${String(key)}.`);
  }

  /** Refuses. */
  Set(_holder, key)
  {
    throw new TypeError(`Invalid type handler cannot set property ${String(key)}.`);
  }

  /** Refuses. */
  Write(_holder, key)
  {
    throw new TypeError(`Invalid type handler cannot write property ${String(key)}.`);
  }

  /** Refuses. */
  IsEqual()
  {
    throw new TypeError("Invalid type handler cannot compare values.");
  }

  /** Refuses. */
  IsUnchanged()
  {
    throw new TypeError("Invalid type handler cannot compare values.");
  }

  /** Refuses. */
  IsExactEqual()
  {
    throw new TypeError("Invalid type handler cannot compare values.");
  }

  /** Refuses. */
  IsValidValue()
  {
    throw new TypeError("Invalid type handler cannot test a value.");
  }

  /** Stable class identity. */
  static className = "CjsGraphTypeInvalid";

}
