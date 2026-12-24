
import { exposure as be } from "#be";
import { ITriFunction } from "../../blue/interfaces/ITriFunction.js";
// Source: trinity/trinity/Tr2ProjectBoundingBoxBracket.h
// Source: trinity/trinity/Tr2ProjectBoundingBoxBracket.cpp
// Source: trinity/trinity/Tr2ProjectBoundingBoxBracket_Blue.cpp
// Promoted to hand-maintained source 2026-08-22; projection is portable CPU work.
import { mat4 } from "#math/mat4";
import { ITr2BoundingBox } from "../core/ITr2BoundingBox.js";
import { type } from "#schema";
import { ClassInfo } from "#exposure/ClassInfo";
import { Tr2Renderer } from "../core/Tr2Renderer.js";


const CLIP_EPSILON = 1e-5;
const BOUNDING_BOX_TYPE = ClassInfo.exposeToBlue(ITr2BoundingBox).classId;
const CLIP_LEFT = 1 << 0;
const CLIP_RIGHT = 1 << 1;
const CLIP_BOTTOM = 1 << 2;
const CLIP_TOP = 1 << 3;
const CLIP_NEAR = 1 << 4;
const CLIP_FAR = 1 << 5;
const EDGES = Object.freeze([
  [ 0, 1 ], [ 1, 3 ], [ 3, 2 ], [ 2, 0 ],
  [ 7, 6 ], [ 6, 4 ], [ 4, 5 ], [ 5, 7 ],
  [ 0, 7 ], [ 1, 6 ], [ 2, 5 ], [ 3, 4 ]
]);
const boundsMin = new Float32Array(3);
const boundsMax = new Float32Array(3);
const center = new Float32Array(3);
const viewProjection = mat4.create();
const clipCorners = Array.from({ length: 8 }, () => new Float32Array(4));
const projectablePoints = Array.from({ length: 20 }, () => new Float32Array(4));
const outcodes = new Uint32Array(8);
const projected = new Float32Array(3);
const projectedBounds = {
  x: 0,
  y: 0,
  z: 0,
  width: 0,
  height: 0,
  extendsOffscreen: false,
  coversViewport: false
};


function transformPointToClip(out, point, matrix)
{
  const x = point[0];
  const y = point[1];
  const z = point[2];
  out[0] = x * matrix[0] + y * matrix[4] + z * matrix[8] + matrix[12];
  out[1] = x * matrix[1] + y * matrix[5] + z * matrix[9] + matrix[13];
  out[2] = x * matrix[2] + y * matrix[6] + z * matrix[10] + matrix[14];
  out[3] = x * matrix[3] + y * matrix[7] + z * matrix[11] + matrix[15];
  return out;
}


function clipOutcode(point)
{
  let code = 0;
  if (point[0] + point[3] < 0) code |= CLIP_LEFT;
  if (point[3] - point[0] < 0) code |= CLIP_RIGHT;
  if (point[1] + point[3] < 0) code |= CLIP_BOTTOM;
  if (point[3] - point[1] < 0) code |= CLIP_TOP;
  if (point[2] < 0) code |= CLIP_NEAR;
  if (point[3] - point[2] < 0) code |= CLIP_FAR;
  return code;
}


function canPerspectiveDivide(point)
{
  return Math.abs(point[3]) > CLIP_EPSILON;
}


function addNearPlaneIntersection(a, b, index)
{
  const denominator = a[2] - b[2];
  if (Math.abs(denominator) <= CLIP_EPSILON) return index;

  const t = a[2] / denominator;
  const point = projectablePoints[index];
  for (let lane = 0; lane < 4; lane++)
  {
    point[lane] = a[lane] + (b[lane] - a[lane]) * t;
  }
  return canPerspectiveDivide(point) ? index + 1 : index;
}


function projectClipPoint(point, viewport, out)
{
  if (!canPerspectiveDivide(point)) return false;
  const reciprocalW = 1 / point[3];
  out[0] = viewport.x + (1 + point[0] * reciprocalW) * 0.5 * viewport.width;
  out[1] = viewport.y + (1 - point[1] * reciprocalW) * 0.5 * viewport.height;
  out[2] = viewport.minZ + point[2] * reciprocalW * (viewport.maxZ - viewport.minZ);
  return true;
}


