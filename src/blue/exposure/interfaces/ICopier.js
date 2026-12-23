import { IRoot } from "../IRoot.js";
// Source: blueexposure/include/ICopier.h
//
// The copier as its CALLERS see it. `Copier` is the one implementation;
// `blue.classes.CopyTo`/`CloneTo` are how most callers reach it. The hook a
// class implements for state outside its members is ICopierCustomAssignment.
import { meta } from "#schema";
import { exposure as be } from "#be";

/** `ICopier` - copies a Blue object through its persisted members, per blueexposure/include/ICopier.h. */
export class ICopier extends IRoot
{
  /**
   * Carbon's `ICopier::OverrideResult`: what a copy-override callback decided.
   *
   * @carbon
   */
  static OverrideResult = Object.freeze({
    SUCCESS: 0,
    FAILURE: 1,
    FALLBACK: 2
  });

  /**
   * `SetCopyOverrideCallback` - a callback that may copy an object itself
   * before the copier does, and the context it is called with.
   *
   * @abstract
   * @param {Function|null} _copyOverride The callback.
   * @param {*} _context Passed to the callback as its last argument.
   * @carbon
   */
  SetCopyOverrideCallback(_copyOverride, _context) {}

  /**
   * `SetPostCopyCallback` - a callback run on every object after it is
   * copied, and the context it is called with.
   *
   * @abstract
   * @param {Function|null} _postCopy The callback.
   * @param {*} _context Passed to the callback as its last argument.
   * @carbon
   */
  SetPostCopyCallback(_postCopy, _context) {}

  /**
   * `CopyTo` - copy `source` into `dest`, creating `dest` when it is null.
   *
   * @abstract
   * @param {object} _source The object to copy.
   * @param {object|null} _dest An existing object, or null.
   * @carbon
   */
  CopyTo(_source, _dest) {}
}

for (const method of [ "SetCopyOverrideCallback", "SetPostCopyCallback", "CopyTo" ])
{
  meta.decorateMethod(ICopier, method, meta.abstract);
}

be.interface("ICopier")(ICopier);

