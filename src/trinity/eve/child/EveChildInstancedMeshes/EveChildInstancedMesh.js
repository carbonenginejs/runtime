// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h
//   struct Mesh, nested in EveChildInstancedMeshes (line 132); flattened for JS
//   under a name that drops the donor's plural. See EveChildInstancedMeshArea.js.
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";
import { EveChildInstancedMeshArea } from "./EveChildInstancedMeshArea.js";
import { EveChildInstancedMeshInstance } from "./EveChildInstancedMeshInstance.js";
import { EveInstancedMeshManagerInstanceFlags } from "../../instancedMeshManager/EveInstancedMeshManagerInstanceFlags.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";


/**
 * One geometry-and-areas record inside an EveChildInstancedMeshes child, holding
 * its instance placements, per-instance world cull spheres, instance flags and
 * manager registration handles.
 * The name stays because it is the SOF-persisted `_type` (EveSOF.js:1511, 2673), and SOF's layout is the sanctioned divergence.
 */
@meta.define({
  "name":"EveChildInstancedMeshes::Mesh",
  "carbon":"EveChildInstancedMeshes::Mesh",
  members: [
    [ meta.ATTR, "geometryPath", meta.PERSIST ],
    [ meta.ATTR, "castsShadow", meta.PERSIST ],
    [ meta.ATTR, "reflectionMode", meta.PERSIST ],
    [ meta.ATTR, "meshIndex", meta.PERSIST ],
    [ meta.ATTR, "areas", meta.PERSIST ],
    [ meta.ATTR, "instances", meta.PERSIST ],
    [ meta.ATTR, "partTags", meta.PERSIST ],
    [ meta.ATTR, "sofHullName", meta.PERSIST ],
    [ meta.ATTR, "sofLocatorSetName", meta.PERSIST ],
    [ meta.ATTR, "ownedLocatorSets", meta.PERSIST ],
    [ meta.ATTR, "armorDamageShader", meta.PERSIST ],
    [ meta.ATTR, "display", meta.PERSIST ],
    [ meta.ATTR, "inheritOverlayEffects", meta.PERSIST ],
    [ meta.ATTR, "ownOverlayEffects", meta.PERSIST ]
  ]
})
export class EveChildInstancedMesh
{
  /** Mesh::geometryPath (std::string) */
  @type.path("TriGeometryRes")
  geometryPath = "";

  /** AddMesh's castsShadow argument (cpp:512); Carbon keeps it only as the CASTS_SHADOW flag (cpp:651). */
  @type.boolean
  castsShadow = false;

  /** Mesh::reflectionMode (EntityComponents::ReflectionMode), REFLECT_NEVER by default. */
  @type.int32
  reflectionMode = 3;

  /** Mesh::meshIndex (uint32_t) */
  @type.uint32
  meshIndex = 0;

  /** Mesh::areas (std::vector<MeshArea>) */
  @type.object.embed.array("EveChildInstancedMeshes::MeshArea")
  areas = [];

  /** Mesh::instances (std::vector<StaticPerInstanceData>) */
  @type.object.embed.array("EveInstancedMeshManager::StaticPerInstanceData")
  instances = [];

  /** Carbon's one-to-one modular ownership tag array for instances. */
  @type.uint32.array()
  partTags = [];

  /** Mesh::sofHullName (BlueSharedString) */
  @type.string
  sofHullName = "";

  /** Mesh::sofLocatorSetName (BlueSharedString) */
  @type.string
  sofLocatorSetName = "";

  /** Mesh::ownedLocatorSets (h:165), set by SOF BuildChild through AddMesh; persisted because SOF delivers built objects as documents. */
  @type.object.ref.array("EveLocatorSets")
  ownedLocatorSets = [];

  /** Carbon: armorDamageShader (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h:166).
   */
  @type.object.ref("Tr2Effect")
  armorDamageShader = null;

  /** Mesh::display (bool) */
  @type.boolean
  display = true;

  /** Mesh::inheritOverlayEffects (bool) */
  @type.boolean
  inheritOverlayEffects = true;

  /** Mesh::ownOverlayEffects (std::vector<EveMeshOverlayEffectPtr>) */
  @type.object.ref.array("EveMeshOverlayEffect")
  ownOverlayEffects = [];

  /** Mesh::overlayAreaBlocks, one list per EveMeshOverlayEffect type; runtime state. */
  overlayAreaBlocks = [ [], [] ];

  /** Mesh::overlayAreaBlocksBuilt (bool); runtime state. */
  overlayAreaBlocksBuilt = false;

  /** Mesh::overlayPods, one OverlayInstancePod per instance, or null; runtime state. */
  overlayPods = null;

  /** Carbon Mesh::sphereHandle (h:110) - manager registration handle;
   * runtime state, not persisted. */
  sphereHandle = null;

  /** Carbon Mesh::worldBoundingSphere - stamped by UpdateAsyncronous
   * (cpp:270); the TriFrustum sphere-duck shape. */
  worldBoundingSphere = { center: vec3.create(), radius: 0 };

  /** Carbon Mesh::instanceSpheres - per-instance world cull spheres, stamped
   * by UpdateAsyncronous (cpp:259-269). */
  instanceSpheres = [];

  /** Carbon Mesh::flags (EveInstancedMeshManager::InstanceFlags, h:151),
   * embedded by value - batch-type bits stamped at AddMesh (cpp:589),
   * CASTS_SHADOW at AddMesh (cpp:585), RENDER_IN_REFLECTION refreshed each
   * async pass (cpp:289). */
  flags = new EveInstancedMeshManagerInstanceFlags();

  /**
   * Carbon Mesh::combinedVertexDeclaration (EveChildInstancedMeshes.h): the
   * mesh's declaration plus the instance inputs TEXCOORD8-15, built by
   * EveChildInstancedMeshes.RebuildCachedData (cpp:702-739);
   * UNINITIALIZED_DECLARATION until then, which AddMeshesToManager's gate
   * (cpp:766-770) skips.
   */
  combinedVertexDeclaration = Tr2EffectStateManager.Unknown;

  /** Mesh::geometry (TriGeometryResPtr) @carbon */
  _geometry = null;

  /**
   * Returns the geometry resource backing this mesh, or null while none has been
   * assigned; the mesh does not register with the manager until it is present
   * and good.
   *
   * @returns {object|null} The geometry resource, or null.
   */
  GetGeometryResource()
  {
    return this._geometry;
  }

  /**
   * Assigns the geometry resource this mesh renders from; a nullish value clears
   * it. Runtime state, deliberately not persisted.
   *
   * @param {object|null} resource The geometry resource; undefined stores null.
   */
  SetGeometryResource(resource)
  {
    this._geometry = resource ?? null;
  }
}