function setCorners(min, max)
{
  setCorner(0, min[0], min[1], min[2]);
  setCorner(1, min[0], min[1], max[2]);
  setCorner(2, max[0], min[1], min[2]);
  setCorner(3, max[0], min[1], max[2]);
  setCorner(4, max[0], max[1], max[2]);
  setCorner(5, max[0], max[1], min[2]);
  setCorner(6, min[0], max[1], max[2]);
  setCorner(7, min[0], max[1], min[2]);
}


function setCorner(index, x, y, z)
{
  const corner = clipCorners[index];
  corner[0] = x;
  corner[1] = y;
  corner[2] = z;
  corner[3] = 1;
}


function projectBoundingBoxToViewport(min, max, matrix, viewport, out)
{
  setCorners(min, max);
  let combinedOutcode = 0xffffffff;
  for (let index = 0; index < clipCorners.length; index++)
  {
    transformPointToClip(clipCorners[index], clipCorners[index], matrix);
    outcodes[index] = clipOutcode(clipCorners[index]);
    combinedOutcode &= outcodes[index];
  }
  if (combinedOutcode !== 0) return false;

  let pointCount = 0;
  for (let index = 0; index < clipCorners.length; index++)
  {
    if (!(outcodes[index] & CLIP_NEAR) && canPerspectiveDivide(clipCorners[index]))
    {
      projectablePoints[pointCount++].set(clipCorners[index]);
    }
  }
  for (let i = 0; i < EDGES.length; i++)
  {
    const entry = EDGES[i];
    const start = entry[0];
    const end = entry[1];
    if ((outcodes[start] ^ outcodes[end]) & CLIP_NEAR)
    {
      pointCount = addNearPlaneIntersection(clipCorners[start], clipCorners[end], pointCount);
    }
  }
  if (!pointCount) return false;

  let hasProjectedPoint = false;
  let minX = 0;
  let minY = 0;
  let minZ = 0;
  let maxX = 0;
  let maxY = 0;
  for (let index = 0; index < pointCount; index++)
  {
    if (!projectClipPoint(projectablePoints[index], viewport, projected)) continue;
    if (!hasProjectedPoint)
    {
      minX = maxX = projected[0];
      minY = maxY = projected[1];
      minZ = projected[2];
      hasProjectedPoint = true;
    }
    else
    {
      minX = Math.min(minX, projected[0]);
      maxX = Math.max(maxX, projected[0]);
      minY = Math.min(minY, projected[1]);
      maxY = Math.max(maxY, projected[1]);
      minZ = Math.min(minZ, projected[2]);
    }
  }
  if (!hasProjectedPoint) return false;

  const viewportRight = viewport.x + viewport.width;
  const viewportBottom = viewport.y + viewport.height;
  out.x = minX;
  out.y = minY;
  out.z = minZ;
  out.width = maxX - minX;
  out.height = maxY - minY;
  out.extendsOffscreen = minX < viewport.x || minY < viewport.y || maxX > viewportRight || maxY > viewportBottom;
  out.coversViewport = minX <= viewport.x && minY <= viewport.y && maxX >= viewportRight && maxY >= viewportBottom;
  return true;
}


function boundingBoxContainsPoint(min, max, point)
{
  return point[0] >= min[0] && point[0] <= max[0] &&
    point[1] >= min[1] && point[1] <= max[1] &&
    point[2] >= min[2] && point[2] <= max[2];
}


function clampProjectedSize(size, minSize, maxSize)
{
  if (minSize > 0 && size < minSize) return minSize;
  if (maxSize > 0 && size > maxSize) return maxSize;
  return size;
}


