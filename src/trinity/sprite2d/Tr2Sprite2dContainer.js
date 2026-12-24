// Source: trinity/trinity/Sprite2d/Tr2Sprite2dContainer.h
// Source: trinity/trinity/Sprite2d/Tr2Sprite2dContainer.cpp
import { exposure as be } from "#be";
// Hand-maintained Sprite2D traversal, picking and cache policy.
import { Tr2SpriteObjectPickState } from "../generated/sprite2d/enums.js";
import { type } from "#schema";
import { Tr2Sprite2dContainerBase } from "./Tr2Sprite2dContainerBase.js";
import { blue } from "#blue";

/** Defines a pickable 2D sprite container with clipping, depth range, coordinate mode, and optional content caching. */
@be.define({
  name: "Tr2Sprite2dContainer",
  // Tr2Sprite2dContainer.h:42: the C++ base list, in Carbon's order.
  inherit: [ Tr2Sprite2dContainerBase ],
  // Tr2Sprite2dContainer_Blue.cpp:40-90, in Carbon's order.
  members: [
    [ be.ATTR, "depthMin", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "depthMax", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "absoluteCoordinates", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "clip", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "pickRadius", be.READWRITE ],
    [ be.ATTR, "cacheContents", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "isCachingContents", be.READ ]
  ],
  chainTo: Tr2Sprite2dContainerBase
})
export class Tr2Sprite2dContainer extends Tr2Sprite2dContainerBase
{

  /** m_clip (bool) [READWRITE, NOTIFY] */
  @type.boolean
  clip = false;

  /** m_cacheContents (bool) [READ] */
  @type.boolean
  isCachingContents = true;

  /** m_depthMax (float) [READWRITE, NOTIFY] */
  @type.float32
  depthMax = 1;

  /** m_depthMin (float) [READWRITE, NOTIFY] */
  @type.float32
  depthMin = -1;

  /** m_pickRadius (float) [READWRITE] */
  @type.float32
  pickRadius = 0;

  /** m_cacheContentsHint (bool) [READWRITE, NOTIFY] */
  @type.boolean
  cacheContents = false;

  /** m_absoluteCoordinates (bool) [READWRITE, NOTIFY] */
  @type.boolean
  absoluteCoordinates = false;

  /** @carbon */
  _dirtyFrameCount = 0;

  /** @carbon */
  _cleanFrameCount = 0;

  /** @carbon */
  _cachedDisplayList = null;

  /**
   * Releases the cached display list before the base detaches children.
   * Carbon: ~Tr2Sprite2dContainer (trinity/trinity/Sprite2d/Tr2Sprite2dContainer.cpp:100-106).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @returns {void}
   */
  _Destructor()
  {
    if (this._cachedDisplayList) blue.desMan.FinalDelete(this._cachedDisplayList);
    this._cachedDisplayList = null;
  }

  /**
   * Applies Carbon's dirty/clean-frame cache policy before gathering or replaying.
   *
   * @implemented
   * @param {Tr2Sprite2dScene} renderer Gathering scene.
   * @carbon
   */
  GatherSprites(renderer)
  {
    if (!this.display || (!this.children.length && !this.background.length)) return;

    if (this.displayWidth <= 0 || this.displayHeight <= 0) return;

    if (this.cacheContents)
    {
      if (this.isDirty)
      {
        this._cleanFrameCount = 0;
        if (this._dirtyFrameCount > 10)
        {
          this.isCachingContents = false;
          if (this._cachedDisplayList) blue.desMan.FinalDelete(this._cachedDisplayList);
          this._cachedDisplayList = null;
        }
        else this._dirtyFrameCount++;
      }
      else
      {
        this._dirtyFrameCount = 0;
        if (this._cleanFrameCount > 3) this.isCachingContents = true;
        else this._cleanFrameCount++;
      }
    }
    else
    {
      this._dirtyFrameCount = this._cleanFrameCount = 0;
      this.isCachingContents = false;
      if (this._cachedDisplayList) blue.desMan.FinalDelete(this._cachedDisplayList);
      this._cachedDisplayList = null;
    }

    if (this.isCachingContents && !renderer.IsCapturing())
    {
      if (this.isDirty || !this._cachedDisplayList)
      {
        const previous = this._cachedDisplayList;
        this._cachedDisplayList = null;
        const capturing = renderer.StartCapture(this);
        this._GatherSpritesHelper(renderer);

        if (capturing)
        {
          this._cachedDisplayList = renderer.EndCapture(previous);
          this.isDirty = false;
        }
        if (previous) blue.desMan.FinalDelete(previous);
      }

      if (this._cachedDisplayList) renderer.ReplayCapture(this._cachedDisplayList);
    }
    else
    {
      this._GatherSpritesHelper(renderer);
      this.isDirty = false;
    }
  }

