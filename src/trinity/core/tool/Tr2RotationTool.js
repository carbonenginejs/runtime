// Source: trinity/trinity/Tr2RotationTool.h
// Source: trinity/trinity/Tr2RotationTool.cpp
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { Tr2ManipulationTool } from "./Tr2ManipulationTool.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { Tr2LineSet } from "../line/Tr2LineSet.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";

const AXIS_COLORS = Object.freeze({
  x: vec4.fromValues(1, 0.01, 0.01, 1),
  y: vec4.fromValues(0.01, 1, 0.01, 1),
  z: vec4.fromValues(0.01, 0.01, 1, 1),
  w: vec4.fromValues(0, 1, 1, 1),
  ww: vec4.fromValues(0.5, 0.5, 0.5, 1)
});

/** Extends the manipulation tool with quaternion rotation state and angular precision. */
@be.define({
  name: "Tr2RotationTool",
  // Tr2RotationTool.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ Tr2ManipulationTool ],
  // Tr2RotationTool_Blue.cpp:11-16, in Carbon's order.
  interfaces: [ Tr2ManipulationTool ],
  members: [
    [ be.ATTR, "rotation", be.READ ],
    [ be.ATTR, "precision", be.READWRITE ],
    [ meta.ATTR, "wwLine", meta.READWRITE ]
  ],
  chainTo: Tr2ManipulationTool
})
export class Tr2RotationTool extends Tr2ManipulationTool
{
  /** @carbon */
  _angle = 0;

  /**
   * Native constructor creates the five rings and selects screen rotation.
   *
   * Builds the line sets, then selects the `w` axis.
   */
  constructor()
  {
    super();
    this.GenLineSets();
    this.SelectAxis("w");
  }

  /**
   * Carbon Tr2RotationTool::Move (Tr2RotationTool.cpp:19-129): native axis/view/arcball rotation from consecutive
   * plane intersections. Inverses are Carbon's Inverse, which answers a singular matrix unchanged; an axis other
   * than w, ww, x or y takes the z branch.
   *
   * @param {number} x The current screen x.
   * @param {number} y The current screen y.
   * @param {number} dx The screen x movement since the last call.
   * @param {number} dy The screen y movement since the last call.
   * @param {object} viewport The viewport: x, y, width and height.
   * @param {mat4} view The view transform.
   * @param {mat4} projection The projection transform.
   * @adapted JavaScript has no reference parameters or stack vectors: rays come back as records and temporaries are
   *   leased from the pool; the current ray is cast once and used twice where Carbon casts it twice, GetBaseVectors is
   *   called only in the axis branch, TransformNormal is a local function, and the vectors RayToPlaneIntersection
   *   answers are normalized in place
   * @carbon
   */
  Move(x, y, dx, dy, viewport, view, projection)
  {
    const vec3_0 = vec3.alloc();
    const vec3_1 = vec3.alloc();
    const mat4_0 = mat4.alloc();
    const vec3_2 = vec3.alloc();
    const mat4_1 = mat4.alloc();
    try
    {
      const position = vec3.set(vec3_0, this.localTransform[12], this.localTransform[13], this.localTransform[14]);
      const current = this.ScreenCoordinatesToRay(x, y, viewport, view, projection);
      const normal = this.GetDesiredPlaneNormal(current.ray, view, Tr2RotationTool._normal);
      const previous = this.ScreenCoordinatesToRay(x - dx, y - dy, viewport, view, projection);
      const start = this.RayToPlaneIntersection(previous.start, previous.ray, position, normal);
      const end = this.RayToPlaneIntersection(current.start, current.ray, position, normal);
      vec3.normalize(start, vec3.subtract(start, start, position));
      vec3.normalize(end, vec3.subtract(end, end, position));
      let dot = vec3.dot(start, end), sign = 1;
      if (1 - dot < 1.1920928955078125e-7) return;
      const cross = vec3.cross(vec3.zero(vec3_1), start, end);
      const transformNormal = (out, input, matrix) =>
      {
        const vec4_0 = vec4.alloc();
        try
        {
          const value = vec4.set(vec4_0, input[0], input[1], input[2], 0);
          vec4.transformMat4(value, value, matrix);
          return vec3.set(out, value[0], value[1], value[2]);
        }
        finally
        {
          vec4.unalloc(vec4_0);
        }
      };
      if (this.selectedAxis === "w")
      {
        const viewDirection = [view[2], view[6], view[10]];
        transformNormal(this._movement, viewDirection, mat4.inverseCarbon(mat4_0, this.localTransform));
        const rdot = vec3.dot(this._movement, viewDirection), ddot = vec3.dot(cross, this._movement);
        if (ddot < 0 && rdot > 0 || ddot > 0 && rdot < 0) sign = -1;
      }
      else if (this.selectedAxis === "ww")
      {
        const currentPoint = this.Hemisphere(x, y, viewport, view, projection, Tr2RotationTool._currentPoint);
        const previousPoint = this.Hemisphere(x - dx, y - dy, viewport, view, projection, Tr2RotationTool._previousPoint);
        const axis = vec3.cross(vec3.zero(vec3_2), previousPoint, currentPoint);
        transformNormal(axis, axis, mat4.inverseCarbon(mat4_1, view));
        transformNormal(this._movement, axis, mat4.inverseCarbon(mat4_0, this.localTransform));
        dot = vec3.dot(currentPoint, previousPoint);
      }
      else
      {
        const index = this.selectedAxis === "x" ? 0 : this.selectedAxis === "y" ? 1 : 2;
        const axis = this.GetBaseVectors(Tr2RotationTool._xAxis, Tr2RotationTool._yAxis, Tr2RotationTool._zAxis)[index];
        vec3.copy(this._movement, this.GetUnTransformedBaseVectors(Tr2RotationTool._localX, Tr2RotationTool._localY, Tr2RotationTool._localZ)[index]);
        if (vec3.dot(cross, axis) < 0) sign = -1;
      }
      this._angle = Math.acos(dot) * sign * this.precision;
      this._moved = true;
    }
    finally
    {
      vec3.unalloc(vec3_0);
      vec3.unalloc(vec3_1);
      mat4.unalloc(mat4_0);
      vec3.unalloc(vec3_2);
      mat4.unalloc(mat4_1);
    }
  }