/** Projects an owned world-space bounding box into a Sprite2D bracket. */
@be.define({
  name: "Tr2ProjectBoundingBoxBracket",
  // Tr2ProjectBoundingBoxBracket.h:14: the C++ base list, in Carbon's order.
  inherit: [ ITriFunction ],
  // Tr2ProjectBoundingBoxBracket_Blue.cpp:12-139, in Carbon's order.
  interfaces: [ ITriFunction ],
  members: [
    [ be.ATTR, "name", be.READWRITE ],
    [ be.ATTR, "object", be.READWRITE ],
    [ be.ATTR, "bracket", be.READWRITE ],
    [ be.ATTR, "parent", be.READWRITE ],
    [ be.ATTR, "minProjectedWidth", be.READWRITE ],
    [ be.ATTR, "minProjectedHeight", be.READWRITE ],
    [ be.ATTR, "maxProjectedWidth", be.READWRITE ],
    [ be.ATTR, "maxProjectedHeight", be.READWRITE ],
    [ be.ATTR, "projectedX", be.READ ],
    [ be.ATTR, "projectedY", be.READ ],
    [ be.ATTR, "projectedZ", be.READ ],
    [ be.ATTR, "projectedWidth", be.READ ],
    [ be.ATTR, "projectedHeight", be.READ ],
    [ be.ATTR, "cameraDistance", be.READ ],
    [ be.ATTR, "integerCoordinates", be.READWRITE ],
    [ be.ATTR, "debugDraw", be.READWRITE ],
    [ be.ATTR, "screenMargin", be.READWRITE ],
    [ be.ATTR, "isProjectionValid", be.READ ],
    [ be.ATTR, "containsCamera", be.READ ],
    [ be.ATTR, "extendsOffscreen", be.READ ],
    [ be.ATTR, "coversViewport", be.READ ]
  ]
})
export class Tr2ProjectBoundingBoxBracket extends ITriFunction
{
  /**
   * Carbon UpdateValue (Tr2ProjectBoundingBoxBracket.cpp:360-413, trinity a0d47196): projects the object's bounding
   * box through the renderer's view, projection and viewport.
   *
   * The view position, view, projection and viewport are the Tr2Renderer
   * statics (cpp:379, 382, 389).
   *
   * @notImplemented projects the world AABB from GetWorldBoundingBox where Carbon projects the oriented bounds from GetOrientedBoundingBox (cpp:364-371; unabsorbed c4fd6af4), and draws no debug bounds
   * @param {number} _time Native double time; not read.
   * @carbon
   */
  UpdateValue(_time)
  {
    if (!this.object || !this.object.IsBoundingBoxReady() || !this.object.GetWorldBoundingBox(boundsMin, boundsMax))
    {
      this.SetEmptyProjection();
      return;
    }

    center[0] = (boundsMax[0] + boundsMin[0]) * 0.5;
    center[1] = (boundsMax[1] + boundsMin[1]) * 0.5;
    center[2] = (boundsMax[2] + boundsMin[2]) * 0.5;
    // @notImplemented if( m_debugDraw && g_debugRenderer ) DrawDebugObb( obb ) (cpp:373-377): DrawDebugObb is not
    // ported, and UpdateValue has no path to the render context's debug renderer.

    const viewPosition = Tr2Renderer.GetViewPosition();
    const dx = viewPosition[0] - center[0];
    const dy = viewPosition[1] - center[1];
    const dz = viewPosition[2] - center[2];
    this.cameraDistance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const viewport = Tr2Renderer.GetViewport();
    if (boundingBoxContainsPoint(boundsMin, boundsMax, viewPosition))
    {
      this._SetFullViewportProjection(viewport);
      return;
    }

    const projection = Tr2Renderer.GetProjectionTransform();
    // Carbon composes view * projection; gl-matrix uses column vectors.
    mat4.multiply(viewProjection, projection, Tr2Renderer.GetViewTransform());
    if (!projectBoundingBoxToViewport(boundsMin, boundsMax, viewProjection, viewport, projectedBounds))
    {
      this.SetEmptyProjection();
      return;
    }

    this.projectedX = projectedBounds.x;
    this.projectedY = projectedBounds.y;
    this.projectedZ = projectedBounds.z;
    this.projectedWidth = projectedBounds.width;
    this.projectedHeight = projectedBounds.height;
    this.containsCamera = false;
    this.extendsOffscreen = projectedBounds.extendsOffscreen;
    this.coversViewport = projectedBounds.coversViewport;
    this._ConstrainProjection(center, viewProjection, viewport);
    this._PublishProjection(viewport);

    // @notImplemented if( debugDraw && m_isProjectionValid ) DrawDebugRect( ... ) (cpp:409-412): DrawDebugRect is not
    // ported, and UpdateValue has no path to the render context's debug renderer.
  }

