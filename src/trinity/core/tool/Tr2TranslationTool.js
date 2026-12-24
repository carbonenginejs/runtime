// Source: trinity/trinity/Tr2TranslationTool.h
// Source: trinity/trinity/Tr2TranslationTool.cpp
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { Tr2ManipulationTool } from "./Tr2ManipulationTool.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { Tr2LineSet } from "../line/Tr2LineSet.js";
import { Tr2SolidSet } from "../line/Tr2SolidSet.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";

const AXIS_COLORS = Object.freeze({
  x: vec4.fromValues(1, 0.01, 0.01, 1),
  y: vec4.fromValues(0.01, 1, 0.01, 1),
  z: vec4.fromValues(0.01, 0.01, 1, 1),
  w: vec4.fromValues(0, 1, 1, 1)
});

/** Extends the manipulation tool with the current three-axis translation result. */
@be.define({
  name: "Tr2TranslationTool",
  // Tr2TranslationTool.h:8-9: the C++ base list, in Carbon's order.
  inherit: [ Tr2ManipulationTool ],
  // Tr2TranslationTool_Blue.cpp:11-15, in Carbon's order.
  interfaces: [ Tr2ManipulationTool ],
  members: [
    [ be.ATTR, "translation", be.READ ]
  ],
  chainTo: Tr2ManipulationTool
})
export class Tr2TranslationTool extends Tr2ManipulationTool
{
  /**
   * Native constructor builds arrows and selects the free-move ring.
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
   * Carbon Tr2TranslationTool::Move (cpp:20-87): projected incremental movement along the selected local basis. The
   * tool is marked moved before the axis is tested (cpp:59), so an unknown axis marks it moved and adds nothing.
   *
   * @param {number} _x The current screen x; ignored.
   * @param {number} _y The current screen y; ignored.
   * @param {number} dx The screen x movement since the last call.
   * @param {number} dy The screen y movement since the last call.
   * @param {object} viewport The viewport: x, y, width and height.
   * @param {mat4} view The view transform.
   * @param {mat4} projection The projection transform.
   * @adapted JavaScript has no stack vectors: the position is leased from the pool and returned in a finally
   * @carbon
   */
  Move(_x, _y, dx, dy, viewport, view, projection)
  {
    const vec3_0 = vec3.alloc();
    try
    {
      const position = vec3.set(vec3_0, this.localTransform[12], this.localTransform[13], this.localTransform[14]);
      const screen = this.PointToScreenCoordinates(position, viewport, view, projection);
      const x = Math.trunc(screen[0]), y = Math.trunc(screen[1]);
      const ray = this.ScreenCoordinatesToRay(x, y, viewport, view, projection);
      const normal = this.GetDesiredPlaneNormal(ray.ray, view);
      const delta = this.MovePointOnPlane(x, y, x + dx, y + dy, position, normal, viewport, view, projection);
      this._moved = true;
      if (this.selectedAxis !== "w")
      {
        const index = ["x", "y", "z"].indexOf(this.selectedAxis);
        if (index < 0) return;
        const axis = this.GetBaseVectors(Tr2TranslationTool._xAxis, Tr2TranslationTool._yAxis, Tr2TranslationTool._zAxis)[index];
        vec3.scale(delta, axis, vec3.dot(delta, axis));
      }
      vec3.add(this._movement, this._movement, delta);
    }
    finally
    {
      vec3.unalloc(vec3_0);
    }
  }

