import { exposure as be } from "#be";

import { ITriFunction } from "../../../blue/interfaces/ITriFunction.js";
// Source: trinity/trinity/Eve/UI/EveProjectBracket.h
// Source: trinity/trinity/Eve/UI/EveProjectBracket.cpp
// Source: trinity/trinity/Eve/UI/EveProjectBracket_Blue.cpp
// Promoted to hand-maintained source 2026-08-22; projection is portable CPU work.
import { meta, type } from "#schema";
import { blue, BlueScriptCallback } from "#blue";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { Vec3TransformByViewport } from "../../core/view/TriViewport.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { trinity } from "../../CjsTrinity.js";


const FLOAT32_MAX = 3.4028234663852886e38;


function createProjectionScratch()
{
  return {
    position: vec3.create(),
    projected: vec3.create(),
    cylindricalVertical: vec3.create(),
    cylindricalHorizontal: vec3.create()
  };
}


function projectToViewport(out, source, projection, viewport)
{
  vec3.transformMat4(out, source, projection);
  return Vec3TransformByViewport(out, viewport);
}


function bicylindricProjection(out, source, projection, viewport, scratch)
{
  const { cylindricalVertical, cylindricalHorizontal } = scratch;
  const zSquared = source[2] * source[2];
  vec3.set(cylindricalVertical, 0, -source[1], Math.sqrt(source[0] * source[0] + zSquared));
  vec3.set(cylindricalHorizontal, source[0], 0, Math.sqrt(source[1] * source[1] + zSquared));
  projectToViewport(cylindricalVertical, cylindricalVertical, projection, viewport);
  projectToViewport(cylindricalHorizontal, cylindricalHorizontal, projection, viewport);
  out[0] = cylindricalHorizontal[0];
  out[1] = cylindricalVertical[1];
  out[2] = (source[2] >= 0 ? -0.5 : 0.5) *
    (cylindricalVertical[2] + cylindricalHorizontal[2]);
  return out;
}


/** Projects an authored world position into a Sprite2D bracket. */
@be.define({
  name: "EveProjectBracket",
  // EveProjectBracket.h:17: the C++ base list, in Carbon's order.
  inherit: [ ITriFunction ],
  // EveProjectBracket_Blue.cpp:11-152, in Carbon's order.
  interfaces: [ ITriFunction ],
  // Counted pointers to the tracked ball and transform (ITriVectorFunctionPtr m_trackBall, IWorldPositionPtr
  // m_trackTransform, EveProjectBracket.h:37-41), which the 3D scene owns: ending a bracket leaves them alive.
  notOwned: [
    "trackBall",
    "trackTransform"
  ],
  members: [
    [ be.ATTR, "name", be.READWRITE ],
    [ be.ATTR, "trackBall", be.READWRITE ],
    [ be.ATTR, "ballTrackingScaling", be.READWRITE ],
    [ be.ATTR, "trackTransform", be.READWRITE ],
    [ be.ATTR, "trackPosition", be.READWRITE ],
    [ be.ATTR, "bracket", be.READWRITE ],
    [ be.ATTR, "bracketIcon", be.READWRITE ],
    [ be.ATTR, "parent", be.READWRITE ],
    [ be.ATTR, "dock", be.READWRITE ],
    [ be.ATTR, "marginLeft", be.READWRITE ],
    [ be.ATTR, "marginRight", be.READWRITE ],
    [ be.ATTR, "marginTop", be.READWRITE ],
    [ be.ATTR, "marginBottom", be.READWRITE ],
    [ be.ATTR, "minDispRange", be.READWRITE ],
    [ be.ATTR, "maxDispRange", be.READWRITE ],
    [ be.ATTR, "cameraDistance", be.READ ],
    [ be.ATTR, "offsetX", be.READWRITE ],
    [ be.ATTR, "offsetY", be.READWRITE ],
    [ be.ATTR, "integerCoordinates", be.READWRITE ],
    [ be.ATTR, "projectedPosition", be.READ ],
    [ be.ATTR, "rawProjectedPosition", be.READ ],
    [ be.ATTR, "displayChangeCallback", be.READWRITE ],
    [ be.ATTR, "bracketUpdateCallback", be.READWRITE ],
    [ be.ATTR, "isVisible", be.READ ],
    [ be.ATTR, "isInFront", be.READ ]
  ]
})
@meta.ui({
  deprecated: true
})
export class EveProjectBracket extends ITriFunction
{
  /**
   * Carbon UpdateValue (EveProjectBracket.cpp:67-239): projects the tracked
   * position through the renderer's view, projection and viewport.
   *
   * Carbon ignores the curve-set time and samples the OS frame clock,
   * BeOS->GetCurrentFrameTime(); so does this, through blue.os.
   *
   * The view, projection and viewport are the Tr2Renderer statics (cpp:85,
   * 95). Adapted: the callback member is wrapped as a
   * BlueScriptCallback at the call, which takes exactly a function or a
   * BlueScriptCallback.
   *
   * @adapted per-depth scratch records replace Carbon's stack locals.
   *   The body is in _UpdateValue, the callback member is wrapped as a BlueScriptCallback at the call, and x and y
   *   are computed in doubles.
   * @carbon
   * @param {number} _time The curve-set time; unused.
   * @returns {void} Nothing; _UpdateValue returns no value.
   */
  UpdateValue(_time)
  {
    const scratchIndex = this._scratchDepth++;
    const scratch = this._scratch[scratchIndex] ??= createProjectionScratch();
    try
    {
      return this._UpdateValue(scratch);
    }
    finally
    {
      this._scratchDepth--;
    }
  }

