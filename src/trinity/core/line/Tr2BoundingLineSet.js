// Source: trinity/trinity/Tr2BoundingLineSet.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { IsMatch } from "#blue";
import { Tr2LineSet } from "./Tr2LineSet.js";
import { Tr2PrimitiveSet } from "./Tr2PrimitiveSet.js";
import { vec3 } from "#math/vec3";

/** A line set that draws an axis-aligned bounding box and its picking volume. */
@be.define({
  name: "Tr2BoundingLineSet",
  // Tr2BoundingLineSet.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ Tr2LineSet ],
  // Tr2BoundingLineSet_Blue.cpp:10-18, in Carbon's order.
  members: [
    [ be.ATTR, "minBounds", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "maxBounds", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.METHOD, "UpdateBounds", be.WRAP ]
  ],
  chainTo: Tr2LineSet
})
export class Tr2BoundingLineSet extends Tr2LineSet
{

  /**
   * Carbon Tr2BoundingLineSet.cpp:15: rebuild bounds, then apply base notifications.
   *
   * @param {*} names The changed members; a change to `minBounds` or `maxBounds` rebuilds the box.
   * @returns {boolean} What the base `Tr2PrimitiveSet._OnNotifyMember` returns.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(names)
  {
    if (IsMatch(names, "minBounds") || IsMatch(names, "maxBounds"))
      this.UpdateBounds(this.minBounds, this.maxBounds);
    // Carbon calls Tr2PrimitiveSet::OnModified( value ) (Tr2BoundingLineSet.cpp:26).
    return Tr2PrimitiveSet.prototype._OnNotifyMember.call(this, names);
  }

  /** m_maxBounds (Vector3) [READWRITE, NOTIFY, PERSIST] */
  @type.vec3
  maxBounds = vec3.create();

  /** m_minBounds (Vector3) [READWRITE, NOTIFY, PERSIST] */
  @type.vec3
  minBounds = vec3.create();

  /**
   * Carbon method UpdateBounds (MAP_METHOD_AND_WRAP).
   *
   * Stores the bounds, then rebuilds the box lines and picking triangles and submits them.
   *
   * @param {vec3} min The box's minimum corner.
   * @param {vec3} max The box's maximum corner.
   * @returns {boolean} What `SubmitChanges` returns.
   * @adapted
   */
  UpdateBounds(min, max)
  {
    vec3.copy(this.minBounds, min);
    vec3.copy(this.maxBounds, max);
    this.ClearLines();
    this.ClearPickingTriangles();
    this._AddBox(this.minBounds, this.maxBounds, this.color);
    this._AddPickingBox(this.minBounds, this.maxBounds);
    return this.SubmitChanges();
  }

  /**
   * Appends the twelve edges of an axis-aligned box (private Carbon AddBox, Tr2BoundingLineSet.cpp:41-64).
   *
   * @param {vec3} min The box's minimum corner.
   * @param {vec3} max The box's maximum corner.
   * @param {vec4} color The colour of both ends of every edge.
   * @implemented
   * @carbon
   */
  _AddBox(min, max, color)
  {
    const minA = vec3.fromValues(max[0], min[1], min[2]);
    const minB = vec3.fromValues(min[0], max[1], min[2]);
    const minC = vec3.fromValues(max[0], max[1], min[2]);
    const maxA = vec3.fromValues(max[0], min[1], max[2]);
    const maxB = vec3.fromValues(min[0], max[1], max[2]);
    const maxC = vec3.fromValues(min[0], min[1], max[2]);
    const edges = [[min, minA], [min, minB], [minC, minB], [minA, minC], [max, maxA], [max, maxB], [maxC, maxB], [maxA, maxC], [min, maxC], [max, minC], [minB, maxB], [minA, maxA]];
    for (let i = 0; i < edges.length; i++)
    {
      const edge = edges[i], from = edge[0], to = edge[1];
      this.AddLine(from, color, to, color);
    }
  }

  /**
   * Appends the box's triangles so it can be picked as a solid volume (private Carbon AddPickingBox, cpp:66-87).
   *
   * @param {vec3} min The box's minimum corner.
   * @param {vec3} max The box's maximum corner.
   * @implemented
   * @carbon
   */
  _AddPickingBox(min, max)
  {
    const minA = vec3.fromValues(max[0], min[1], min[2]);
    const minB = vec3.fromValues(min[0], max[1], min[2]);
    const minC = vec3.fromValues(max[0], max[1], min[2]);
    const maxA = vec3.fromValues(max[0], min[1], max[2]);
    const maxB = vec3.fromValues(min[0], max[1], max[2]);
    const maxC = vec3.fromValues(min[0], min[1], max[2]);
    const triangles = [[maxA, max, maxB], [maxA, maxB, maxC], [maxC, maxB, min], [min, maxB, minB], [min, minB, minA], [minA, minB, minC], [minA, minC, max], [minA, max, maxA], [maxA, min, minA], [maxA, maxC, min], [max, minC, minB], [max, minB, maxB]];
    for (let i = 0; i < triangles.length; i++)
    {
      const triangle = triangles[i], a = triangle[0], b = triangle[1], c = triangle[2];
      this.AddPickingTriangle(a, b, c);
    }
  }

}