  /**
   * Traverses nested content with translation, depth, opacity and optional clipping.
   *
   * @implemented
   * @param {Tr2Sprite2dScene} renderer Gathering scene.
   * @carbon
   */
  _GatherSpritesHelper(renderer)
  {
    if (this.absoluteCoordinates) renderer.PushTransformAbsolute();

    renderer.PushTranslation([this.displayX, this.displayY]);
    renderer.PushDepthRange(this.depthMin, this.depthMax);
    const oldOpacity = renderer.GetAccumulatedAlpha();
    renderer.SetAccumulatedAlpha(this.opacity * oldOpacity);

    if (this.clip) renderer.PushClipRectangle(0, 0, this.displayWidth, this.displayHeight);

    for (let index = this.background.length - 1; index >= 0; index--)
    {
      this.background[index].GatherSprites(renderer);
    }

    for (let index = this.children.length - 1; index >= 0; index--)
    {
      this.children[index].GatherSprites(renderer);
    }

    if (this.clip) renderer.PopClipRectangle();

    renderer.SetAccumulatedAlpha(oldOpacity);
    renderer.PopDepthRange();
    renderer.PopTranslation();

    if (this.absoluteCoordinates) renderer.PopTransformAbsolute();
  }

  /**
   * Picks visible children through native bounds, mask and clipping gates.
   *
   * @implemented
   * @param {number} x The pick x, in absolute coordinates.
   * @param {number} y The pick y, in absolute coordinates.
   * @param {Tr2Sprite2dScene} renderer Picking scene.
   * @returns {*} The child hit, or this container when picking is on and no child (or only an auxiliary-tooltip
   *   child) is hit, or null.
   * @carbon
   */
  PickPoint(x, y, renderer)
  {
    if (!this.display || this.pickState === Tr2SpriteObjectPickState.TR2_SPS_OFF) return null;

    if (this.displayWidth <= 0 || this.displayHeight <= 0) return null;

    let object = null;
    if (this.absoluteCoordinates) renderer.PushTransformAbsolute();

    renderer.PushTranslation([this.displayX, this.displayY]);
    const point = [x, y], origin = [0, 0];

    if (renderer.IsInside(point, origin, this.displayWidth, this.displayHeight, this.pickRadius)
      && (!this.pickingMask || this.pickingMask.SampleMask(renderer.InverseTransformPoint(point), origin, this.displayWidth, this.displayHeight)))
    {
      if (this.clip) renderer.PushClipRectangle(0, 0, this.displayWidth, this.displayHeight);

      for (let i = 0; i < this.children.length; i++)
      {
        const child = this.children[i];
        object = child.PickPoint(x, y, renderer);
        if (object) break;
      }

      if (this.clip) renderer.PopClipRectangle();

      if (this.pickState === Tr2SpriteObjectPickState.TR2_SPS_ON)
      {
        this.auxMouseover = null;
        if (!object) object = this;
        else if (object.IsAuxMouseover())
        {
          this.auxMouseover = object;
          object = this;
        }
      }
    }

    renderer.PopTranslation();
    if (this.absoluteCoordinates) renderer.PopTransformAbsolute();

    return object;
  }

}
