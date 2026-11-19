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
  @type.path("TriGeometryRes")
  geometryPath = "";

  @type.boolean
  castsShadow = false;

  @type.int32
  reflectionMode = 3;

  @type.uint32
  meshIndex = 0;

  @type.object.embed.array("EveChildInstancedMeshes::MeshArea")
  areas = [];

  @type.object.embed.array("EveInstancedMeshManager::StaticPerInstanceData")
  instances = [];

  /** Carbon's one-to-one modular ownership tag array for instances. */
  @type.uint32.array()
  partTags = [];

  @type.string
  sofHullName = "";

  @type.string
  sofLocatorSetName = "";

  // Carbon Mesh::ownedLocatorSets and Mesh::armorDamageShader
  // (EveChildInstancedMeshes.h:163-164), set by SOF BuildChild through AddMesh;
  // CarbonEngineJS delivers built objects as documents, so both persist.
  @type.object.ref.array("EveLocatorSets")
  ownedLocatorSets = [];

  /** Carbon: armorDamageShader (trinity/trinity/Eve/SpaceObject/Children/EveChildInstancedMeshes.h:164).
   */
  @type.object.ref("Tr2Effect")
  armorDamageShader = null;

  @type.boolean
  display = true;

  @type.boolean
  inheritOverlayEffects = true;

  @type.object.ref.array("EveMeshOverlayEffect")
  ownOverlayEffects = [];

  overlayAreaBlocks = [ [], [] ];

  overlayAreaBlocksBuilt = false;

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

  _geometry = null;

  /**
   * Returns the geometry resource backing this mesh, or null while none has been
   * assigned; the mesh does not register with the manager until it is present
   * and good.
   */
  GetGeometryResource()
  {
    return this._geometry;
  }

  /**
   * Assigns the geometry resource this mesh renders from; a nullish value clears
   * it. Runtime state, deliberately not persisted.
   */
  SetGeometryResource(resource)
  {
    this._geometry = resource ?? null;
  }
}
