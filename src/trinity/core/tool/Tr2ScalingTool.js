// Source: trinity/trinity/Tr2ScalingTool.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { Tr2ManipulationTool } from "./Tr2ManipulationTool.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { quat } from "#math/quat";
import { Tr2LineSet } from "../line/Tr2LineSet.js";
import { Tr2SolidSet } from "../line/Tr2SolidSet.js";
import { Tr2PrimitiveSet } from "../line/Tr2PrimitiveSet.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2Renderer } from "../Tr2Renderer.js";

const AXIS_COLORS = Object.freeze({
  x: vec4.fromValues(1, 0.01, 0.01, 1),
  y: vec4.fromValues(0.01, 1, 0.01, 1),
  z: vec4.fromValues(0.01, 0.01, 1, 1),
  w: vec4.fromValues(0, 1, 1, 1)
});

/** An interactive scaling manipulator that turns pointer drags along a selected axis into a scale. */
@be.define({
  name: "Tr2ScalingTool",
  // Tr2ScalingTool.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ Tr2ManipulationTool ],
  interfaces: [ Tr2ManipulationTool ],
  members: [
    [ be.METHOD, "ResetPrimitives", be.WRAP ],
    [ be.ATTR, "scale", be.READ ]
  ],
  chainTo: Tr2ManipulationTool
})
export class Tr2ScalingTool extends Tr2ManipulationTool
{
  /** @carbon */
  _initialLength = 1;
  /** @carbon */
  _initialScale = vec3.fromValues(1, 1, 1);

  /**
   * Carbon `Tr2SolidSetPtr m_xBox` (Tr2ScalingTool.h:31); GenLineSets creates it.
   *
   * @carbon
   */
  xBox = null;

  /**
   * Carbon `Tr2SolidSetPtr m_yBox` (Tr2ScalingTool.h:32); GenLineSets creates it.
   *
   * @carbon
   */
  yBox = null;

  /**
   * Carbon `Tr2SolidSetPtr m_zBox` (Tr2ScalingTool.h:33); GenLineSets creates it.
   *
   * @carbon
   */
  zBox = null;

  /**
   * Carbon `Tr2SolidSetPtr m_wBox` (Tr2ScalingTool.h:34); GenLineSets creates it.
   *
   * @carbon
   */
  wBox = null;

  /**
   * Carbon `Tr2LineSetPtr m_xLine` (Tr2ScalingTool.h:35); GenLineSets creates it.
   *
   * @carbon
   */
  xLine = null;

  /**
   * Carbon `Tr2LineSetPtr m_yLine` (Tr2ScalingTool.h:36); GenLineSets creates it.
   *
   * @carbon
   */
  yLine = null;

  /**
   * Carbon `Tr2LineSetPtr m_zLine` (Tr2ScalingTool.h:37); GenLineSets creates it.
   *
   * @carbon
   */
  zLine = null;

  /**
   * Native constructor creates the scale boxes and guide lines.
   *
   * Builds the line sets, selects the `w` axis and initializes from the local transform.
   */
  constructor()
  {
    super();
    this.GenLineSets();
    this.SelectAxis("w");
    this.Init(this.localTransform);
  }

  /**
   * Native initialization separates the tool's scale from its display transform.
   *
   * @param {mat4} transform The transform whose translation and rotation become the tool's local transform.
   * @adapted JavaScript has no stack values: temporaries are leased from the pool and returned in a finally. Carbon's
   *   unused reads of the world translation and the x box's centre of mass (cpp:498-502) are absent: GetCenterOfMass
   *   writes nothing (Tr2SolidSet.cpp:113-134) and neither value is read
   * @carbon
   */
  Init(transform)
  {
    const vec3_0 = vec3.alloc();
    const vec3_1 = vec3.alloc();
    const quat_0 = quat.alloc();
    const mat4_0 = mat4.alloc();
    try
    {
      // Decompose( scaling, rotation, pos, initialTransform ) (Tr2ScalingTool.cpp:488).
      const position = vec3_0, scale = vec3_1, rotation = quat_0;
      mat4.decomposeCarbon(transform, rotation, position, scale);
      mat4.fromRotationTranslation(this.localTransform, rotation, position);
      mat4.multiply(this.worldTransform, mat4.fromTranslation(mat4.identity(mat4_0), this.pivot), this.localTransform);
      this.ResetPrimitives();
      this._initialLength = -1;
      vec3.copy(this.scale, scale);
      vec3.copy(this._initialScale, scale);
    }
    finally
    {
      vec3.unalloc(vec3_0);
      vec3.unalloc(vec3_1);
      quat.unalloc(quat_0);
      mat4.unalloc(mat4_0);
    }
  }