  /**
   * Native rotation prepends in Carbon and therefore postmultiplies here.
   *
   * @param {object} context The render context; not read by this body.
   * @adapted JavaScript has no stack values: temporaries are leased from the pool and returned in a finally, and the
   *   axis is normalized before gl-matrix's fromRotation, which refuses an axis shorter than 1e-6 where Carbon's
   *   RotationMatrix normalizes any; takes the frame context its base declares, unread, where Carbon's Update takes
   *   nothing. A zero axis whose matrix is not the identity is the marked Fix
   * @carbon
   */
  Update(context)
  {
    const vec3_0 = vec3.alloc();
    const mat4_0 = mat4.alloc();
    const mat4_1 = mat4.alloc();
    const mat4_2 = mat4.alloc();
    try
    {
      if (this._moved)
      {
        // RotationMatrix( m_movement, m_angle ) (cpp:373; Matrix_inline.h:388-413): fromRotation answers null, leaving the
        // identity, only for the zero axis Normalize answers for a zero vector.
        const axis = vec3.normalize(vec3_0, this._movement);
        const rotation = mat4.fromRotation(mat4.identity(mat4_0), this._angle, axis);
        // Fix (Tr2RotationTool.cpp:373-385; Carbon known defect CE-467): a zero axis comes from the "ww" arm's
        // Cross( preP, curP ) (cpp:86-92), and Carbon's matrix is then diag( cos( angle ) ) (Matrix_inline.h:388-413).
        // Where the float cosine is 1, as for equal points or for antipodal points at precision 2, that is the identity,
        // which the port applies with the callback, as Carbon does. Where it is not 1 the matrix mirrors the tool
        // (antipodal points at precision 1: diag( -1 )) or scales it, and where the angle is NaN (a float dot just above 1)
        // the matrix is NaN; the port drops those moves without the callback.
        if (rotation !== null || Math.fround(Math.cos(this._angle)) === 1)
        {
          const next = mat4.multiply(mat4.identity(mat4_1), this.localTransform, mat4_0);
          if (this.OnMoveCallback(this.localTransform, next))
          {
            mat4.copy(this.localTransform, next);
            mat4.getRotation(this.rotation, next);
            vec3.zero(this._movement);
          }
        }
        this._moved = false;
      }
      mat4.multiply(this.worldTransform, mat4.fromTranslation(mat4.identity(mat4_2), this.pivot), this.localTransform);
      const primitives = this.primitives;
      for (let i = 0; i < primitives.length; i++)
      {
        const primitive = primitives[i];
        mat4.copy(primitive.localTransform, this.localTransform);
        primitive.UpdateTransform();
      }
    }
    finally
    {
      vec3.unalloc(vec3_0);
      mat4.unalloc(mat4_0);
      mat4.unalloc(mat4_1);
      mat4.unalloc(mat4_2);
    }
  }