  /**
   * Evaluates one bracket projection using depth-indexed reentrant scratch.
   *
   * @carbon
   * @param {object} scratch The projection scratch for this call depth, holding the position and projected vectors.
   */
  _UpdateValue(scratch)
  {
    const { position, projected } = scratch;

    if (this.trackBall)
    {
      // Carbon: m_trackBall->GetValueAt(&pos, BeOS->GetCurrentFrameTime())
      // (EveProjectBracket.cpp:72) - the Be::Time overload on the OS frame's
      // sim time, which is the scene's clock (see blue-clock epoch, CcpTime).
      this.trackBall.GetValueAt__Ticks(blue.os.GetCurrentFrameTime(), position);
      vec3.scale(position, position, this.ballTrackingScaling);
    }
    else if (this.trackTransform)
    {
      this.trackTransform.GetWorldPosition(position);
    }
    else
    {
      vec3.copy(position, this.trackPosition);
    }

    vec3.transformMat4(position, position, Tr2Renderer.GetViewTransform());
    this.isInFront = position[2] <= 0;
    this.cameraDistance = Math.sqrt(position[0] * position[0] + position[1] * position[1] + position[2] * position[2]);

    const viewport = Tr2Renderer.GetViewport();
    const projection = Tr2Renderer.GetProjectionTransform();
    projectToViewport(projected, position, projection, viewport);

    let x = projected[0];
    let y = projected[1];
    this.rawProjectedPosition[0] = x;
    this.rawProjectedPosition[1] = y;

    if (!this.isInFront && !this.dock)
    {
      this.SetBracketDisplayState(false);
      return;
    }
    if (this.cameraDistance < this.minDispRange || this.cameraDistance > this.maxDispRange)
    {
      this.SetBracketDisplayState(false);
      return;
    }
    this.SetBracketDisplayState(true);

    let left = viewport.x + this.marginLeft;
    let right = viewport.x + viewport.width - this.marginRight;
    let top = viewport.y + this.marginTop;
    let bottom = viewport.y + viewport.height - this.marginBottom;
    if (this.parent)
    {
      x -= this.parent.GetDisplayX();
      y -= this.parent.GetDisplayY();
      left = this.marginLeft;
      top = this.marginTop;
      right = left + this.parent.GetDisplayWidth() - this.marginRight;
      bottom = top + this.parent.GetDisplayHeight() - this.marginBottom;
    }
    if (this.bracket)
    {
      x -= this.bracket.GetDisplayWidth() * 0.5;
      y -= this.bracket.GetDisplayHeight() * 0.5;
    }

    let debugColor = 0xffffffff;

    if (this.dock)
    {
      if (!this.isInFront || x < left || x >= right || y < top || y >= bottom)
      {
        y = bicylindricProjection(projected, position, projection, viewport, scratch)[1];
        const halfViewportHeight = viewport.height * 0.5;
        if (y >= halfViewportHeight)
        {
          y = (y - halfViewportHeight) * 1.5 + halfViewportHeight;
        }
        else
        {
          y = halfViewportHeight - (halfViewportHeight - y) * 1.5;
        }

        if (this.isInFront)
        {
          debugColor = 0xff00ff00;
        }
        else
        {
          debugColor = 0xffff0000;
        }
      }

      if (this.isInFront)
      {
        if (x < left) x = left;
        else if (x > right) x = right;
      }
      else
      {
        x = x > viewport.width * 0.5 ? left : right;
      }
      if (y < top) y = top;
      else if (y > bottom) y = bottom;
    }

    x += this.offsetX;
    y += this.offsetY;
    if (this.integerCoordinates)
    {
      x = Math.floor(x + 0.5);
      y = Math.floor(y + 0.5);
    }
    if (trinity.debugRenderer)
    {
      trinity.debugRenderer.Printf__XY(Math.trunc(x), Math.trunc(y), debugColor, "%S", this.name);
    }

    if (this.bracket)
    {
      this.bracket.SetDisplayX(x);
      this.bracket.SetDisplayY(y);
    }
    this.projectedPosition[0] = x;
    this.projectedPosition[1] = y;
    if (this.bracketUpdateCallback)
    {
      BlueScriptCallback.from(this.bracketUpdateCallback).CallVoid(this);
    }
    if (this.bracketIcon)
    {
      this.bracketIcon.SetTranslation(this.projectedPosition);
    }
  }