  /**
   * Native projected drag; scale callbacks carry scaling matrices, not object transforms.
   *
   * @param {number} _mouseX The current screen x; ignored.
   * @param {number} _mouseY The current screen y; ignored.
   * @param {number} dx The screen x movement since the last call.
   * @param {number} dy The screen y movement since the last call.
   * @param {object} viewport The viewport: x, y, width and height.
   * @param {mat4} view The view transform.
   * @param {mat4} projection The projection transform.
   * @adapted JavaScript has no reference parameters or stack vectors: rays and screen points come back as values and
   *   temporaries are leased from the pool. Carbon's file-local TransformPoint is a closure made on each call, which
   *   throws when gl-matrix answers null for a singular view. The "w" and single-axis arms are one path, and
   *   GetBaseVectors is called once. Returns when the initial length is 0, where Carbon divides by it
   * @carbon
   */
  Move(_mouseX, _mouseY, dx, dy, viewport, view, projection)
  {
    const vec3_0 = vec3.alloc();
    const vec3_1 = vec3.alloc();
    const vec3_2 = vec3.alloc();
    const vec3_3 = vec3.alloc();
    const mat4_0 = mat4.alloc();
    const mat4_1 = mat4.alloc();
    const mat4_2 = mat4.alloc();
    const mat4_3 = mat4.alloc();
    try
    {
      // Carbon Tr2ScalingTool::Move evaluates even at zero delta: its ratio
      // reflects the preceding handle movement, which may still need applying.
      const position = vec3.set(vec3_0, this.localTransform[12], this.localTransform[13], this.localTransform[14]);
      const transformPoint = (point, solid) =>
      {
        const mat4_0 = mat4.alloc();
        try
        {
          const inverse = mat4.invert(mat4.identity(mat4_0), view);
          if (!inverse) throw new RangeError("Scale tool view must be invertible.");
          const local = solid.localTransform;
          const depth = (inverse[12] - local[12]) * view[2] + (inverse[13] - local[13]) * view[6] + (inverse[14] - local[14]) * view[10];
          const factor = Math.abs(depth * Tr2PrimitiveSet.primitiveDistanceScaleMultiplier * Tr2Renderer.GetFieldOfView());
          const scaled = vec3.scale(vec3.create(), point, factor); // alloc: transformed point returned to the caller.
          return vec3.transformMat4(scaled, scaled, local);
        }
        finally
        {
          mat4.unalloc(mat4_0);
        }
      };
      if (this._initialLength < 0) this._initialLength = vec3.distance(position, transformPoint([1, 0, 0], this.xBox));
      const screen = this.PointToScreenCoordinates(position, viewport, view, projection);
      const x = Math.trunc(screen[0]), y = Math.trunc(screen[1]);
      const ray = this.ScreenCoordinatesToRay(x, y, viewport, view, projection);
      const normal = this.GetDesiredPlaneNormal(ray.ray, view);
      const delta = this.MovePointOnPlane(x, y, x + dx, y + dy, position, normal, viewport, view, projection);
      const axes = this.GetBaseVectors(Tr2ScalingTool._xAxis, Tr2ScalingTool._yAxis, Tr2ScalingTool._zAxis), index = ["x", "y", "z"].indexOf(this.selectedAxis);
      if (this.selectedAxis !== "w")
      {
        if (index < 0) return;
        vec3.scale(delta, axes[index], vec3.dot(delta, axes[index]));
      }
      vec3.add(this._movement, this._movement, delta);
      const boxes = [this.xBox, this.yBox, this.zBox];
      const selected = index < 0 ? 0 : index;
      const center = [0, 0, 0];
      center[selected] = 1;
      const world = [this.worldTransform[12], this.worldTransform[13], this.worldTransform[14]];
      const difference = vec3.subtract(vec3.zero(vec3_1), world, transformPoint(center, boxes[selected]));
      // Bug (Tr2ScalingTool.cpp:136, :217; Carbon known defect CE-426): the length is divided by m_initialLength with no
      // test, so a zero initial length gives an infinite or NaN scale.
      let ratio = vec3.length(difference) / this._initialLength;
      if (vec3.dot(difference, axes[selected]) >= 0) ratio = -ratio;
      const next = vec3.copy(vec3_2, this.scale);
      if (index < 0)
      {
        const distance = vec3.length(this._movement) * (dx < 0 ? -1 : 1);
        for (let i = 0; i < 3; i++)
        {
          const movement = vec3.scale(vec3.zero(vec3_3), axes[i], distance);
          const translation = mat4.fromTranslation(mat4.identity(mat4_0), movement);
          mat4.multiply(boxes[i].localTransform, translation, boxes[i].localTransform);
          next[i] = this._initialScale[i] * ratio;
        }
      }
      else
      {
        next[index] = this._initialScale[index] * ratio;
        const translation = mat4.fromTranslation(mat4.identity(mat4_1), this._movement);
        mat4.multiply(boxes[index].localTransform, translation, boxes[index].localTransform);
      }
      if (this.OnMoveCallback(mat4.fromScaling(mat4.identity(mat4_2), this.scale), mat4.fromScaling(mat4.identity(mat4_3), next)))
      {
        vec3.copy(this.scale, next);
        vec3.zero(this._movement);
      }
    }
    finally
    {
      vec3.unalloc(vec3_0);
      vec3.unalloc(vec3_1);
      vec3.unalloc(vec3_2);
      vec3.unalloc(vec3_3);
      mat4.unalloc(mat4_0);
      mat4.unalloc(mat4_1);
      mat4.unalloc(mat4_2);
      mat4.unalloc(mat4_3);
    }
  }

