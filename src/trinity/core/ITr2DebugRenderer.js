import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/include/ITr2DebugRenderer.h:8-37
import { be } from "#schema";


/**
 * Carbon ITr2DebugRenderer (include/ITr2DebugRenderer.h:8-37): the debug drawing a renderer offers to code that holds
 * the process-wide one (`trinity.debugRenderer`, Carbon's g_debugRenderer): points, lines, shapes, axes and text.
 *
 * Carbon overloads DrawLine and Printf. JavaScript cannot tell the overloads apart from their arguments (a Vector3 and
 * a packed colour can sit in the same slot), so each overload is its own `__` method and none keeps the bare name.
 */
@be.interface("ITr2DebugRenderer")
export class ITr2DebugRenderer extends IRoot
{
  /**
   * Queues a point cloud (h:11).
   *
   * @abstract
   * @param {number} _numPoints The number of points.
   * @param {Float32Array} _points The points, each starting with three floats.
   * @param {number} _stride The bytes from one point to the next.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawPointCloud(_numPoints, _points, _stride)
  {
  }

  /**
   * Carbon's `DrawLine( from, to, color )` (h:14): a line in one colour.
   *
   * @abstract
   * @param {vec3} _from The line's start.
   * @param {vec3} _to The line's end.
   * @param {number} [_color] The packed colour.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawLine__Color(_from, _to, _color = 0xffffffff)
  {
  }

  /**
   * Carbon's `DrawLine( from, fromColor, to, toColor )` (h:15): a line with a colour at each end.
   *
   * @abstract
   * @param {vec3} _from The line's start.
   * @param {number} _fromColor The packed colour at the start.
   * @param {vec3} _to The line's end.
   * @param {number} _toColor The packed colour at the end.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawLine__FromColorToColor(_from, _fromColor, _to, _toColor)
  {
  }

  /**
   * Queues a wire sphere (h:16).
   *
   * @abstract
   * @param {vec3} _center The centre.
   * @param {number} _radius The radius.
   * @param {number} _segments The segments around each circle.
   * @param {number} [_color] The packed colour.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawSphere(_center, _radius, _segments, _color = 0xffffffff)
  {
  }

  /**
   * Queues a wire box (h:17).
   *
   * @abstract
   * @param {vec3} _min The minimum corner.
   * @param {vec3} _max The maximum corner.
   * @param {number} [_color] The packed colour.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawBox(_min, _max, _color = 0xffffffff)
  {
  }

  /**
   * Queues a wire capsule (h:18).
   *
   * @abstract
   * @param {vec3} _start The centre of the start cap.
   * @param {vec3} _end The centre of the end cap.
   * @param {number} _radius The radius.
   * @param {number} _segments The segments around each circle.
   * @param {number} [_color] The packed colour.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawCapsule(_start, _end, _radius, _segments, _color = 0xffffffff)
  {
  }

  /**
   * Queues a wire cylinder (h:19).
   *
   * @abstract
   * @param {vec3} _start The centre of one end.
   * @param {vec3} _end The centre of the other end.
   * @param {number} _radius The radius.
   * @param {number} _segments The segments around each circle.
   * @param {number} [_color] The packed colour.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawCylinder(_start, _end, _radius, _segments, _color = 0xffffffff)
  {
  }

  /**
   * Queues a wire cone (h:20).
   *
   * @abstract
   * @param {vec3} _start The cone's start.
   * @param {vec3} _end The cone's end.
   * @param {number} _radius The radius.
   * @param {number} _segments The segments around the circle.
   * @param {number} [_color] The packed colour.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawCone(_start, _end, _radius, _segments, _color = 0xffffffff)
  {
  }

  /**
   * Queues a plane (h:21).
   *
   * @abstract
   * @param {vec4} _planeEquation The plane.
   * @param {number} _segments The segments.
   * @param {number} [_color] The packed colour.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawPlane(_planeEquation, _segments, _color = 0xffffffff)
  {
  }

  /**
   * Queues the transform's axes, x red, y green and z blue, one unit long times the scale (h:23-26).
   *
   * @abstract
   * @param {mat4} _m The transform.
   * @param {number} [_scale] The scale on top of the transform's own.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  DrawAxes(_m, _scale = 1)
  {
  }

  /**
   * Carbon's `Printf( x, y, color, msg, ... )` (h:29): text at a screen position.
   *
   * @abstract
   * @param {number} _x The left edge in pixels.
   * @param {number} _y The top edge in pixels.
   * @param {number} _color The packed colour.
   * @param {string} _msg The printf format.
   * @param {...*} _args The format's arguments.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  Printf__XY(_x, _y, _color, _msg, ..._args)
  {
  }

  /**
   * Carbon's `Printf( rect, format, color, msg, ... )` (h:30): text formatted into a rectangle.
   *
   * @abstract
   * @param {{left: number, top: number, right: number, bottom: number}} _rect The rectangle.
   * @param {number} _format TriDebugFontStyle bits.
   * @param {number} _color The packed colour.
   * @param {string} _msg The printf format.
   * @param {...*} _args The format's arguments.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  Printf__Rect(_rect, _format, _color, _msg, ..._args)
  {
  }

  /**
   * Carbon's `Printf( pos, color, msg, ... )` (h:31): text projected from a world position.
   *
   * @abstract
   * @param {vec3} _pos The world position.
   * @param {number} _color The packed colour.
   * @param {string} _msg The printf format.
   * @param {...*} _args The format's arguments.
   * @returns {void}
   * @carbon
   */
  @be.abstract
  Printf__Pos(_pos, _color, _msg, ..._args)
  {
  }
}
