// Source: trinity/trinity/Eve/SpaceObject/Children/EveSpaceObjectChild.h
// Source: trinity/trinity/Eve/SpaceObject/Children/EveSpaceObjectChild.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { Origin } from "#consts/trinity";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";

/**
 * Appends one batch type's areas of a mesh to the shared area pool as plain
 * {index, count, alphaCutout, reversed} records (Carbon free function
 * EveCollectAreas, EveSpaceObjectChild.cpp:157-181; the EveChildGeometryArea
 * POD is EveSpaceObjectChild.h:31-37).
 *
 * @param {number} type - a TriBatchType
 * @param {Tr2MeshBase|null} mesh - mesh supplying GetAreas(type)
 * @param {Array} areaPool - the pool records are appended to
 */
export function EveCollectAreas(type, mesh, areaPool)
{
  if (!mesh) return;
  const areas = mesh.GetAreas(type);
  if (!areas) return;
  for (let i = 0; i < areas.length; i++)
  {
    const area = areas[i];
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
  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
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
   * @returns {string} The child name.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored child name.
   *
   * @param {string} name The new name; null or undefined stores an empty string.
   * @carbon
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * Provides the Carbon default no-op visibility update.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused by the base.
   * @param {mat4} _parentTransform Parent-to-world transform; unused by the base.
   * @param {number} _parentLod LOD of the owner space object; unused by the base.
   * @carbon
   */
  UpdateVisibility(_updateContext, _parentTransform, _parentLod)
  {
  }

  /**
   * Provides the Carbon default no-op renderable collection.
   *
   * @param {Array} _renderables Receives the child's renderables; unused by the base.
   * @carbon
   */
  GetRenderables(_renderables)
  {
  }

  /**
   * Reports that the base child has no bounding sphere.
   *
   * @param {vec4} _sphere Receives the sphere centre in xyz and radius in w; unused by the base.
   * @param {number} _query The bounding-sphere query type; unused by the base.
   * @returns {boolean} Always false: the base child has no bounding sphere.
   * @carbon
   */
  GetBoundingSphere(_sphere, _query)
  {
    return false;
  }

  /**
   * Provides the Carbon default no-op quad-effect registration.
   *
   * @param {object} _quadRenderer The Tr2QuadRenderer to register effects with; unused by the base.
   * @carbon
   */
  RegisterWithQuadRenderer(_quadRenderer)
  {
  }

  /**
   * Provides the Carbon default no-op quad submission.
   *
   * @param {object} _frustum The TriFrustum used for culling; unused by the base.
   * @param {object} _quadRenderer The Tr2QuadRenderer that receives quads; unused by the base.
   * @carbon
   */
  AddQuadsToQuadRenderer(_frustum, _quadRenderer)
  {
  }

  /**
   * Provides the Carbon default no-op synchronous update.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused by the base.
   * @param {object} _params EveChildUpdateParams from the owner and parent; unused by the base.
   * @carbon
   */
  UpdateSyncronous(_updateContext, _params)
  {
  }

  /**
   * Provides the Carbon default no-op asynchronous update.
   *
   * @param {object} _updateContext Scene-wide EveUpdateContext; unused by the base.
   * @param {object} _params EveChildUpdateParams from the owner and parent; unused by the base.
   * @carbon
   */
  UpdateAsyncronous(_updateContext, _params)
  {
  }

  /**
   * Provides the Carbon default no-op local-to-world query.
   *
   * @param {mat4} _transform Receives the local-to-world transform; the base leaves it unchanged.
   * @carbon
   */
  GetLocalToWorldTransform(_transform)
  {
  }

  /**
   * Reports that the base child is not forced visible.
   *
   * @returns {boolean} Always false.
   * @carbon
   */
  IsAlwaysOn()
  {
    return false;
  }

  /**
   * Provides the Carbon default no-op child setup.
   *
   * @param {vec3|null} _scale Scale for the child transform; unused by the base.
   * @param {quat|null} _rotation Rotation for the child transform; unused by the base.
   * @param {vec3|null} _translation Translation for the child transform; unused by the base.
   * @param {number} _lowestLodVisible Lowest owner LOD at which the child is visible; unused by the base.
   * @carbon
   */
  Setup(_scale, _rotation, _translation, _lowestLodVisible)
  {
  }

  /**
   * Provides the Carbon default no-op LOD change.
   *
   * @param {number} _lod The owner's new LOD; unused by the base.
   * @carbon
   */
  ChangeLOD(_lod)
  {
  }

  /**
   * Provides the Carbon default no-op controller-variable update.
   *
   * @param {string} _name Controller variable name; unused by the base.
   * @param {number} _value Controller variable value; unused by the base.
   * @carbon
   */
  SetControllerVariable(_name, _value)
  {
  }

  /**
   * Provides the Carbon default no-op controller-event handler.
   *
   * @param {string} _name Controller event name; unused by the base.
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
   * @param {string} _name Procedural container variable name; unused by the base.
   * @param {number} _value Procedural container variable value; unused by the base.
   * @carbon
   */
  SetProceduralContainerVariable(_name, _value)
  {
  }

  /**
   * Provides the Carbon default no-op shader-option update.
   *
   * @param {string} _name Shader option name; unused by the base.
   * @param {string} _value Shader option value; unused by the base.
   * @carbon
   */
  SetShaderOption(_name, _value)
  {
  }

  /**
   * Provides the Carbon default no-op origin update.
   *
   * @param {number} _origin An EveSpaceObjectChild.Origin value; unused by the base.
   * @carbon
   */
  SetOrigin(_origin)
  {
  }

  /**
   * Provides the Carbon default no-op transform-modifier attachment.
   *
   * @param {object} _modifier The transform modifier to add; unused by the base.
   * @carbon
   */
  AddTransformModifier(_modifier)
  {
  }

  /**
   * Provides the Carbon default no-op mute update.
   *
   * @param {boolean} _isMuted Whether owned audio emitters are muted; unused by the base.
   * @carbon
   */
  SetMute(_isMuted)
  {
  }

  /**
   * Returns the child part tag.
   *
   * @returns {number} The part tag, or NO_PART_TAG.
   * @carbon
   */
  GetPartTag()
  {
    return this.partTag;
  }

  /**
   * Sets the child part tag as an unsigned 32-bit value.
   *
   * @param {number} tag The part tag, stored as an unsigned 32-bit value.
   * @carbon
   */
  SetPartTag(tag)
  {
    this.partTag = Number(tag) >>> 0;
  }

  /**
   * Returns the owning space object.
   *
   * @returns {object|null} The owner space object, or null when not attached.
   * @implemented
   */
  GetOwner()
  {
    return this._owner;
  }

  /**
   * Sets the owning space object.
   *
   * @param {object|null} owner The owner space object; undefined stores null.
   * @carbon
   */
  SetOwner(owner)
  {
    this._owner = owner ?? null;
  }

  /**
   * Returns the parent child node.
   *
   * @returns {EveSpaceObjectChild|null} The parent child, or null when not attached.
   * @implemented
   */
  GetParent()
  {
    return this._parent;
  }

  /**
   * Sets the parent child node.
   *
   * @param {EveSpaceObjectChild|null} parent The parent child; undefined stores null.
   * @carbon
   */
  SetParent(parent)
  {
    this._parent = parent ?? null;
  }

  /**
   * Provides the Carbon default no-op locator-set collection.
   *
   * @param {mat4} _parentTransform Parent transform to apply to the locators; unused by the base.
   * @param {Array} _out Receives the collected locator-set records; unused by the base.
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
   * @param {number} _type The TriBatchType of geometry to collect; unused by the base.
   * @param {mat4} _parentTransform Parent transform to apply; unused by the base.
   * @param {Array} _out Receives the geometry records; unused by the base.
   * @param {Array} _areaPool Receives the areas of the collected geometry; unused by the base.
   * @carbon
   */
  CollectOwnedGeometry(_type, _parentTransform, _out, _areaPool)
  {
  }

  /**
   * Returns the damage overlay of one part of this child, or null while the
   * part has none (Carbon EveSpaceObjectChild.cpp:138-141 base default).
   *
   * @param {number} _partTag Part tag of the part on this child; unused by the base.
   * @returns {null} Always null.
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
   * @param {number} _partTag Part tag of the part on this child; unused by the base.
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
   * @param {number} _partTag Part tag of the part on this child; unused by the base.
   * @returns {null} Always null.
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
   * @param {number} _partTag Part tag of the part on this child; unused by the base.
   * @param {number} _index Index of the locator in the part's damage locator set; unused by the base.
   * @param {vec3} _position Receives the child-local locator position; not written by the base.
   * @param {vec3} _direction Receives the child-local locator direction; not written by the base.
   * @returns {boolean} Always false: nothing was written.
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
   * @param {EveSpaceObjectChild|null} child The child to register; null or undefined does nothing.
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
   * @param {EveSpaceObjectChild|null} child The child to unregister; null or undefined does nothing.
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
   * Attaches every child in a list.
   *
   * @param {EveSpaceObjectChild[]} children The children to register.
   * @carbon
   */
  RegisterChildren(children)
  {
    for (let i = 0; i < children.length; i++)
    {
      const child = children[i];
      this.RegisterChild(child);
    }
  }

  /**
   * Detaches every child in a list.
   *
   * @param {EveSpaceObjectChild[]} children The children to unregister.
   * @carbon
   */
  UnregisterChildren(children)
  {
    for (let i = 0; i < children.length; i++)
    {
      const child = children[i];
      this.UnregisterChild(child);
    }
  }

  /** @carbon */
  static Origin = Origin;

  /** @carbon */
  static NO_PART_TAG = 0;

}

// EveSpaceObjectChild_Blue.cpp: native exposure.