  /**
   * Native primitive transforms and guide refresh.
   *
   * @param {object} context The render context; not read by this body.
   * @adapted JavaScript has no stack matrices: the temporary is leased from the pool and returned in a finally.
   *   Declares a context parameter it does not read; Carbon's Update takes none
   * @carbon
   */
  Update(context)
  {
    const mat4_0 = mat4.alloc();
    try
    {
      mat4.multiply(this.worldTransform, mat4.fromTranslation(mat4.identity(mat4_0), this.pivot), this.localTransform);
      const primitives = this.primitives;
      for (let i = 0; i < primitives.length; i++)
      {
        const primitive = primitives[i];
        primitive.UpdateTransform();
      }
      this.UpdateLines();
    }
    finally
    {
      mat4.unalloc(mat4_0);
    }
  }

  /**
   * Native guides connect each transformed box's centre of mass.
   *
   * @implemented
   * @carbon
   */
  UpdateLines()
  {
    const center = this.wBox.GetCenterOfMass(Tr2ScalingTool._center);
    const lines = [this.xLine, this.yLine, this.zLine], boxes = [this.xBox, this.yBox, this.zBox];
    const color = [0.5, 0.5, 0.5, 1];
    for (let i = 0; i < 3; i++)
    {
      lines[i].ClearLines();
      lines[i].AddLine(center, color, boxes[i].GetCenterOfMass(Tr2ScalingTool._boxCenter), color);
      lines[i].SubmitChanges();
    }
  }

