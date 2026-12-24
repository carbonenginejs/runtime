// Source: trinity/trinity/Eve/SpaceObject/Children/LineSetPaths/EveLineChildContainer.h
import { exposure as be } from "#be";
import { BlueList } from "#blue";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { INotify } from "#exposure/interfaces/INotify";
// Promoted from generated intake so its required IEveLineSetPath behavior remains explicit.
import { mat4 } from "#math/mat4";
import { sph3 } from "#math/sph3";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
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
  // Inherited from EveChildTransform (trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h:20-33)
  /** @carbon */
  translation = vec3.create();

  /** @carbon */
  scaling = vec3.fromValues(1, 1, 1);

  /** @carbon */
  rotation = quat.create();

  /** @carbon */
  localTransform = mat4.create();

  /** @carbon */
  worldTransform = mat4.create();

  /** @carbon */
  staticTransform = false;

  /** @carbon */
  useSRT = true;

  /** @carbon */
  useStaticRotation = false;

  /** @carbon */
  useStaticScale = false;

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
  @type.sharedString
  name = "";

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_lines (PIEveLineSetPathVector) [READ, PERSIST] */
  @type.list("IEveLineSetPath")
  lines = new BlueList();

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
   * @param {*} [_value] The changed member; unused, any change marks the points for regeneration.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_value = null)
  {
    this._regenerate = true;
    return true;
  }

  /**
   * Carbon invalidates generated points and bounds for every line-list change.
   *
   * @param {number} [_event] BLUELISTEVENT bits; unused.
   * @param {number} [_key] List key of the change; unused.
   * @param {number} [_key2] Second list key of the change; unused.
   * @param {*} [_value] The inserted or removed item; unused.
   * @param {BlueList|null} [_list] The list that changed; unused.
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
   * @param {object} updateContext Scene-wide EveUpdateContext, passed to each child path.
   * @param {object} params EveChildUpdateParams, passed to each child path.
   * @returns {boolean} Whether the bounds were updated.
   * @implemented
   * @carbon
   */
  Update(updateContext, params)
  {
    let updateBounds = false;
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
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
   * @param {mat4} [parentTransform] The parent transform; identity reuses the stored one.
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

    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.GeneratePoints(this.worldTransform);
    }
    this._regenerate = false;
  }

  /**
   * Emits zero-scale records when hidden, otherwise forwards the native shared
   * data pointer to every child unchanged. The mutable byte cursor replaces
   * uint8_t*&; no extra container transform is applied (cpp:58-83).
   *
   * @param {object} renderContext The render context, passed to each child path.
   * @param {{view: DataView, offset: number}} cursor The write cursor, passed to each child path.
   * @param {mat4} systemLocation The line set's world transform, passed to each child path.
   * @param {number} stride Bytes per instance record.
   * @adapted typed arrays for views: a DataView cursor replaces the advancing uint8_t pointer.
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
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.UpdateBuffer(renderContext, cursor, systemLocation, stride);
    }
  }

  /**
   * Returns the sum of every child path's generated-point count.
   *
   * @returns {number} The sum of the child paths' point counts.
   * @implemented
   * @carbon
   */
  GetPointCount()
  {
    let count = 0;
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      count += Number(line.GetPointCount()) >>> 0;
    }
    return count;
  }

  /**
   * Rebuilds Carbon's intentionally loose preliminary sphere: the mean child
   * centre plus the largest centre distance and largest child radius.
   *
   * @param {number} [meshSize] A non-zero value is remembered and reused on later zero-argument calls.
   * @param {boolean} [reCalculateChildren] Whether each child path recalculates its own bounds first.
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
      const lines = this.lines;
      for (let i = 0; i < lines.length; i++)
      {
        const line = lines[i];
        line.CalculateBoundingSphere(meshSize, true);
      }
    }

    const centre = vec3.create();
    const childSphere = sph3.create();
    let biggestRadius = 0;
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.GetBoundingSphere(childSphere);
      centre[0] += childSphere[0];
      centre[1] += childSphere[1];
      centre[2] += childSphere[2];
      biggestRadius = Math.max(biggestRadius, childSphere[3]);
    }
    vec3.scale(centre, centre, 1 / this.lines.length);

    let distanceSquared = 0;
    const linesList = this.lines;
    for (let i = 0; i < linesList.length; i++)
    {
      const line = linesList[i];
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
   * @param {vec4} out Receives the sphere in the container's parent space.
   * @returns {vec4} The out vector.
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
   * @param {object} frustum The TriFrustum the sphere is tested against.
   * @param {number} parentLod LOD of the owner space object, passed to each child path.
   * @param {mat4} systemLocation The line set's world transform, passed to each child path.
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
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.UpdateVisibility(frustum, parentLod, systemLocation);
    }
  }

  /**
   * Forwards line emission while both authored and computed visibility permit it.
   *
   * @param {object} lineSet The line set, passed to each child path.
   * @param {vec4} color The line color.
   * @param {vec4} animationColor The animation color.
   * @param {number} scrollSpeed The line animation speed.
   * @implemented
   * @carbon
   */
  AddLinesToSet(lineSet, color, animationColor, scrollSpeed)
  {
    if (!this.display || !this.isVisible)
    {
      return;
    }
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.AddLinesToSet(lineSet, color, animationColor, scrollSpeed);
    }
  }

  /**
   * Carbon declares no container-specific debug options (cpp:170-173).
   *
   * @param {Set<string>} _options The caller's option set; unused.
   * @implemented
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

    const lines = this.lines;
    for (let i = 0; i < lines.length; i++)
    {
      const line = lines[i];
      line.RenderDebugInfo(renderer, parentWorldLocation);
    }
  }

  static _identity = mat4.create();

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveLineChildContainer
   * inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} out Receives the local transform, which Carbon returns by value.
   * @returns {Float32Array} out.
   * @delegates EveChildTransform#ComputeLocalTransform
   * @carbon
   */
  ComputeLocalTransform(out)
  {
    return EveChildTransform.prototype.ComputeLocalTransform.call(this, out);
  }

  /**
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): recomposes the local transform from
   * the SRT values when useSRT is set. EveLineChildContainer inherits it unchanged.
   *
   * @implemented
   * @returns {void}
   * @delegates EveChildTransform#RebuildLocalTransform
   * @carbon
   */
  RebuildLocalTransform()
  {
    return EveChildTransform.prototype.RebuildLocalTransform.call(this);
  }

  /**
   * Carbon EveChildTransform::Setup (EveChildTransform.cpp:27-45): applies the SRT values when useSRT is set.
   * EveLineChildContainer inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#Setup
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, then
   * sets up. EveLineChildContainer inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticRotation
   * @carbon
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticRotation.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): latches staticTransform, then
   * sets up. EveLineChildContainer inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticTransform
   * @carbon
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticTransform.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): derives the world transform from the
   * parent's for this frame. EveLineChildContainer inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform, read only.
   * @returns {void}
   * @delegates EveChildTransform#UpdateTransform
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    return EveChildTransform.prototype.UpdateTransform.call(this, parentTransform);
  }
}

// EveLineChildContainer_Blue.cpp: native exposure.
