// Source: trinity/trinity/Eve/SpaceObject/Children/EveSpaceObjectChild.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveSpaceObjectChild.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { Origin } from "../../generated/eve/child/enums.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";

/**
 * Appends one batch type's areas of a mesh to the shared area pool as plain
 * {index, count, alphaCutout, reversed} records (Carbon free function
 * EveCollectAreas, EveSpaceObjectChild.cpp:157-181; the EveChildGeometryArea
 * POD is EveSpaceObjectChild.h:31-37).
 *
 * @param {Number} type - a TriBatchType
 * @param {Tr2MeshBase|null} mesh - mesh supplying GetAreas(type)
 * @param {Array} areaPool - the pool records are appended to
 */
export function EveCollectAreas(type, mesh, areaPool)
{
  const areas = mesh?.GetAreas(type);
  if (!areas) return;
  for (const area of areas)
  {
    areaPool.push({
      index: Number(area.GetIndex()) >>> 0,
      count: Number(area.GetCount()) >>> 0,
      alphaCutout: !!area.IsAlphaCutout(),
      reversed: !!area.IsReversed()
    });
  }
}


/**
 * Nominal base for every live space-object child.
 *
 * Carbon supplies real no-op defaults for the optional child capabilities;
 * owner, parent and part-tag state remain concrete shared behavior.
 *
 * The donor also declares EveChildLocatorSetsSource, EveChildGeometryArea and
 * EveChildGeometry (EveSpaceObjectChild.h:17-50). Their current JavaScript
 * producers in EveChildMesh, EveChildInstancedMeshes and EveCollectAreas emit
 * plain records; no nominal class declarations exist for those three structs.
 *
 * @abstract
 */
