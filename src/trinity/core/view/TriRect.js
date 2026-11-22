import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/TriRect.h
// Source: trinity/trinity/TriRect.cpp
// Source: trinity/trinity/TriRect_Blue.cpp
import { type } from "#schema";


/**
 * An integer screen rectangle given by its left, top, right and bottom edges.
 * Native storage comes from a plain four-int Tr2Rect struct, represented here
 * by direct fields. Native exposure explicitly maps IPythonMethods, whose
 * Python host bridge is unavailable in JavaScript. The JS query table retains
 * implicit IRoot and self entries; this is not native interface parity.
 * TriRect_Blue.cpp:47-65 maps SetDimentions and PySetRect to the exposed
 * names retained by the JS methods below.
 */
@be.define({
  name: "TriRect",
  // TriRect.h:10-12: the C++ base list, in Carbon's order, less IPythonMethods (h:11) and Tr2Rect (h:12).
  // IPythonMethods is ported (blue/exposure), but this class does not implement its Destroy, GetAttr, SetAttr and Repr:
  // listing it would install the interface's abstract throwers and make a cast to it succeed. Tr2Rect is dropped
  // (trinity/dropped), not ported.
  inherit: [],
  members: [
    [be.ATTR, "left", be.READWRITE | be.PERSIST],
    [be.ATTR, "top", be.READWRITE | be.PERSIST],
    [be.ATTR, "right", be.READWRITE | be.PERSIST],
    [be.ATTR, "bottom", be.READWRITE | be.PERSIST],
    [be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 4],
    [be.METHOD, "SetRect", be.WRAP_OPTIONAL_ARGS, 4]
  ]
})
export class TriRect extends IRoot
{
  /** Stored signed left edge. */
  @type.int32
  left = 0;

  /** Stored signed top edge. */
  @type.int32
  top = 0;

  /** Stored signed right edge. */
  @type.int32
  right = 0;

  /** Stored signed bottom edge. */
  @type.int32
  bottom = 0;

  /**
   * Python-style constructor hook; assigns all four edges, each defaulting to
   * zero. JavaScript defaults adapt the exposed native SetDimentions wrapper;
   * direct assignments retain the existing JavaScript number representation.
   *
   * @adapted JavaScript defaults replace the native optional-argument wrapper.
   */
  __init__(left = 0, top = 0, right = 0, bottom = 0)
  {
    this.left = left;
    this.top = top;
    this.right = right;
    this.bottom = bottom;
  }

  /**
   * Assigns the supplied edges, leaving any edge passed as undefined at its
   * current value. This is the exposed native PySetRect optional-argument
   * wrapper, using undefined instead of Be::Optional assignment state; it is
   * not the unexposed native SetRect(Tr2Rect*) overload.
   *
   * @adapted Undefined arguments replace native Be::Optional assignment state.
   */
  SetRect(left, top, right, bottom)
  {
    if (left !== undefined)
    {
      this.left = left;
    }
    if (top !== undefined)
    {
      this.top = top;
    }
    if (right !== undefined)
    {
      this.right = right;
    }
    if (bottom !== undefined)
    {
      this.bottom = bottom;
    }
  }
}

// Native maps IPythonMethods only; that host-specific bridge is unavailable.
