// Source: trinity/trinity/Sprite2d/Tr2Sprite2dContainer.h
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dContainer.cpp
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dContainer_Blue.cpp
import { exposure as be } from "#be";
// Promoted to hand-maintained source 2026-08-22; portable child ownership is maintained here.
import { type } from "#schema";
import { BlueList, IListNotify } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { ITr2SpriteObject } from "./ITr2SpriteObject.js";
import { Tr2SpriteObjectBase } from "./Tr2SpriteObjectBase.js";

/**
 * Shared Sprite2D container state and child-parent propagation.
 *
 * @abstract
 */
@be.define({
  name: "Tr2Sprite2dContainerBase",
  boundaries: [
    "children",
    "background"
  ],
  abstract: true,
  // Tr2Sprite2dContainer.h:14-15: the C++ base list, in Carbon's order.
  inherit: [ Tr2SpriteObjectBase, IListNotify ],
  // Tr2Sprite2dContainer_Blue.cpp:11-35, in Carbon's order.
  interfaces: [ ITr2SpriteObject, IListNotify ],
  members: [
    [ be.ATTR, "children", be.READ ],
    [ be.ATTR, "background", be.READ ],
    [ be.ATTR, "opacity", be.READWRITE | be.NOTIFY ]
  ],
  chainTo: Tr2SpriteObjectBase
})
export class Tr2Sprite2dContainerBase extends Tr2SpriteObjectBase
{

  /**
   * Wires native constructor-owned notifications for direct list edits.
   */
  constructor()
  {
    super();
    this.children.SetNotify(this);
    this.background.SetNotify(this);
  }

  /**
   * Carbon SetChildDirty (Tr2Sprite2dContainer.cpp:35-42): marks this
   * container dirty and passes the change up to its parent.
   *
   * @implemented
   * @param {ITr2SpriteObject} _child The child that changed.
   * @returns {void}
   * @carbon
   */
  SetChildDirty(_child)
  {
    this.isDirty = true;
    if (this._parent)
    {
      this._parent.SetChildDirty(this);
    }
  }

  /**
   * Detaches background items and children by setting their parent to null.
   * Carbon: ~Tr2Sprite2dContainerBase (trinity/trinity/Sprite2d/Tr2Sprite2dContainer.cpp:18-34).
   * @adapted Explicit observer detach replaces implicit BlueList destruction (blueexposure/include/BlueListUtil.h:198-204); authored lists remain retained.
   * @returns {void}
   */
  _Destructor()
  {
    for (let i = 0; i < this.background.length; i++)
    {
      const item = this.background[i];
      if (item) item.SetParent(null);
    }

    for (let j = 0; j < this.children.length; j++)
    {
      const child = this.children[j];
      if (child) child.SetParent(null);
    }
    this.background.SetNotify(null);
    this.children.SetNotify(null);
  }

  /**
   * Carbon IList notification callback.
   * Carbon declaration: Tr2Sprite2dContainerBase::OnListModified (trinity/trinity/Sprite2d/Tr2Sprite2dContainer.h:28).
   *
   * @implemented
   * @param {number} event A `BLUELISTEVENT` value: insert, remove, load finished and unload start are handled.
   * @param {number} _key The index acted on; unused.
   * @param {number} _key2 The second index; unused.
   * @param {?ITr2SpriteObject} value The item inserted or removed.
   * @param {BlueList} list The list that changed; on unload start its items lose their parent.
   * @carbon
   */
  OnListModified(event, _key, _key2, value, list)
  {
    switch (event)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
        if (value)
        {
          value.SetParent(this);
          this.SetChildDirty(value);
        }
        break;

      case BLUELISTEVENT.BELIST_REMOVED:
        if (value)
        {
          value.SetParent(null);
          this.SetChildDirty(value);
        }
        break;

      case BLUELISTEVENT.BELIST_LOADFINISHED:
        // Fix (Tr2Sprite2dContainer.cpp:44-80; Carbon known defect CE-332): Carbon has no load-finished case, and a black
        // load sends only that event (BlackReader.cpp:494-510), so children loaded from a file get no parent; here each
        // takes the container as its parent and marks it dirty, as an inserted child does.
        for (let i = 0; i < list.length; i++)
        {
          const child = list[i];
          if (child)
          {
            child.SetParent(this);
            this.SetChildDirty(child);
          }
        }
        break;

      case BLUELISTEVENT.BELIST_UNLOADSTART:
        for (let j = 0; j < list.length; j++)
        {
          const child = list[j];
          if (child)
          {
            child.SetParent(null);
          }
        }
        break;
    }
  }

  /** m_background (PITr2SpriteObjectVector) [READ] */
  @type.list("ITr2SpriteObject")
  background = new BlueList();

  /** m_children (PITr2SpriteObjectVector) [READ] */
  @type.list("ITr2SpriteObject")
  children = new BlueList();

  /** m_opacity (float) [READWRITE, NOTIFY] */
  @type.float32
  opacity = 1;

}