  /**
   * Native callback veto and world/local transform propagation.
   *
   * @param {object} context The render context; not read by this body.
   * @adapted JavaScript has no stack matrices: temporaries are leased from the pool and returned in a finally; takes
   *   the frame context its base declares, unread, where Carbon's Update takes nothing
   * @carbon
   */
  Update(context)
  {
    const mat4_0 = mat4.alloc();
    const mat4_1 = mat4.alloc();
    const mat4_2 = mat4.alloc();
    try
    {
      if (this._moved)
      {
        const translation = mat4.fromTranslation(mat4.identity(mat4_0), this._movement);
        const next = mat4.multiply(mat4.identity(mat4_1), translation, this.localTransform);
        if (this.OnMoveCallback(this.localTransform, next))
        {
          mat4.copy(this.localTransform, next);
          vec3.set(this.translation, next[12], next[13], next[14]);
          vec3.zero(this._movement);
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
      mat4.unalloc(mat4_0);
      mat4.unalloc(mat4_1);
      mat4.unalloc(mat4_2);
    }
  }

  /**
   * Carbon Tr2TranslationTool::GenLineSets (cpp:139-300): three axis lines with picking prisms, three cones and the
   * view-oriented centre ring. Each primitive's name, flags and effects are set after its SubmitChanges, as Carbon.
   *
   * @adapted JavaScript has no CreateInstance failure or delete[]: the axis lines and cones are built in loops over
   *   arrays, and the matrices are leased from the pool and returned in a finally
   * @carbon
   */
  GenLineSets()
  {
    const mat4_0 = mat4.alloc();
    const mat4_1 = mat4.alloc();
    const mat4_2 = mat4.alloc();
    const mat4_3 = mat4.alloc();
    try
    {
      // Carbon (row-vector): transform = translation * rotateMat - lift the cone to y = 1, then turn it onto its axis.
      const translation = mat4.fromTranslation(mat4_0, [0, 1, 0]);
      const transforms = [
        mat4.multiply(mat4_1, mat4.fromZRotation(mat4_3, -Math.PI / 2), translation),
        translation,
        mat4.multiply(mat4_2, mat4.fromXRotation(mat4_3, Math.PI / 2), translation)
      ];
      const names = ["x", "y", "z"], subDivisions = 20;

      const solidEffect = new Tr2Effect(), lineEffect = new Tr2Effect(), pickEffect = new Tr2Effect();
      solidEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Utility/SolidsNoZ.fx");
      lineEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Utility/LinesNoZ.fx");
      pickEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Utility/PrimitivePicking.fx");

      const lines = [];
      for (let axis = 0; axis < 3; axis++)
      {
        const color = AXIS_COLORS[names[axis]], end = [0, 0, 0], start = [0, 0, 0];
        end[axis] = 1;
        start[axis] = 0.3;
        const line = new Tr2LineSet();
        line.AddLine([0, 0, 0], color, end, color);
        const triangles = Tr2ManipulationTool.getTrianglesAroundLine(start, end, 0.08);
        for (let i = 0; i < triangles.length; i += 3) line.AddPickingTriangle(triangles[i], triangles[i + 1], triangles[i + 2]);
        line.SubmitChanges();
        line.name = names[axis];
        lines.push(line);
      }
      for (let i = 0; i < lines.length; i++)
      {
        const line = lines[i];
        line.scaleByDistanceToView = true;
        line.effect = lineEffect;
        line.pickEffect = pickEffect;
      }

      for (let axis = 0; axis < 3; axis++)
      {
        const color = AXIS_COLORS[names[axis]];
        const cone = new Tr2SolidSet();
        const points = Tr2ManipulationTool.getConeTriangles(0.25, 0.075, subDivisions);
        // TransformCoords( c_tris, numVectors, transform ) (cpp:221, :239, :259): in place, on the cone's own corners.
        for (let i = 0; i < points.length; i++)
        {
          const point = points[i];
          vec3.transformMat4(point, point, transforms[axis]);
        }
        for (let i = 0; i < points.length; i += 3) cone.AddTriangle(points[i], color, points[i + 1], color, points[i + 2], color);
        cone.SubmitChanges();
        cone.name = names[axis];
        cone.scaleByDistanceToView = true;
        cone.effect = solidEffect;
        cone.pickEffect = pickEffect;
        this.primitives.push(cone);
      }

      const wLine = new Tr2LineSet(), color = AXIS_COLORS.w;
      const points = Tr2ManipulationTool.getCirclePoints(0.25, subDivisions);
      for (let i = 0; i < points.length; i += 2) wLine.AddLine(points[i], color, points[i + 1], color);
      const triangles = Tr2ManipulationTool.getCircleTriangles(0.25, subDivisions);
      for (let i = 0; i < triangles.length; i += 3) wLine.AddPickingTriangle(triangles[i], triangles[i + 1], triangles[i + 2]);
      wLine.SubmitChanges();
      wLine.name = "w";
      wLine.scaleByDistanceToView = true;
      wLine.effect = lineEffect;
      wLine.pickEffect = pickEffect;
      wLine.viewOriented = true;

      this.primitives.push(wLine, ...lines);
    }
    finally
    {
      mat4.unalloc(mat4_0);
      mat4.unalloc(mat4_1);
      mat4.unalloc(mat4_2);
      mat4.unalloc(mat4_3);
    }
  }

  /** m_translation (Vector3) [READ] */
  @type.vec3
  translation = vec3.create();

  /**
   * Returns the full tool, or the captured axis and centre primitive.
   *
   * @adapted JavaScript returns a fresh array instead of Carbon's reused private
   *   visible-object vector.
   * @returns {Array<object>} A new array of the primitives to draw.
   * @carbon
   */
  GetPrimitivesToRender()
  {
    if (!this.captured)
    {
      return Array.from(this.primitives);
    }
    return this.primitives.filter(primitive =>
      primitive.name === "w" || primitive.name === this.selectedAxis);
  }

  /**
   * Restores Carbon's authored axis and centre colours.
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

  /** Move's world base vectors. */
  static _xAxis = vec3.create();
  static _yAxis = vec3.create();
  static _zAxis = vec3.create();
}