  /**
   * Carbon Tr2RotationTool::GenLineSets (cpp:218-366): the arcball ring picked by its disk, then the screen ring and
   * the x, y and z rings, each picked by a prism around every segment. Each ring's name, flags and effects are set
   * after its SubmitChanges, as Carbon.
   *
   * @adapted JavaScript has no CreateInstance failure or delete[]: the four prism-picked rings are built in one loop
   *   over arrays, and the matrices are leased from the pool and returned in a finally
   * @carbon
   */
  GenLineSets()
  {
    const mat4_0 = mat4.alloc();
    const mat4_1 = mat4.alloc();
    try
    {
      const sphereEffect = new Tr2Effect(), lineEffect = new Tr2Effect(), pickEffect = new Tr2Effect();
      sphereEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Utility/LinesRotationTool.fx");
      lineEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Utility/LinesNoZ.fx");
      pickEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Utility/PrimitivePicking.fx");

      this.xLine = new Tr2LineSet();
      this.yLine = new Tr2LineSet();
      this.zLine = new Tr2LineSet();
      this.wLine = new Tr2LineSet();
      this.wwLine = new Tr2LineSet();

      const wwColor = AXIS_COLORS.ww;
      const circle = Tr2ManipulationTool.getCirclePoints(1, 60);
      for (let i = 0; i < circle.length; i += 2) this.wwLine.AddLine(circle[i], wwColor, circle[i + 1], wwColor);
      const disk = Tr2ManipulationTool.getCircleTriangles(1, 60);
      for (let i = 0; i < disk.length; i += 3) this.wwLine.AddPickingTriangle(disk[i], disk[i + 1], disk[i + 2]);
      this.wwLine.SubmitChanges();
      this.wwLine.name = "ww";
      this.wwLine.scaleByDistanceToView = true;
      this.wwLine.effect = lineEffect;
      this.wwLine.pickEffect = pickEffect;
      this.wwLine.viewOriented = true;

      const rings = [
        [ this.wLine, "w", 1.2, null, lineEffect ],
        [ this.xLine, "x", 1, mat4.fromYRotation(mat4_0, Math.PI / 2), sphereEffect ],
        [ this.yLine, "y", 1, mat4.fromXRotation(mat4_1, Math.PI / 2), sphereEffect ],
        [ this.zLine, "z", 1, null, sphereEffect ]
      ];
      for (let k = 0; k < rings.length; k++)
      {
        const ring = rings[k], line = ring[0], name = ring[1], radius = ring[2], rotateMat = ring[3], effect = ring[4];
        const color = AXIS_COLORS[name];
        // TransformCoords( c_tris, numVectors, rotateMat ) for x and y (cpp:292-293, :317-318); the corners are float
        // vectors, as Carbon's, before the prisms are built from them.
        const points = Tr2ManipulationTool.getCirclePoints(radius, 60)
          .map(point => rotateMat === null ? vec3.clone(point) : vec3.transformMat4(vec3.create(), point, rotateMat)); // alloc: vertices retained for primitive construction.
        for (let i = 0; i < points.length; i += 2)
        {
          line.AddLine(points[i], color, points[i + 1], color);
          const triangles = Tr2ManipulationTool.getTrianglesAroundLine(points[i], points[i + 1], 0.08);
          for (let j = 0; j < triangles.length; j += 3) line.AddPickingTriangle(triangles[j], triangles[j + 1], triangles[j + 2]);
        }
        line.SubmitChanges();
        line.name = name;
        line.scaleByDistanceToView = true;
        line.effect = effect;
        line.pickEffect = pickEffect;
        if (name === "w") line.viewOriented = true;
      }

      this.primitives.push(this.wwLine, this.wLine, this.xLine, this.yLine, this.zLine);
    }
    finally
    {
      mat4.unalloc(mat4_0);
      mat4.unalloc(mat4_1);
    }
  }

