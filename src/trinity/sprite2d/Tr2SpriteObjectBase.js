// Source: trinity/trinity/Sprite2d/Tr2SpriteObject.h
// Source: trinity/trinity/Sprite2d/Tr2SpriteObject.cpp
// Source: trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp
import { exposure as be } from "#be";
// Promoted to hand-maintained source 2026-08-22; portable sprite state is maintained here.
import { type } from "#schema";
import { ITr2SpriteObject } from "./ITr2SpriteObject.js";
import { Tr2SpriteObjectPickState } from "../generated/sprite2d/enums.js";
import { blue, INotify } from "#blue";

/**
 * Shared portable state and dirty propagation for Sprite2D objects.
 * Carbon's Python-only associatedObject property (Tr2SpriteObject_Blue.cpp:132-136) takes no row, a PyObject*
 * member having no JavaScript type; its accessors are ported over a WeakRef. Required rendering/picking remain abstract.
 * Parent and auxiliary links are non-owning in declaration traversal but remain
 * ordinary JavaScript references.
 * @adapted No own teardown hook: Sprite2d/Tr2SpriteObject.cpp:24-27 only asserts that the caller detached the parent. No active resource is released; that diagnostic is omitted without adding caller or parent-clearing policy.
 *
 * @abstract
 */
@be.define({
  notOwned: [
    "auxMouseover"
  ],
  name: "Tr2SpriteObjectBase",
  abstract: true,
  // Tr2SpriteObject.h:23-24: the C++ base list, in Carbon's order.
  inherit: [ ITr2SpriteObject, INotify ],
  interfaces: [ ITr2SpriteObject, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE ],
    [ be.ATTR, "auxMouseover", be.READ ],
    [ be.PROP, "display" ],
    [ be.ATTR, "isDirty", be.READWRITE ],
    [ be.ATTR, "displayX", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "displayY", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "displayWidth", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "displayHeight", be.READWRITE | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "pickState", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2SpriteObjectPickState" ],
    [ be.ATTR, "pickingMask", be.READWRITE ],
    [ be.METHOD, "SetDirty", be.WRAP ]
  ]
})
export class Tr2SpriteObjectBase extends ITr2SpriteObject
{

  /**
   * Required ITr2SpriteObject traversal contract, Carbon's pure virtual
   * `GatherSprites( Tr2Sprite2dScene* renderer )` (ITr2SpriteObject.h:13).
   *
   * @abstract
   * @param {Tr2Sprite2dScene} _renderer The scene gathering sprites.
   */
  @be.abstract
  GatherSprites(_renderer)
  {
  }

  /**
   * Required ITr2SpriteObject picking contract, Carbon's pure virtual
   * `PickPoint( float x, float y, Tr2Sprite2dScene* renderer )`
   * (ITr2SpriteObject.h:14).
   *
   * @abstract
   * @param {number} _x Point x.
   * @param {number} _y Point y.
   * @param {Tr2Sprite2dScene} _renderer The scene being picked.
   * @returns {ITr2SpriteObject|null} The picked object.
   */
  @be.abstract
  PickPoint(_x, _y, _renderer)
  {
  }

  /**
   * Carbon method GetDisplay.
   *
   * @implemented
   * @returns {boolean} Whether the sprite is displayed.
   * @carbon
   */
  GetDisplay()
  {
    return this._display;
  }

  /**
   * Carbon method SetDisplay.
   *
   * @adapted Retains JavaScript boolean coercion before native change detection and dirty
   *   propagation.
   * @param {boolean} value Display state.
   * @returns {void}
   * @carbon
   */
  SetDisplay(value)
  {
    const next = Boolean(value);
    if (next !== this._display)
    {
      this._display = next;
      this.SetDirty();
    }
  }

  /**
   * Carbon method GetDisplayX.
   *
   * @implemented
   * @returns {number} Display x.
   * @carbon
   */
  GetDisplayX()
  {
    return this.displayX;
  }

  /**
   * Carbon method SetDisplayX.
   *
   * @adapted Retains Number coercion through the shared scalar helper before native change
   *   detection.
   * @param {number} value Display x.
   * @returns {void}
   * @carbon
   */
  SetDisplayX(value)
  {
    this._SetDisplayValue("displayX", value);
  }

  /**
   * Carbon method GetDisplayY.
   *
   * @implemented
   * @returns {number} Display y.
   * @carbon
   */
  GetDisplayY()
  {
    return this.displayY;
  }

  /**
   * Carbon method SetDisplayY.
   *
   * @adapted Retains Number coercion through the shared scalar helper before native change
   *   detection.
   * @param {number} value Display y.
   * @returns {void}
   * @carbon
   */
  SetDisplayY(value)
  {
    this._SetDisplayValue("displayY", value);
  }

  /**
   * Carbon method GetDisplayWidth.
   *
   * @implemented
   * @returns {number} Display width.
   * @carbon
   */
  GetDisplayWidth()
  {
    return this.displayWidth;
  }

  /**
   * Carbon method SetDisplayWidth.
   *
   * @adapted Retains Number coercion through the shared scalar helper before native change
   *   detection.
   * @param {number} value Display width.
   * @returns {void}
   * @carbon
   */
  SetDisplayWidth(value)
  {
    this._SetDisplayValue("displayWidth", value);
  }

  /**
   * Carbon method GetDisplayHeight.
   *
   * @implemented
   * @returns {number} Display height.
   * @carbon
   */
  GetDisplayHeight()
  {
    return this.displayHeight;
  }

