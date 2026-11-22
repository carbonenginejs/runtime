// Source: trinity/trinity/Eve/SpaceObject/Children/LineSetPaths/EveLineChildContainer.h
import { exposure as be } from "#be";
import { BlueList } from "#blue";
import { IListNotify } from "../../../../blue/exposure/IListNotify.js";
import { INotify } from "../../../../blue/exposure/INotify.js";
// Promoted from generated intake so its required IEveLineSetPath behavior remains explicit.
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { ITr2DebugRenderer2, Tr2DebugColor, Tr2DebugObjectReference } from "#interfaces";
import { quat } from "#math/quat";
import { IEveLineSetPath } from "./IEveLineSetPath.js";
import { EveChildTransform } from "../EveChildTransform.js";

// Debug-drawing scratch (debug rendering is single-threaded).
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_SPHERE = vec4.create();


/** Groups line-path children beneath a shared transform with naming and visibility state. */
@be.define({
  name: "EveLineChildContainer",
  // EveLineChildContainer.h:11-15: the C++ base list, in Carbon's order.
  inherit: [ IEveLineSetPath, EveChildTransform, INotify, IListNotify ],
  // EveLineChildContainer_Blue.cpp:10-22, in Carbon's order.
  interfaces: [ IEveLineSetPath, INotify, IListNotify ],
  members: [
    [ be.ATTR, "lines", be.READ | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isVisible", be.READ ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
export class EveLineChildContainer extends IEveLineSetPath
{

  /** @carbon */
  _boundingSphere = sph3.create();

  /** @carbon */
  _meshSize = 0;

  /** @carbon */
  _parentTransform = mat4.create();

  /** @carbon */
  _regenerate = false;

  /** m_isVisible (bool) [READ] */
  @type.boolean
  isVisible = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_display (bool) [READWRITE, PERSIST] */

  @type.boolean
  display = true;

  /**
   * m_translation (Vector3) [READWRITE, PERSIST, NOTIFY]. Inherited from
   * EveChildTransform; this class exposes it again with NOTIFY
   * (EveLineChildContainer_Blue.cpp:20), so moving the container regenerates
   * its points.
   */


  @type.vec3
  translation = vec3.create();

  /** m_rotation (Quaternion) [READWRITE, PERSIST, NOTIFY] (EveLineChildContainer_Blue.cpp:21). */


  @type.quat
  rotation = quat.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST, NOTIFY] (EveLineChildContainer_Blue.cpp:22). */


  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_lines (PIEveLineSetPathVector) [READ, PERSIST] */

  @type.list("IEveLineSetPath")
  lines = new BlueList(IEveLineSetPath);

  /**
   * Carbon EveLineChildContainer constructor (cpp:16).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.lines.SetNotify(this);
  }

  /**
   * Carbon invalidates generated points and bounds for every authored change.
   *
   * @implemented
   * @carbon
   */

  OnModified(_value = null)
  {
    this._regenerate = true;
    return true;
  }

  /**
   * Carbon invalidates generated points and bounds for every line-list change.
   *
   * @implemented
   * @carbon
   */

  OnListModified(_event = 0, _key = 0, _key2 = 0, _value = null, _list = null)
  {
    this._regenerate = true;
  }

  /**
   * Updates every child and rebuilds points or aggregate bounds when required.
   *
   * @implemented
   * @carbon
   */

  Update(updateContext, params)
  {
    let updateBounds = false;
    for (const line of this.lines)
    {
      updateBounds = line.Update(updateContext, params) || updateBounds;
    }

    if (this._regenerate)
    {
      this.GeneratePoints();
      this.CalculateBoundingSphere();
      updateBounds = true;
    }
    else if (updateBounds)
    {
      // Known Carbon defect CE-21: `false` occupies the float mesh-size slot,
      // so children are recalculated through the default second argument. Keep
      // parity until the measured CarbonEngineJS adaptation lands deliberately.
      this.CalculateBoundingSphere(false);
    }
    return updateBounds;
  }

  /**
   * Regenerates child points beneath this container's composed world transform.
   *
   * @implemented
   * @carbon
   */

  GeneratePoints(parentTransform = EveLineChildContainer._identity)
  {
    if (!mat4.exactEquals(parentTransform, EveLineChildContainer._identity))
    {
      this.UpdateTransform(parentTransform);
      mat4.copy(this._parentTransform, parentTransform);
    }
    else
    {
      this.UpdateTransform(this._parentTransform);
    }

    for (const line of this.lines)
    {
      line.GeneratePoints(this.worldTransform);
    }
    this._regenerate = false;
  }

  /**
   * Emits zero-scale records when hidden, otherwise forwards the native shared
   * data pointer to every child unchanged. The mutable byte cursor replaces
   * uint8_t*&; no extra container transform is applied (cpp:58-83).
   *
   * @adapted
   * @carbon
   */

  UpdateBuffer(renderContext, cursor, systemLocation, stride)
  {
    if (!this.isVisible || !this.display)
    {
      const count = this.GetPointCount();
      for (let point = 0; point < count; point++)
      {
        for (let index = 0; index < stride / 4; index++) cursor.view.setFloat32(cursor.offset + index * 4, index === 15 ? 1 : 0, true);
        cursor.offset += stride;
      }
      return;
    }
    for (const line of this.lines)
    {
      line.UpdateBuffer(renderContext, cursor, systemLocation, stride);
    }
  }

  /**
   * Returns the sum of every child path's generated-point count.
   *
   * @implemented
   * @carbon
   */

  GetPointCount()
  {
    let count = 0;
    for (const line of this.lines)
    {
      count += Number(line.GetPointCount()) >>> 0;
    }
    return count;
  }

  /**
   * Rebuilds Carbon's intentionally loose preliminary sphere: the mean child
   * centre plus the largest centre distance and largest child radius.
   *
   * @implemented
   * @carbon
   */

  CalculateBoundingSphere(meshSize = 0, reCalculateChildren = true)
  {
    meshSize = Number(meshSize);
    if (meshSize !== 0)
    {
      this._meshSize = meshSize;
    }
    else if (this._meshSize !== 0)
    {
      meshSize = this._meshSize;
    }

    if (this.lines.length === 0)
    {
      return;
    }

    if (reCalculateChildren)
    {
      for (const line of this.lines)
      {
        line.CalculateBoundingSphere(meshSize, true);
      }
    }

    const centre = vec3.create();
    const childSphere = sph3.create();
    let biggestRadius = 0;
    for (const line of this.lines)
    {
      line.GetBoundingSphere(childSphere);
      centre[0] += childSphere[0];
      centre[1] += childSphere[1];
      centre[2] += childSphere[2];
      biggestRadius = Math.max(biggestRadius, childSphere[3]);
    }
    vec3.scale(centre, centre, 1 / this.lines.length);

    let distanceSquared = 0;
    for (const line of this.lines)
    {
      line.GetBoundingSphere(childSphere);
      const x = childSphere[0] - centre[0];
      const y = childSphere[1] - centre[1];
      const z = childSphere[2] - centre[2];
      distanceSquared = Math.max(distanceSquared, x * x + y * y + z * z);
    }
    sph3.set(this._boundingSphere, centre[0], centre[1], centre[2], Math.sqrt(distanceSquared) + biggestRadius);
  }

  /**
   * Writes the aggregate sphere after applying this container's local transform.
   *
   * @implemented
   * @carbon
   */

  GetBoundingSphere(out)
  {
    return sph3.transformMat4(out, this._boundingSphere, this.localTransform);
  }

  /**
   * Culls the container before forwarding visibility to every child path.
   *
   * @implemented
   * @carbon
   */

  UpdateVisibility(frustum, parentLod, systemLocation)
  {
    if (!this.display)
    {
      return;
    }

    const sphere = sph3.transformMat4(vec4.create(), this._boundingSphere, this.worldTransform);
    if (!frustum.IsSphereVisible(sphere))
    {
      this.isVisible = false;
      return;
    }

    this.isVisible = true;
    for (const line of this.lines)
    {
      line.UpdateVisibility(frustum, parentLod, systemLocation);
    }
  }

  /**
   * Forwards line emission while both authored and computed visibility permit it.
   *
   * @implemented
   * @carbon
   */

  AddLinesToSet(lineSet, color, animationColor, scrollSpeed)
  {
    if (!this.display || !this.isVisible)
    {
      return;
    }
    for (const line of this.lines)
    {
      line.AddLinesToSet(lineSet, color, animationColor, scrollSpeed);
    }
  }

  /**
   * Carbon declares no container-specific debug options (cpp:170-173).
   *
   * @adapted
   * @carbon
   */

  GetDebugOptions(_options)
  {
  }

  /**
   * Carbon EveLineChildContainer::RenderDebugInfo (cpp:175-193): under the
   * "LineSets" option, the container's bounding sphere (with "Bounding
   * Sphere") placed by its world transform under the parent, then every child
   * path's debug info under the same parent location.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {mat4} parentWorldLocation
   * @carbon
   */

  RenderDebugInfo(renderer, parentWorldLocation)
  {
    if (!renderer.HasOption(this, "LineSets"))
    {
      return;
    }

    const { Wireframe } = ITr2DebugRenderer2.Effect;
    if (renderer.HasOption(this, "Bounding Sphere"))
    {
      // Carbon (row-vector): m_worldTransform * parentWorldLocation.
      const transform = mat4.multiply(DEBUG_TRANSFORM, parentWorldLocation, this.worldTransform);
      const sphere = sph3.transformMat4(DEBUG_SPHERE, this._boundingSphere, transform);
      renderer.DrawSphere__CenterRadius(Tr2DebugObjectReference.create__Object(this), sphere, sphere[3], 8, Wireframe, Tr2DebugColor.create__Uint32(0xaaaaffaa));
    }

    for (const line of this.lines)
    {
      line.RenderDebugInfo(renderer, parentWorldLocation);
    }
  }

  static _identity = mat4.create();

}

// EveLineChildContainer_Blue.cpp: native exposure.
