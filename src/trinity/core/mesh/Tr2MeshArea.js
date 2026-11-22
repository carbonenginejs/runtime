import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2MeshArea.h
// Source: trinity/trinity/Tr2MeshArea.cpp
// Source: trinity/trinity/Tr2MeshArea_Blue.cpp
import { meta, type } from "#schema";


/**
 * One drawable range of a mesh: the index and count of geometry groups plus the
 * effect, shadow, depth and LOD state that decide how the range is batched.
 * Carbon destructor: trinity/trinity/Tr2MeshArea.cpp:26-34.
 * @adapted No own hook is needed: SetJointMappingAnimRig(nullptr) only drops a borrowed pointer; its JS array is GC-managed and has no release action.
 */
@be.define({
  name: "Tr2MeshArea",
  // Tr2MeshArea.h:15-16: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "index", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "count", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "reversed", be.PERSISTONLY ],
    [ be.ATTR, "useSHLighting", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "castsShadows", be.PERSIST ],
    [ meta.ATTR, "generateDepthArea", meta.PERSIST ],
    [ meta.ATTR, "alphaCutout", meta.PERSIST ],
    [ meta.ATTR, "minLod", meta.PERSIST ]
  ]
})

export class Tr2MeshArea extends IRoot
{
  // m_ownerMeshes (std::vector<Tr2MeshBase*>)
  /** @carbon */
  _ownerMeshes = [];


  @type.string
  name = "";

  @type.boolean
  display = true;


  @type.int32
  index = 0;


  @type.int32
  count = 1;


  @type.boolean
  reversed = false;


  @type.boolean
  useSHLighting = false;



  // Carbon declares Tr2EffectPtr (Tr2MeshArea.h:77); legacy materials map that interface until converted.
  @type.object.ref("Tr2Effect")
  effect = null;

  // DIVERGENCE (deliberate, precedent: EvePlaneSetItem.blinkData): Carbon
  // keeps these four as private runtime state stamped by SOF through
  // setters. The JS values path has no setter side channel, so they are
  // schema-backed here so SOF-authored shadow/depth/LOD state survives
  // values exchange. Without them every area defaults to shadow-casting.

  /** m_castsShadows - per-batch-type shadow participation (SOF-stamped). */

  @type.boolean
  castsShadows = true;

  /**
   * m_generateDepthArea - authored depth-area participation (SOF-stamped).
   *
   * @adapted Carbon declares m_generateDepthArea (trinity/trinity/Tr2MeshArea.h:95) but does not expose it; exposed here for the values interface.
   * @carbon
   */

  @type.boolean
  generateDepthArea = false;

  /**
   * m_alphaCutout - decal-style surface whose ray-facing rule is two-sided.
   *
   * @adapted Carbon declares m_alphaCutout (trinity/trinity/Tr2MeshArea.h:99) but does not expose it; exposed here for the values interface.
   * @carbon
   */

  @type.boolean
  alphaCutout = false;

  /**
   * m_minLod (Tr2Lod) - minimal visible lod; TR2_LOD_UNSPECIFIED = -1.
   *
   * @adapted Carbon declares m_minLod (trinity/trinity/Tr2MeshArea.h:82) but does not expose it; exposed here for the values interface.
   * @carbon
   */

  @type.int32
  minLod = -1;

  /**
   * m_jointCount - skinning joint count, fed by Tr2MeshBase.BindToRig.
   *
   * @carbon
   */
  _jointCount = 0;

  /**
   * m_jointMappingAnimRig - shared joint mapping owned by the parent mesh.
   *
   * @carbon
   */
  _jointMappingAnimRig = null;

  /**
   * First geometry group of the area's range.
   *
   * @adapted
   * @carbon
   */

  GetIndex()
  {
    return this.index;
  }

  /**
   * Sets the first geometry group, coerced to a signed integer; schedules the
   * batches rebuild.
   *
   * @adapted
   * @carbon
   */

  SetIndex(value)
  {
    this.index = Number(value) | 0;
  }

  /**
   * Number of geometry groups in the area's range.
   *
   * @adapted
   * @carbon
   */

  GetCount()
  {
    return this.count;
  }

  /**
   * Sets the group count, coerced to a signed integer; schedules the batches
   * rebuild.
   *
   * @adapted
   * @carbon
   */

  SetCount(value)
  {
    this.count = Number(value) | 0;
  }

  /**
   * Whether the area is drawn; a hidden area emits no batch.
   *
   * @adapted
   * @carbon
   */

  GetDisplay()
  {
    return this.display;
  }

  /**
   * Shows or hides the area.
   *
   * @adapted
   * @carbon
   */

  SetDisplay(value)
  {
    this.display = !!value;
  }

  /**
   * Whether the area is drawn with reversed winding.
   *
   * @adapted
   * @carbon
   */

  GetReversed()
  {
    return this.reversed;
  }

  /**
   * Carbon's second name for GetReversed.
   *
   * @adapted
   * @carbon
   */

  IsReversed()
  {
    return this.reversed;
  }

  /**
   * Sets the reversed-winding flag; schedules the batches rebuild.
   *
   * @adapted
   * @carbon
   */

  SetReversed(value)
  {
    this.reversed = !!value;
  }

  /**
   * Whether the area is lit with spherical-harmonic lighting.
   *
   * @adapted
   * @carbon
   */

  GetUseSHLighting()
  {
    return this.useSHLighting;
  }

  /**
   * Sets the spherical-harmonic lighting flag; schedules the batches rebuild.
   *
   * @adapted
   */
  SetUseSHLighting(value)
  {
    this.useSHLighting = !!value;
  }

