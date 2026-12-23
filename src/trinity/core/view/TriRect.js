import { IPythonMethods } from "#exposure/interfaces/IPythonMethods";
import { Tr2Rect } from "./Tr2Rect.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/TriRect.h
// Source: trinity/trinity/TriRect.cpp
// Source: trinity/trinity/TriRect_Blue.cpp
import { type } from "#schema";


/**
 * An integer screen rectangle given by its left, top, right and bottom edges. Its first base is IPythonMethods, whose
 * four hooks it answers with Carbon's bodies (TriRect.cpp:11-32); its edges come from its second base, Tr2Rect.
 * TriRect_Blue.cpp:47-65 maps SetDimentions as "__init__" and the Python glue PySetRect as "SetRect".
 */
@be.define({
  name: "TriRect",
  // TriRect.h:10-12: the C++ base list, in Carbon's order.
  inherit: [IPythonMethods, Tr2Rect],
  interfaces: [IPythonMethods],
  members: [
    [be.ATTR, "left", be.READWRITE | be.PERSIST],
    [be.ATTR, "top", be.READWRITE | be.PERSIST],
    [be.ATTR, "right", be.READWRITE | be.PERSIST],
    [be.ATTR, "bottom", be.READWRITE | be.PERSIST],
    [be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 4, "SetDimentions"],
    [be.METHOD, "SetRect", be.WRAP_OPTIONAL_ARGS, 4]
  ]
})
export class TriRect extends IPythonMethods
{
  // Inherited from Tr2Rect (Rect.h:9-12); TriRect_Blue.cpp:17-43 maps each edge, so the types are on these copies.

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
   * Carbon's constructor (TriRect.cpp:35-38): `SetDimentions( 0, 0, 0, 0 )`.
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.SetDimentions(0, 0, 0, 0);
  }

  /**
   * Releases the Python-side wrapper; Carbon's body is empty (TriRect.cpp:11-14).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Destroy()
  {
  }

  /**
   * The Python attribute `name`; Carbon handles none and returns null (TriRect.cpp:16-19).
   *
   * @adapted IPythonMethods has no `handled` out-parameter; the return value carries it (null: not handled).
   * @param {string} name The attribute name.
   * @returns {null} Not handled.
   * @carbon
   */
  GetAttr(name)
  {
    return null;
  }

  /**
   * Assigns the Python attribute `name`. Carbon returns true but leaves `*handled` false (TriRect.cpp:21-24), so
   * the wrapper goes on to write the attribute (BluePyWrap.cpp:792-801); here false is that `handled`.
   *
   * @adapted IPythonMethods has no `handled` out-parameter; the return value carries it (false: not handled).
   * @param {string} name The attribute name.
   * @param {*} value The value.
   * @returns {boolean} False: not handled.
   * @carbon
   */
  SetAttr(name, value)
  {
    return false;
  }

  /**
   * The Python repr, naming the four edges (TriRect.cpp:26-32); Carbon sets `*handled = true`.
   *
   * @adapted IPythonMethods has no `handled` out-parameter; the return value carries it (the text: handled).
   * @returns {string} The text.
   * @carbon
   */
  Repr()
  {
    return `<Instance of 'TriRect' (left=${this.left} top=${this.top} right=${this.right} bottom=${this.bottom})>`;
  }

  /**
   * Carbon's SetDimentions, exposed as "__init__" (TriRect_Blue.cpp:47-56); Carbon's spelling. Assigns all four
   * edges, each defaulting to zero.
   *
   * @adapted JavaScript defaults replace the native optional-argument wrapper.
   * @param {number} [left=0] The left edge.
   * @param {number} [top=0] The top edge.
   * @param {number} [right=0] The right edge.
   * @param {number} [bottom=0] The bottom edge.
   */
  SetDimentions(left = 0, top = 0, right = 0, bottom = 0)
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
   * @param {number} [left] The left edge; undefined keeps the current value.
   * @param {number} [top] The top edge; undefined keeps the current value.
   * @param {number} [right] The right edge; undefined keeps the current value.
   * @param {number} [bottom] The bottom edge; undefined keeps the current value.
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
