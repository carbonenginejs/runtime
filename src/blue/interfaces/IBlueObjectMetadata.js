import { IRoot } from "#exposure/IRoot";
// Source: blue/include/IBlueObjectMetadata.h
//
// Data about an object that is not one of its members: per object, string keys
// to string values. `BeObjectMetadata` is the store; DictReader reads a bag's
// `__bluemetadata__` dictionary into it, and a writer writes it back out.
import { meta } from "#schema";
import { exposure as be } from "#be";

/** `BLUE_OBJECT_METADATA_KEY` (IBlueObjectMetadata.h:5): the reserved key a dictionary carries metadata under. */
export const BLUE_OBJECT_METADATA_KEY = "__bluemetadata__";

/** `IBlueObjectMetadata` - per-object string metadata, per blue/include/IBlueObjectMetadata.h. */
export class IBlueObjectMetadata extends IRoot
{
  /**
   * `GetMetadata` - the object's key/value table, or null when it has none.
   *
   * @abstract
   * @param {object} _owner The object.
   * @carbon
   */
  GetMetadata(_owner) {}

  /**
   * `Set` - sets one key on the object.
   *
   * @abstract
   * @param {object} _owner The object.
   * @param {string} _key The key.
   * @param {string} _value The value.
   * @carbon
   */
  Set(_owner, _key, _value) {}

  /**
   * `Get` - one key's value, or `defaultValue` when absent.
   *
   * @abstract
   * @param {object} _owner The object.
   * @param {string} _key The key.
   * @param {*} _defaultValue Returned when the object has no such key.
   * @carbon
   */
  Get(_owner, _key, _defaultValue) {}

  /**
   * `Delete` - removes one key.
   *
   * @abstract
   * @param {object} _owner The object.
   * @param {string} _key The key.
   * @carbon
   */
  Delete(_owner, _key) {}

  /**
   * `DeleteObject` - removes every key the object has.
   *
   * @abstract
   * @param {object} _owner The object.
   * @carbon
   */
  DeleteObject(_owner) {}

  /**
   * `CopyShallow` - copies the source object's keys onto the target.
   *
   * @abstract
   * @param {object} _source The object whose keys are copied.
   * @param {object} _target The object the keys are set on.
   * @carbon
   */
  CopyShallow(_source, _target) {}

  /**
   * `CopyDeep` - copies metadata across an object graph.
   *
   * @abstract
   * @param {object} _source The object whose graph is copied from.
   * @param {object} _target The object whose graph is copied to.
   * @carbon
   */
  CopyDeep(_source, _target) {}
}

for (const method of [ "GetMetadata", "Set", "Get", "Delete", "DeleteObject", "CopyShallow", "CopyDeep" ])
{
  meta.decorateMethod(IBlueObjectMetadata, method, meta.abstract);
}

be.interface("IBlueObjectMetadata")(IBlueObjectMetadata);