  /**
   * Carbon Tr2ScalingTool::GenLineSets (cpp:307-424): three unpickable guide lines, the x, y and z boxes moved out along
   * their axes by a translation matrix, and the centre box. Each primitive's name, flags and effects are set after its
   * SubmitChanges, as Carbon.
   *
   * @adapted JavaScript has no CreateInstance failure or delete[]: the lines and boxes are built in loops over arrays,
   *   and the matrix is leased from the pool and returned in a finally
   * @carbon
   */
  GenLineSets()
  {
    const mat4_0 = mat4.alloc();
    try
    {
      const lineEffect = new Tr2Effect(), solidEffect = new Tr2Effect(), pickEffect = new Tr2Effect();
      lineEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Utility/LinesNoZ.fx");
      solidEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Utility/SolidsNoZ.fx");
      pickEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Utility/PrimitivePicking.fx");

      const names = ["x", "y", "z", "w"], lightGray = [0.5, 0.5, 0.5, 1];
      const lines = [];
      for (let axis = 0; axis < 3; axis++)
      {
        const end = [0, 0, 0];
        end[axis] = 1;
        const line = new Tr2LineSet();
        line.AddLine([0, 0, 0], lightGray, end, lightGray);
        line.SubmitChanges();
        line.name = `_${names[axis]}`;
        lines.push(line);
      }
      for (let i = 0; i < lines.length; i++)
      {
        const line = lines[i];
        line.scaleByDistanceToView = false;
        line.effect = lineEffect;
        line.pickEffect = pickEffect;
      }

      const boxes = [];
      for (let axis = 0; axis < 4; axis++)
      {
        const name = names[axis], color = AXIS_COLORS[name];
        const box = new Tr2SolidSet();
        const points = Tr2ManipulationTool.getBoxTriangles([-0.075, -0.075, -0.075], [0.075, 0.075, 0.075]);
        if (axis < 3)
        {
          // TransformCoords( c_tris, numVectors, TranslationMatrix( ... ) ) (cpp:353-354); the w box stays at the origin.
          const offset = [0, 0, 0];
          offset[axis] = 1;
          const translationMat = mat4.fromTranslation(mat4_0, offset);
          for (let i = 0; i < points.length; i++)
          {
            const point = points[i];
            vec3.transformMat4(point, point, translationMat);
          }
        }
        for (let i = 0; i < points.length; i += 3) box.AddTriangle(points[i], color, points[i + 1], color, points[i + 2], color);
        box.SubmitChanges();
        box.name = name;
        box.scaleByDistanceToView = true;
        box.effect = solidEffect;
        box.pickEffect = pickEffect;
        boxes.push(box);
      }

      [this.xLine, this.yLine, this.zLine] = lines;
      [this.xBox, this.yBox, this.zBox, this.wBox] = boxes;
      this.primitives.push(...lines, ...boxes);
    }
    finally
    {
      mat4.unalloc(mat4_0);
    }
  }

  /** m_scale (Vector3) [READ] */
  @type.vec3
  scale = vec3.fromValues(1, 1, 1);

  /**
   * Carbon method ResetPrimitives (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  ResetPrimitives()
  {
    const primitives = this.primitives;
    for (let i = 0; i < primitives.length; i++)
    {
      const primitive = primitives[i];
      mat4.copy(primitive.localTransform, this.localTransform);
      primitive.UpdateTransform();
    }
    const lines = [this.xLine, this.yLine, this.zLine];
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      mat4.identity(line.localTransform);
    }
    this.UpdateLines();
  }

  /**
   * Returns the full tool, or the captured axis, guide and centre primitives.
   *
   * @adapted JavaScript returns a fresh array instead of Carbon's reused private
   *   visible-object vector.
   * @returns {Array<object>} A new array of the primitives to draw.
   * @carbon
   */
  GetPrimitivesToRender()
  {
    if (!this.captured || this.selectedAxis === "w")
    {
      return Array.from(this.primitives);
    }
    return this.primitives.filter(primitive =>
      primitive.name === "w"
      || primitive.name === this.selectedAxis
      || primitive.name === `_${this.selectedAxis}`);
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

  /** Move's world base vectors, and UpdateLines' centre and box centre, which AddLine copies. */
  static _xAxis = vec3.create();
  static _yAxis = vec3.create();
  static _zAxis = vec3.create();
  static _center = vec3.create();
  static _boxCenter = vec3.create();
}