  /** m_precision (float) [READWRITE] */
  @type.float32
  precision = 1;

  /** m_rotation (Quaternion) [READ] */
  @type.quat
  rotation = quat.create();

  /**
   * Carbon `Tr2LineSetPtr m_xLine` (Tr2RotationTool.h:29); GenLineSets creates it.
   *
   * @carbon
   */
  xLine = null;

  /**
   * Carbon `Tr2LineSetPtr m_yLine` (Tr2RotationTool.h:30); GenLineSets creates it.
   *
   * @carbon
   */
  yLine = null;

  /**
   * Carbon `Tr2LineSetPtr m_zLine` (Tr2RotationTool.h:31); GenLineSets creates it.
   *
   * @carbon
   */
  zLine = null;

  /**
   * Carbon `Tr2LineSetPtr m_wLine` (Tr2RotationTool.h:32); GenLineSets creates it.
   *
   * @carbon
   */
  wLine = null;

  /**
   * m_wwLine (Tr2LineSetPtr, Tr2RotationTool.h:33): the screen-space ring
   *  primitive whose scale is the arcball radius, built by GenLineSets.
   *
   * @adapted Carbon declares m_wwLine (trinity/trinity/Tr2RotationTool.h:33) but does not expose it; exposed here for the values interface.
   * @carbon
   */
  @type.object.ref("Tr2LineSet")
  wwLine = null;

  /**
   * Carbon GetDesiredPlaneNormal (Tr2RotationTool.cpp:131-165), the rotation
   * tool's override: the best drag plane for the selected gizmo axis. The
   * view direction is the view matrix's third column (_13/_23/_33 -> gl
   * [2],[6],[10]); the screen-space handles ("w"/"ww") use it directly, an
   * axis handle uses that axis flipped toward the camera when
   * Dot(view, axis) > 0. Always normalised.
   *
   * @implemented
   * @param {Float32Array} _ray Unused by this override, as in Carbon.
   * @param {Float32Array} viewMatrix
   * @param {Float32Array} out Caller-owned.
   * @returns {Float32Array} The plane normal.
   * @carbon
   */
  GetDesiredPlaneNormal(_ray, viewMatrix, out)
  {
    vec3.set(Tr2RotationTool._view, viewMatrix[2], viewMatrix[6], viewMatrix[10]);

    if (this.selectedAxis === "w" || this.selectedAxis === "ww")
    {
      return vec3.normalize(out, vec3.copy(out, Tr2RotationTool._view));
    }

    const [ xAxis, yAxis, zAxis ] = this.GetBaseVectors(
      Tr2RotationTool._xAxis, Tr2RotationTool._yAxis, Tr2RotationTool._zAxis);
    const axis = this.selectedAxis === "x" ? xAxis : this.selectedAxis === "y" ? yAxis : zAxis;

    vec3.copy(out, axis);
    if (vec3.dot(Tr2RotationTool._view, out) > 0)
    {
      vec3.negate(out, out);
    }
    return vec3.normalize(out, out);
  }

  /**
   * Carbon GetUnTransformedBaseVectors (Tr2RotationTool.cpp:211-216): the
   * identity axes, the untransformed counterpart to GetBaseVectors.
   *
   * @param {vec3} outX Receives the x axis.
   * @param {vec3} outY Receives the y axis.
   * @param {vec3} outZ Receives the z axis.
   * @returns {Array<vec3>} `[outX, outY, outZ]`.
   * @implemented
   * @carbon
   */
  GetUnTransformedBaseVectors(outX, outY, outZ)
  {
    vec3.set(outX, 1, 0, 0);
    vec3.set(outY, 0, 1, 0);
    vec3.set(outZ, 0, 0, 1);
    return [ outX, outY, outZ ];
  }

