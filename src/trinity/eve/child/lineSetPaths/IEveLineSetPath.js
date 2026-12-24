// Source: trinity/trinity/Eve/SpaceObject/Children/LineSetPaths/IEveLineSetPath.h
import { exposure as be } from "#be";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { IRoot } from "#exposure/IRoot";


/**
 * Carbon line-set path interface (IEveLineSetPath.h:5-23): an IRoot that generates, bounds, culls and buffers one
 * path of an EveChildLineSet. EveBezierCurve, EveCircle and EveLineChildContainer implement it, each with
 * EveChildTransform as its second base.
 */
@be.interface({
  name: "IEveLineSetPath",
  inherit: [ IRoot ]
})
export class IEveLineSetPath extends IRoot
{

  /**
   * Updates the authored line path for the current child context.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext.
   * @param {object} _params EveChildUpdateParams.
   * @abstract
   * @carbon
   */
  @be.abstract
  Update(_updateContext, _params)
  {
  }

  /**
   * Writes instance transforms to a mutable { view: DataView, offset: bytes }
   * cursor. The cursor replaces Carbon's advancing uint8_t*&; stride is bytes.
   *
   * @param {object} _renderContext The render context.
   * @param {{view: DataView, offset: number}} _cursor The write cursor.
   * @param {mat4} _transform The line set's world transform.
   * @param {number} _stride Bytes per instance record.
   * @abstract
   * @carbon
   */
  @be.abstract
  UpdateBuffer(_renderContext, _cursor, _transform, _stride)
  {
  }

  /**
   * Regenerates the path points beneath the supplied transform.
   *
   * @param {mat4} _transform The parent transform.
   * @abstract
   * @carbon
   */
  @be.abstract
  GeneratePoints(_transform)
  {
  }

  /**
   * Returns the number of generated points in the path.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetPointCount()
  {
  }

  /**
   * Adds this path's lines to a maintained curve-line set.
   *
   * @param {object} _lineSet The line set that receives the lines.
   * @param {vec4} _color The line color.
   * @param {vec4} _animationColor The animation color.
   * @param {number} _scrollSpeed The line animation speed.
   * @abstract
   * @carbon
   */
  @be.abstract
  AddLinesToSet(_lineSet, _color, _animationColor, _scrollSpeed)
  {
  }

  /**
   * Recalculates the path's bounding sphere.
   *
   * @param {number} [_radius] The mesh size added to the radius.
   * @param {boolean} [_updateLines] Whether child paths recalculate first.
   * @abstract
   * @carbon
   */
  @be.abstract
  CalculateBoundingSphere(_radius = 0, _updateLines = true)
  {
  }

  /**
   * Writes the path's current bounding sphere.
   *
   * @param {vec4} _out Receives the bounding sphere.
   * @abstract
   * @carbon
   */
  @be.abstract
  GetBoundingSphere(_out)
  {
  }

  /**
   * Updates path visibility for the current frustum and LOD.
   *
   * @param {object} _frustum The TriFrustum.
   * @param {number} _lod LOD of the owner space object.
   * @param {mat4} _parentTransform The line set's world transform.
   * @abstract
   * @carbon
   */
  @be.abstract
  UpdateVisibility(_frustum, _lod, _parentTransform)
  {
  }

  /**
   * Adds line-path debug controls.
   *
   * @param {Set<string>} _options The caller's option set.
   * @abstract
   * @carbon
   */
  @be.abstract
  GetDebugOptions(_options)
  {
  }

  /**
   * Renders line-path debug information.
   *
   * @param {object} _renderer The debug renderer.
   * @param {mat4} _parentTransform The line set's world transform.
   * @abstract
   * @carbon
   */
  @be.abstract
  RenderDebugInfo(_renderer, _parentTransform)
  {
  }

  static scratch = { vec3_0: vec3.create(), vec4_0: vec4.create() };

}

/**
 * Native IEveLineSetPath.h:28-72 preliminary sphere: average centers plus the
 * maximum center distance and maximum radius. Empty input leaves out unchanged.
 * Scratch is used only after recursive child recalculation has completed.
 *
 * @param {vec4} out Receives the sphere; left unchanged when lines is empty.
 * @param {Array<IEveLineSetPath>} lines The paths to bound.
 * @param {boolean} reCalculateChildren Whether each path recalculates its own bounds first.
 * @param {number} meshSize The mesh size passed to each path's recalculation.
 */
export function CalculateBoundingSphereForLineSetPaths(out, lines, reCalculateChildren, meshSize)
{
  if (!lines.length) return;
  if (reCalculateChildren)
  {
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.CalculateBoundingSphere(meshSize, reCalculateChildren);
    }
  }
  const { vec3_0, vec4_0 } = IEveLineSetPath.scratch;
  vec3.set(vec3_0, 0, 0, 0);
  let radius = 0, distanceSquared = 0;
  for (let i = 0; i < lines.length; i++)
  {
    const line = lines[i];
    line.GetBoundingSphere(vec4_0);
    vec3.add(vec3_0, vec3_0, vec4_0);
    radius = Math.max(radius, vec4_0[3]);
  }
  vec3.scale(vec3_0, vec3_0, 1 / lines.length);
  for (let i = 0; i < lines.length; i++)
  {
    const line = lines[i];
    line.GetBoundingSphere(vec4_0);
    distanceSquared = Math.max(distanceSquared, vec3.squaredDistance(vec4_0, vec3_0));
  }
  vec4.set(out, vec3_0[0], vec3_0[1], vec3_0[2], Math.sqrt(distanceSquared) + radius);
}