  /**
   * The area's effect, which serves as its material and shader key during batch
   * collection; null areas produce no batch.
   *
   * @adapted
   * @carbon
   */

  GetMaterialInterface()
  {
    return this.effect;
  }

  /**
   * Binds the effect used as this area's material.
   *
   * @adapted
   * @carbon
   */

  SetMaterial(value)
  {
    this.effect = value ?? null;
  }

  /**
   * The authored area name, which SOF and effect bindings use to address this
   * area of the mesh.
   *
   * @implemented
   * @carbon
   */

  GetName()
  {
    return this.name;
  }

  /**
   * Sets the area name, coercing null to an empty string.
   *
   * @adapted
   * @carbon
   */

  SetName(value)
  {
    this.name = String(value ?? "");
  }

  /**
   * Whether the area takes part in shadow and overlay area-block collection; SOF
   * stamps this per batch type and it defaults to true.
   *
   * @adapted
   * @carbon
   */

  IsCastingShadows()
  {
    return this.castsShadows;
  }

  /**
   * Sets shadow participation; schedules the batches rebuild.
   *
   * @adapted
   * @carbon
   */

  SetCastsShadows(value)
  {
    this.castsShadows = !!value;
  }

  /**
   * Whether ray intersection treats this area as an alpha-cutout surface.
   *
   * @implemented
   * @carbon
   */

  IsAlphaCutout()
  {
    return this.alphaCutout;
  }

  /**
   * Sets alpha-cutout participation; SOF stamps decal areas through this.
   *
   * @implemented
   * @carbon
   */

  SetAlphaCutout(value)
  {
    this.alphaCutout = !!value;
  }

  /**
   * Whether the authored area participates in depth-area generation.
   *
   * @adapted
   * @carbon
   */

  GetGenerateDepthArea()
  {
    return this.generateDepthArea;
  }

  /**
   * Sets depth-area participation; schedules the batches rebuild.
   *
   * @adapted
   * @carbon
   */

  SetGenerateDepthArea(value)
  {
    this.generateDepthArea = !!value;
  }

  /**
   * Lowest LOD at which the area is visible; -1 (TR2_LOD_UNSPECIFIED) means
   * unrestricted.
   *
   * @implemented
   * @carbon
   */

  GetMinLod()
  {
    return this.minLod;
  }

  /**
   * Sets the minimum visible LOD, coerced to a signed integer.
   *
   * @implemented
   * @carbon
   */

  SetMinLod(lod)
  {
    this.minLod = Number(lod) | 0;
  }

  /**
   * Skinning joint count, filled in when the parent mesh binds to a rig.
   *
   * @implemented
   * @carbon
   */

  GetJointCount()
  {
    return this._jointCount;
  }

  /**
   * Sets the skinning joint count; CopyFrom deliberately resets it to zero for a
   * new owner.
   *
   * @implemented
   * @carbon
   */

  SetJointCount(value)
  {
    this._jointCount = Number(value) >>> 0;
  }

  /**
   * The joint mapping array; it is owned by the parent mesh and shared by every
   * area, so it must not be mutated here.
   *
   * @implemented
   * @carbon
   */

  GetJointMappingAnimRig()
  {
    return this._jointMappingAnimRig;
  }

  /**
   * The provided array is NOT owned by this instance, it is owned by the
   * parent mesh; each mesh area shares the same array.
   *
   * @implemented
   * @carbon
   */

  SetJointMappingAnimRig(value)
  {
    this._jointMappingAnimRig = value ?? null;
  }

  /**
   * Carbon's operator= - copies authored fields and deliberately resets the
   * joint state, which BindToRig must rebuild for the new owner.
   *
   * @adapted
   */
  CopyFrom(other)
  {
    this.name = other.name;
    this.index = other.index;
    this.count = other.count;
    this.reversed = other.reversed;
    this.effect = other.effect;
    this._jointCount = 0;
    this._jointMappingAnimRig = null;
    this.display = other.display;
    this.useSHLighting = other.useSHLighting;
    this.generateDepthArea = other.GetGenerateDepthArea();
    this.alphaCutout = other.IsAlphaCutout();
    return this;
  }

  /**
   * Carbon AddOwnerMesh (Tr2MeshArea.cpp:201-204): the mesh that took this area
   * records itself here. NOTHING IN THE DONOR READS m_ownerMeshes - the pair
   * writes it and no code in the tree consumes it - so this is ported for shape
   * rather than for a consumer.
   *
   * @adapted Carbon holds raw Tr2MeshBase* here, which do not keep the mesh alive; a
   *   JavaScript reference does. With no reader in the donor that retention is the only
   *   observable difference, and it is recorded rather than worked around.
   * @carbon
   */

  AddOwnerMesh(mesh)
  {
    if (mesh) this._ownerMeshes.push(mesh);
  }

  /**
   * Carbon RemoveOwnerMesh (Tr2MeshArea.cpp:206-218): swap-with-back removal.
   *
   * @adapted Carbon CCP_ASSERTs when the mesh is absent, which is a debug-build check; here
   *   it throws, since unregistering from an area a mesh never took is a caller defect either
   *   way.
   * @carbon
   */

  RemoveOwnerMesh(mesh)
  {
    const index = this._ownerMeshes.indexOf(mesh);
    if (index === -1) throw new Error("Tr2MeshArea.RemoveOwnerMesh: that mesh does not own this area.");
    this._ownerMeshes[index] = this._ownerMeshes[this._ownerMeshes.length - 1];
    this._ownerMeshes.pop();
  }

  /** The meshes that have taken this area. */
  GetOwnerMeshes()
  {
    return this._ownerMeshes;
  }
}