  /**
   * Carbon Hemisphere (Tr2RotationTool.cpp:396-439): maps a mouse position
   * onto the arcball. Projects the gizmo centre and a point one ring-radius
   * along the camera-right axis to derive the ring's pixel radius (plus 16px
   * for the cursor), normalises the mouse offset by it (y screen-inverted),
   * and lifts z as `1 - d` for d <= 1 - a CONE, not a hemisphere, despite
   * the name; transcribed as Carbon computes it. Returns the normalised
   * vector, in view space.
   *
   * Compositions follow the row-vector rule: Carbon's `view * projection`
   * is `mat4.multiply(out, projection, view)` here, and `v * M` is
   * `transformMat4(v, M)` over the shared byte layout.
   *
   * @implemented
   * @param {number} mouseX
   * @param {number} mouseY
   * @param {{x:number,y:number,width:number,height:number}} viewport Tr2Viewport's m_x/m_y/m_width/m_height.
   * @param {Float32Array} viewMatrix
   * @param {Float32Array} projectionMatrix
   * @param {Float32Array} out Caller-owned.
   * @returns {Float32Array} The arcball vector.
   * @carbon
   */
  Hemisphere(mouseX, mouseY, viewport, viewMatrix, projectionMatrix, out)
  {
    const viewProj = mat4.multiply(Tr2RotationTool._viewProj, projectionMatrix, viewMatrix);

    const project = (point, screen) =>
    {
      const projected = vec4.transformMat4(
        Tr2RotationTool._projected,
        vec4.set(Tr2RotationTool._projected, point[0], point[1], point[2], 1),
        viewProj);
      screen[0] = viewport.x + viewport.width * (0.5 + 0.5 * projected[0] / projected[3]);
      screen[1] = viewport.y + viewport.height * (0.5 - 0.5 * projected[1] / projected[3]);
      return screen;
    };

    // The ring radius comes from the ww line primitive's scale (cpp:412).
    const radius = this.wwLine.scale;
    const world = this.worldTransform;
    const center = vec3.set(Tr2RotationTool._center, world[12], world[13], world[14]);
    // viewMatrix._11/_21/_31 is the view matrix's first column: camera right.
    const side = vec3.set(Tr2RotationTool._side,
      center[0] - viewMatrix[0] * radius,
      center[1] - viewMatrix[4] * radius,
      center[2] - viewMatrix[8] * radius);

    const screenCenter = project(center, Tr2RotationTool._screenCenter);
    const screenSide = project(side, Tr2RotationTool._screenSide);
    const dx = screenCenter[0] - screenSide[0];
    const dy = screenCenter[1] - screenSide[1];
    // "add the width of the cursor" (cpp:424).
    const radiusPixels = Math.sqrt(dx * dx + dy * dy) + 16;

    const px = (mouseX - screenCenter[0]) / radiusPixels;
    const py = (screenCenter[1] - mouseY) / radiusPixels;
    const d = Math.sqrt(px * px + py * py);
    const z = d <= 1 ? 1 - d : 0;

    return vec3.normalize(out, vec3.set(out, px, py, z));
  }

  /**
   * Returns all authored rotation primitives in their stored order.
   *
   * @adapted JavaScript returns a fresh array instead of Carbon's reused private
   *   visible-object vector.
   * @returns {Array<object>} A new array of the tool's primitives.
   * @carbon
   */
  GetPrimitivesToRender()
  {
    return Array.from(this.primitives);
  }

  /**
   * Restores Carbon's authored axis and ring colours.
   *
   * @implemented
   * @carbon
   */
  ResetPrimitiveColors()
  {
    const primitives = this.primitives;
    for (let i = 0; i < primitives.length; i++)
    {
      const primitive = primitives[i];
      const color = AXIS_COLORS[primitive.name];
      if (color)
      {
        primitive.SetCurrentColor(color);
      }
    }
  }

  static _view = vec3.create();
  static _xAxis = vec3.create();
  static _yAxis = vec3.create();
  static _zAxis = vec3.create();
  static _viewProj = mat4.create();
  static _projected = vec4.create();
  static _center = vec3.create();
  static _side = vec3.create();
  static _screenCenter = vec2.create();
  static _screenSide = vec2.create();
  /** Move's plane normal, hemisphere points and untransformed base vectors. */
  static _normal = vec3.create();
  static _currentPoint = vec3.create();
  static _previousPoint = vec3.create();
  static _localX = vec3.create();
  static _localY = vec3.create();
  static _localZ = vec3.create();

}