  /**
   * Clears every published result and updates the attached bracket.
   *
   * @implemented
   * @carbon
   */
  SetEmptyProjection()
  {
    this.projectedX = 0;
    this.projectedY = 0;
    this.projectedZ = 0;
    this.projectedWidth = 0;
    this.projectedHeight = 0;
    this.isProjectionValid = false;
    this.containsCamera = false;
    this.extendsOffscreen = false;
    this.coversViewport = false;
    this.UpdateBracket();
  }

  /**
   * Publishes the current rectangle to the attached Sprite2D container.
   *
   * @implemented
   * @carbon
   */
  UpdateBracket()
  {
    if (!this.bracket) return;
    this.bracket.SetDisplayX(this.projectedX);
    this.bracket.SetDisplayY(this.projectedY);
    this.bracket.SetDisplayWidth(this.projectedWidth);
    this.bracket.SetDisplayHeight(this.projectedHeight);
  }

  /**
   * Publishes a projection covering the full active viewport.
   *
   * @param {object} viewport The active viewport: x, y, width, height and minZ.
   * @carbon
   */
  _SetFullViewportProjection(viewport)
  {
    this.projectedX = viewport.x;
    this.projectedY = viewport.y;
    this.projectedZ = viewport.minZ;
    this.projectedWidth = viewport.width;
    this.projectedHeight = viewport.height;
    if (!this._ClampToScreenMargin(viewport))
    {
      this.SetEmptyProjection();
      return;
    }
    this.isProjectionValid = true;
    this.containsCamera = true;
    this.extendsOffscreen = true;
    this.coversViewport = true;
    this.UpdateBracket();
  }

  /**
   * Applies authored size and integer-coordinate constraints.
   *
   * @param {vec3} boxCenter The bounding box centre in world space; with a maximum size set, its projection centres
   *   the rectangle.
   * @param {mat4} matrix The view-projection transform.
   * @param {object} viewport The active viewport.
   * @carbon
   */
  _ConstrainProjection(boxCenter, matrix, viewport)
  {
    let centerX = this.projectedX + this.projectedWidth * 0.5;
    let centerY = this.projectedY + this.projectedHeight * 0.5;
    if (this.maxProjectedWidth > 0 || this.maxProjectedHeight > 0)
    {
      transformPointToClip(projectablePoints[0], boxCenter, matrix);
      const clipCenter = projectablePoints[0];
      if (clipCenter[2] >= 0 && clipCenter[3] > 0 && projectClipPoint(clipCenter, viewport, projected))
      {
        centerX = projected[0];
        centerY = projected[1];
      }
    }

    this.projectedWidth = clampProjectedSize(this.projectedWidth, this.minProjectedWidth, this.maxProjectedWidth);
    this.projectedHeight = clampProjectedSize(this.projectedHeight, this.minProjectedHeight, this.maxProjectedHeight);
    this.projectedX = centerX - this.projectedWidth * 0.5;
    this.projectedY = centerY - this.projectedHeight * 0.5;
    if (this.integerCoordinates)
    {
      this.projectedX = Math.floor(this.projectedX + 0.5);
      this.projectedY = Math.floor(this.projectedY + 0.5);
      this.projectedWidth = Math.floor(this.projectedWidth + 0.5);
      this.projectedHeight = Math.floor(this.projectedHeight + 0.5);
    }
  }