@be.define({
  name: "EveSpaceObjectChild",
  abstract: true,
  // EveSpaceObjectChild.h:60: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObjectChild ],
  // EveSpaceObjectChild_Blue.cpp:10-16, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveSpaceObjectChild extends IEveSpaceObjectChild
{
  @type.string
  name = "";

  /** Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Eve/SpaceObject/Children/EveSpaceObjectChild_Blue.cpp:14); getter GetPartTag only reads m_partTag. */
  @type.uint32
  partTag = 0;

  /** @carbon */
  _owner = null;

  /** @carbon */
  _parent = null;

  /**
   * Returns the authored child name.
   *
   * @carbon
   */

  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored child name.
   *
   * @carbon
   */

  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Provides the Carbon default no-op visibility update.
   *
   * @carbon
   */

  UpdateVisibility(_updateContext, _parentTransform, _parentLod)
  {
  }

  /**
   * Provides the Carbon default no-op renderable collection.
   *
   * @carbon
   */

  GetRenderables(_renderables)
  {
  }

  /**
   * Reports that the base child has no bounding sphere.
   *
   * @carbon
   */

  GetBoundingSphere(_sphere, _query)
  {
    return false;
  }

  /**
   * Provides the Carbon default no-op quad-effect registration.
   *
   * @carbon
   */

  RegisterWithQuadRenderer(_quadRenderer)
  {
  }

  /**
   * Provides the Carbon default no-op quad submission.
   *
   * @carbon
   */

  AddQuadsToQuadRenderer(_frustum, _quadRenderer)
  {
  }

  /**
   * Provides the Carbon default no-op synchronous update.
   *
   * @carbon
   */

  UpdateSyncronous(_updateContext, _params)
  {
  }

  /**
   * Provides the Carbon default no-op asynchronous update.
   *
   * @carbon
   */

  UpdateAsyncronous(_updateContext, _params)
  {
  }

  /**
   * Provides the Carbon default no-op local-to-world query.
   *
   * @carbon
   */

  GetLocalToWorldTransform(_transform)
  {
  }

  /**
   * Reports that the base child is not forced visible.
   *
   * @carbon
   */

  IsAlwaysOn()
  {
    return false;
  }

  /**
   * Provides the Carbon default no-op child setup.
   *
   * @carbon
   */

  Setup(_scale, _rotation, _translation, _lowestLodVisible)
  {
  }

  /**
   * Provides the Carbon default no-op LOD change.
   *
   * @carbon
   */

  ChangeLOD(_lod)
  {
  }

  /**
   * Provides the Carbon default no-op controller-variable update.
   *
   * @carbon
   */

  SetControllerVariable(_name, _value)
  {
  }

  /**
   * Provides the Carbon default no-op controller-event handler.
   *
   * @carbon
   */

  HandleControllerEvent(_name)
  {
  }

  /**
   * Provides the Carbon default no-op controller start.
   *
   * @carbon
   */

  StartControllers()
  {
  }

  /**
   * Provides the Carbon default no-op procedural-variable update.
   *
   * @carbon
   */

  SetProceduralContainerVariable(_name, _value)
  {
  }

  /**
   * Provides the Carbon default no-op shader-option update.
   *
   * @carbon
   */

  SetShaderOption(_name, _value)
  {
  }

  /**
   * Provides the Carbon default no-op origin update.
   *
   * @carbon
   */

  SetOrigin(_origin)
  {
  }

  /**
   * Provides the Carbon default no-op transform-modifier attachment.
   *
   * @carbon
   */

  AddTransformModifier(_modifier)
  {
  }

  /**
   * Provides the Carbon default no-op mute update.
   *
   * @carbon
   */

  SetMute(_isMuted)
  {
  }

  /**
   * Returns the child part tag.
   *
   * @carbon
   */

  GetPartTag()
  {
    return this.partTag;
  }

  /**
   * Sets the child part tag as an unsigned 32-bit value.
   *
   * @carbon
   */

  SetPartTag(tag)
  {
    this.partTag = Number(tag) >>> 0;
  }

  /**
   * Returns the owning space object.
   *
   * @implemented
   */
  GetOwner()
  {
    return this._owner;
  }

  /**
   * Sets the owning space object.
   *
   * @carbon
   */

  SetOwner(owner)
  {
    this._owner = owner ?? null;
  }

  /**
   * Returns the parent child node.
   *
   * @implemented
   */
  GetParent()
  {
    return this._parent;
  }

  /**
   * Sets the parent child node.
   *
   * @carbon
   */

  SetParent(parent)
  {
    this._parent = parent ?? null;
  }

  /**
   * Provides the Carbon default no-op locator-set collection.
   *
   * @carbon
   */

  CollectOwnedLocatorSets(_parentTransform, _out)
  {
  }

  /**
   * Provides the Carbon default no-op geometry collection
   * (EveSpaceObjectChild.h:284-291): records land in `out` as
   * {geometry, childToObject, areaStart, areaCount} and their areas in the
   * shared `areaPool`.
   *
   * @carbon
   */

  CollectOwnedGeometry(_type, _parentTransform, _out, _areaPool)
  {
  }

  /**
   * Returns the damage overlay of one part of this child, or null while the
   * part has none (Carbon EveSpaceObjectChild.cpp:138-141 base default).
   *
   * @implemented
   * @carbon
   */

  GetPartDamageOverlay(_partTag)
  {
    return null;
  }

  /**
   * Creates the damage overlay of one part (Carbon cpp:143-145 base no-op).
   *
   * @implemented
   * @carbon
   */

  CreatePartDamageOverlay(_partTag)
  {
  }

  /**
   * Returns the armour damage shader of one part, or null when the child has
   * none (Carbon cpp:147-150 base default).
   *
   * @implemented
   * @carbon
   */

  GetPartArmorDamageShaderEffect(_partTag)
  {
    return null;
  }

  /**
   * Writes the animated child-local pose of one of a part's damage locators;
   * the base child owns none, so nothing is written (Carbon cpp:152-155).
   *
   * @implemented
   * @carbon
   */

  GetPartDamageLocatorAnimatedLocal(_partTag, _index, _position, _direction)
  {
    return false;
  }

  /**
   * Attaches one child and propagates owner and nonzero part-tag state.
   *
   * @carbon
   */

  RegisterChild(child)
  {
    if (child === null || child === undefined)
    {
      return;
    }

    child.SetParent(this);
    child.SetOwner(this._owner);

    if (this.partTag !== EveSpaceObjectChild.NO_PART_TAG)
    {
      child.SetPartTag(this.partTag);
    }
  }

  /**
   * Detaches one child while retaining its part tag.
   *
   * @carbon
   */

  UnregisterChild(child)
  {
    if (child === null || child === undefined)
    {
      return;
    }

    const parent = child.GetParent();
    if (parent !== this && parent !== null)
    {
      throw new Error("Cannot unregister a space-object child owned by another parent.");
    }

    child.SetParent(null);
    child.SetOwner(null);
  }

  /**
   * Attaches every child in an iterable.
   *
   * @carbon
   */

  RegisterChildren(children)
  {
    for (const child of children)
    {
      this.RegisterChild(child);
    }
  }

  /**
   * Detaches every child in an iterable.
   *
   * @carbon
   */

  UnregisterChildren(children)
  {
    for (const child of children)
    {
      this.UnregisterChild(child);
    }
  }

  /** @carbon */
  static Origin = Origin;

  /** @carbon */
  static NO_PART_TAG = 0;

}

// EveSpaceObjectChild_Blue.cpp: native exposure.