  /**
   * Carbon method SetDisplayHeight.
   *
   * @adapted Retains Number coercion through the shared scalar helper before native change
   *   detection.
   * @param {number} value Display height.
   * @returns {void}
   * @carbon
   */
  SetDisplayHeight(value)
  {
    this._SetDisplayValue("displayHeight", value);
  }

  /**
   * Carbon method SetParent.
   *
   * @implemented
   * @param {ITr2SpriteObject|null} parent New parent.
   * @returns {void}
   * @carbon
   */
  SetParent(parent)
  {
    this._parent = parent;
    this.SetDirty();
  }

  /**
   * Carbon method SetDirty (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @returns {void}
   */
  SetDirty()
  {
    this.isDirty = true;
    if (this._parent)
    {
      this._parent.SetChildDirty(this);
    }
  }

  /**
   * Carbon's base container notification is intentionally a no-op.
   *
   * @implemented
   * @param {ITr2SpriteObject|null} _child Changed child.
   * @returns {void}
   * @carbon
   */
  SetChildDirty(_child)
  {
  }

  /**
   * Carbon's base object is never an auxiliary mouse-over result.
   *
   * @implemented
   * @returns {boolean} Always false for the base object.
   * @carbon
   */
  IsAuxMouseover()
  {
    return false;
  }

  /**
   * Carbon method GetAssociatedObject (Tr2SpriteObject.cpp:131-139): the object the weak reference holds, or null.
   *
   * @adapted a JavaScript WeakRef stands for the Python weak reference; an object the collector took reads as null.
   * @returns {object|null} The associated object.
   * @carbon
   */
  GetAssociatedObject()
  {
    if (this._associatedObject !== null)
    {
      return this._associatedObject.deref() ?? null;
    }

    return null;
  }

  /**
   * Carbon method SetAssociatedObject (Tr2SpriteObject.cpp:141-156): drops the old reference, then holds the object
   * weakly; null clears it.
   *
   * @adapted a JavaScript WeakRef stands for the Python weak reference; a value WeakRef refuses throws, as PyWeakref_NewRef fails.
   * @param {object|null} obj The object to associate, or null.
   * @returns {void}
   * @carbon
   */
  SetAssociatedObject(obj)
  {
    this._associatedObject = null;
    if (obj !== null)
    {
      this._associatedObject = new WeakRef(obj);
    }
  }

  /**
   * Carbon INotify callback.
   *
   * @param {string|null} _value Changed declaration name.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_value)
  {
    this.SetDirty();
    return true;
  }

  /**
   * Updates one display scalar and marks the object dirty on change.
   * @param {string} name Scalar field name.
   * @param {number} value New scalar value.
   * @returns {void}
   */
  _SetDisplayValue(name, value)
  {
    const next = Number(value);
    if (next !== this[name])
    {
      this[name] = next;
      this.SetDirty();
    }
  }

  /** Sprite label stored as native std::wstring. @type {string} */
  @type.wstring
  name = "";

  /** Native non-owning auxiliary mouseover object; READ only. @type {ITr2SpriteObject|null} */
  @type.object.ref("ITr2SpriteObject")
  auxMouseover = null;

  /**
   * Native READWRITE display property.
   *
   * @returns {boolean} Whether the object is displayed.
   */
  @type.boolean
  get display()
  {
    return this.GetDisplay();
  }

  /**
   * Delegates external display writes to native dirty propagation.
   *
   * @param {boolean} value Display state.
   */
  set display(value)
  {
    this.SetDisplay(value);
  }

  /** Whether sprite state has changed since the last render. @type {boolean} */
  @type.boolean
  isDirty = true;

  /** Horizontal translation component, stored separately from native Vector2. @type {number} */
  @type.float32
  displayX = 0;

  /** Vertical translation component, stored separately from native Vector2. @type {number} */
  @type.float32
  displayY = 0;

  /** Displayed sprite width in pixels; external writes notify. @type {number} */
  @type.float32
  displayWidth = 0;

  /** Displayed sprite height in pixels; external writes notify. @type {number} */
  @type.float32
  displayHeight = 0;

  /**
   * Persistent native pick-state chooser controlling self/child hit testing. @type {number}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:113); chooser Tr2SpriteObjectPickStateChooser (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:10).
   */
  @type.int32
  @type.enum("trinity.Tr2SpriteObjectPickState")
  pickState = Tr2SpriteObjectPickState.TR2_SPS_ON;

  /** Optional owned mask consulted by concrete sprite picking. @type {Tr2Sprite2dPickingMask|null} */
  @type.object.ref("Tr2Sprite2dPickingMask")
  pickingMask = null;

  /**
   * Native display backing state. @type {boolean}
   *
   * @carbon
   */
  _display = true;

  /**
   * Native non-owning parent link; excluded from declared graph traversal. @type {ITr2SpriteObject|null}
   *
   * @carbon
   */
  _parent = null;

  /**
   * m_associatedObject (PyObject*, Tr2SpriteObject.h:81): the weak reference to the associated object, or null.
   * @type {WeakRef|null}
   *
   * @carbon
   */
  _associatedObject = null;

  /** Existing class-local view of the native chooser vocabulary. @type {object} */
  static Tr2SpriteObjectPickState = Tr2SpriteObjectPickState;

}

// Carbon gives this a chooser (trinity/trinity/Sprite2d/Tr2SpriteObject_Blue.cpp:10) but never registers it,
// so it takes no exposure.


// Native exposure maps both contracts, without concrete self or parent chaining.
