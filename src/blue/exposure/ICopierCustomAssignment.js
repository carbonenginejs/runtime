import { IRoot } from "./IRoot.js";
// Source: blueexposure/include/ICopier.h
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";

/**
 * `ICopierCustomAssignment` - copies data a class holds outside its exposed
 * members, per blueexposure/include/ICopier.h. Carbon's lists and dicts
 * implement it; here list and map FIELDS are copied by the copier itself, so a
 * class implements it only for state it keeps outside its schema.
 */
export class ICopierCustomAssignment extends IRoot
{
  /**
   * `AssignTo` - copy this object's unexposed state onto `other`, which is
   * guaranteed to be the same class.
   *
   * @abstract
   * @param {object} _other The destination, already member-copied.
   * @param {ICopier} _copier The copier running this copy, for nested objects.
   * @returns {boolean} False to fail the copy.
   * @carbon
   */
  AssignTo(_other, _copier) {}
}

CjsSchema.decorateMethod(ICopierCustomAssignment, "AssignTo", meta.abstract);

be.interface("ICopierCustomAssignment")(ICopierCustomAssignment);