  /**
   * Applies one visibility transition to both owned bracket representations.
   *
   * @adapted the callback member is wrapped as a BlueScriptCallback at the
   *   call, which takes exactly a function or a BlueScriptCallback.
   * @carbon
   * @param {boolean} state The visibility to apply, converted to a boolean.
   */
  SetBracketDisplayState(state)
  {
    const next = Boolean(state);
    if (next === this.isVisible && this._isVisibleStateSet) return;
    this.isVisible = next;
    this._isVisibleStateSet = true;
    if (this.bracket) this.bracket.SetDisplay(next);
    if (this.bracketIcon) this.bracketIcon.SetDisplay(next);
    if (this.displayChangeCallback)
    {
      BlueScriptCallback.from(this.displayChangeCallback).CallVoid(this, next);
    }
  }

  /** m_marginLeft (float) [READWRITE] */
  @type.float32
  marginLeft = 0;

  /** m_marginRight (float) [READWRITE] */
  @type.float32
  marginRight = 0;

  /** m_marginTop (float) [READWRITE] */
  @type.float32
  marginTop = 0;

  /** m_marginBottom (float) [READWRITE] */
  @type.float32
  marginBottom = 0;

  /** m_ballTrackingScaling (float) [READWRITE] */
  @type.float32
  ballTrackingScaling = 1;

  /** m_bracketUpdateCallback (BlueScriptCallback) [READWRITE] */
  @type.scriptCallback
  bracketUpdateCallback = null;

  /** m_displayChangeCallback (BlueScriptCallback) [READWRITE] */
  @type.scriptCallback
  displayChangeCallback = null;

  /** m_minDispRange (float) [READWRITE] */
  @type.float32
  minDispRange = 0;

  /** m_maxDispRange (float) [READWRITE] */
  @type.float32
  maxDispRange = FLOAT32_MAX;

  /** m_trackBall (ITriVectorFunctionPtr) [READWRITE] */
  @type.object.ref("ITriVectorFunction")
  trackBall = null;

  /** m_cameraDistance (float) [READ] */
  @type.float32
  cameraDistance = 0;

  /** m_trackPosition (Vector3) [READWRITE] */
  @type.vec3
  trackPosition = vec3.create();

  /** m_isInFront (bool) [READ] */
  @type.boolean
  isInFront = true;

  /** m_offsetX (float) [READWRITE] */
  @type.float32
  offsetX = 0;

  /** m_integerCoordinates (bool) [READWRITE] */
  @type.boolean
  integerCoordinates = true;

  /** m_name (std::wstring) [READWRITE] */
  @type.wstring
  name = "";

  /** m_parent (Tr2Sprite2dContainerPtr) [READWRITE] */
  @type.object.ref("Tr2Sprite2dContainer")
  parent = null;

  /** m_dock (bool) [READWRITE] */
  @type.boolean
  dock = false;

  /** m_projectedPosition (Vector2) [READ] */
  @type.vec2
  projectedPosition = vec2.create();

  /** m_rawProjectedPosition (Vector2) [READ] */
  @type.vec2
  rawProjectedPosition = vec2.create();

  /** m_trackTransform (IWorldPositionPtr) [READWRITE] */
  @type.object.ref("IWorldPosition")
  trackTransform = null;

  /** m_bracket (Tr2Sprite2dContainerPtr) [READWRITE] */
  @type.object.ref("Tr2Sprite2dContainer")
  bracket = null;

  /** m_bracketIcon (EveSprite2dBracketPtr) [READWRITE] */
  @type.object.ref("EveSprite2dBracket")
  bracketIcon = null;

  /** m_offsetY (float) [READWRITE] */
  @type.float32
  offsetY = 0;

  /** m_isVisible (bool) [READ] */
  @type.boolean
  isVisible = true;

  /** @carbon */
  _isVisibleStateSet = false;
  /** Ours: one projection scratch per nesting depth, so a nested projection does not overwrite its caller's. */
  _scratch = [];
  /** Ours: how deep the projections currently nest, the index of the next free scratch. */
  _scratchDepth = 0;
}