  /**
   * Validates and publishes the current projected rectangle. Carbon: PublishProjection (cpp:489-514).
   *
   * @implemented
   * @param {object} viewport The active viewport, for the screen margin.
   * @carbon
   */
  _PublishProjection(viewport)
  {
    if (this.projectedWidth <= 0 || this.projectedHeight <= 0 || !this._ClampToScreenMargin(viewport))
    {
      this.SetEmptyProjection();
      return;
    }
    this.isProjectionValid = true;
    this.UpdateBracket();

    // @notImplemented if( m_debugDraw && g_debugRenderer ) g_debugRenderer->Printf( ... ) (cpp:506-513): the name and
    // size are not printed, as _PublishProjection has no path to the render context's debug renderer.
  }

  /**
   * Clips the projected rectangle to the configured screen margin.
   *
   * @param {object} viewport The active viewport: x, y, width and height.
   * @returns {boolean} False when nothing of the rectangle is left inside the margin; true otherwise, also when no
   *   margin is set.
   */
  _ClampToScreenMargin(viewport)
  {
    if (this.screenMargin <= 0) return true;
    const left = viewport.x + this.screenMargin;
    const top = viewport.y + this.screenMargin;
    const right = viewport.x + viewport.width - this.screenMargin;
    const bottom = viewport.y + viewport.height - this.screenMargin;
    const minX = Math.max(this.projectedX, left);
    const minY = Math.max(this.projectedY, top);
    const maxX = Math.min(this.projectedX + this.projectedWidth, right);
    const maxY = Math.min(this.projectedY + this.projectedHeight, bottom);
    if (maxX <= minX || maxY <= minY) return false;
    this.projectedX = minX;
    this.projectedY = minY;
    this.projectedWidth = maxX - minX;
    this.projectedHeight = maxY - minY;
    return true;
  }

  /** m_cameraDistance (float) [READ] */
  @type.float32
  cameraDistance = 0;

  /** m_projectedHeight (float) [READ] */
  @type.float32
  projectedHeight = 0;

  /** m_screenMargin (float) [READWRITE] */
  @type.float32
  screenMargin = 0;

  /** m_integerCoordinates (bool) [READWRITE] */
  @type.boolean
  integerCoordinates = true;

  /**
   * m_debugDraw (Tr2ProjectBoundingBoxBracket.h:43; false, cpp:349): with a debug renderer set, draws the consumed
   * bounds, the published rect, and the bracket's name and size.
   * @type {boolean}
   */
  @type.boolean
  debugDraw = false;

  /** m_maxProjectedHeight (float) [READWRITE] */
  @type.float32
  maxProjectedHeight = 0;

  /** m_maxProjectedWidth (float) [READWRITE] */
  @type.float32
  maxProjectedWidth = 0;

  /** m_minProjectedHeight (float) [READWRITE] */
  @type.float32
  minProjectedHeight = 0;

  /** m_minProjectedWidth (float) [READWRITE] */
  @type.float32
  minProjectedWidth = 0;

  /** m_name (std::wstring) [READWRITE] */
  @type.wstring
  name = "";

  /** m_object (ITr2BoundingBoxPtr) [READWRITE] */
  @type.object.ref(BOUNDING_BOX_TYPE)
  object = null;

  /** m_parent (Tr2Sprite2dContainerPtr) [READWRITE] */
  @type.object.ref("Tr2Sprite2dContainer")
  parent = null;

  /** m_bracket (Tr2Sprite2dContainerPtr) [READWRITE] */
  @type.object.ref("Tr2Sprite2dContainer")
  bracket = null;

  /** m_isProjectionValid (bool) [READ] */
  @type.boolean
  isProjectionValid = false;

  /** m_containsCamera (bool) [READ] */
  @type.boolean
  containsCamera = false;

  /** m_coversViewport (bool) [READ] */
  @type.boolean
  coversViewport = false;

  /** m_extendsOffscreen (bool) [READ] */
  @type.boolean
  extendsOffscreen = false;

  /** m_projectedWidth (float) [READ] */
  @type.float32
  projectedWidth = 0;

  /** m_projectedX (float) [READ] */
  @type.float32
  projectedX = 0;

  /** m_projectedY (float) [READ] */
  @type.float32
  projectedY = 0;

  /** m_projectedZ (float) [READ] */
  @type.float32
  projectedZ = 0;
}
