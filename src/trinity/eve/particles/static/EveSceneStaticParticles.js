import { BeClasses } from "#exposure/registry";

import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { ITr2DebugRenderable } from "../../../../blue/interfaces/ITr2DebugRenderable.js";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
// Source: trinity/trinity/Eve/Renderable/EveSceneStaticParticles.h
import { IInitialize } from "#exposure/interfaces/IInitialize";
//   trinity/trinity/Eve/Renderable/EveSceneStaticParticles.cpp
import { type } from "#schema";
import * as CcpLog from "#logging";
import { Tr2RuntimeInstanceData } from "../../../core/mesh/Tr2RuntimeInstanceData.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { EveSceneStaticParticlesClusterData } from "./EveSceneStaticParticlesClusterData.js";
import { ITr2Renderable } from "../../../core/ITr2Renderable.js";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";

/** Carbon PARTICLE_CLUSTER_MIN_SIZE (EveSceneStaticParticles.cpp:14, a
 * file-scope const - NOT in the header): the pixel-size floor, scaled by the
 * context lodFactor, below which the cluster system is invisible. */
export const PARTICLE_CLUSTER_MIN_SIZE = 100;

// Packed (x, y, z, radius) world-space cull-sphere scratch.
const SPHERE_SCRATCH = vec4.create();
const DEBUG_CENTER_SCRATCH = vec3.create();
const OFFSET_SCRATCH = vec3.create();
const BOUNDS_MIN_SCRATCH = vec3.create();
const BOUNDS_MAX_SCRATCH = vec3.create();


/**
 * A scene-scale field of static particle clusters, held as CPU instance rows
 * around a double-precision aggregate origin and drawn through a single
 * instanced mesh.
 */
@be.define({
  name: "EveSceneStaticParticles",
  // EveSceneStaticParticles.h:20-23: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, ITr2DebugRenderable, ITr2Renderable ],
  // EveSceneStaticParticles_Blue.cpp:10-36, in Carbon's order.
  interfaces: [ IInitialize ],
  members: [
    [ be.ATTR, "maxParticleCount", be.READWRITE ],
    [ be.ATTR, "minSize", be.READWRITE ],
    [ be.ATTR, "maxSize", be.READWRITE ],
    [ be.ATTR, "clusterParticleDensity", be.READWRITE ],
    [ be.ATTR, "clusterParticleDensityAdjust", be.READ ],
    [ be.ATTR, "mesh", be.READWRITE ],
    [ be.ATTR, "estimatedSize", be.READ ],
    [ be.ATTR, "visible", be.READ ],
    [ be.METHOD, "AddCluster", be.WRAP ],
    [ be.METHOD, "ClearClusters", be.WRAP ],
    [ be.METHOD, "Rebuild", be.WRAP ]
  ]
})
export class EveSceneStaticParticles extends IInitialize
{

  /**
   * m_clusters: ClusterData records (h:89) retained on the CPU.
   *
   * @carbon
   */
  @type.object.embed.array("EveSceneStaticParticles::ClusterData")
  clusters = [];

  /**
   * Double-precision aggregate origin used for camera-relative placement.
   *
   * @carbon
   */
  @type.vec3d
  centerOfClusters = new Float64Array(3);

  /**
   * Local particle bounds rebuilt with the CPU instance data.
   *
   * @carbon
   */
  @type.vec4
  boundingSphere = new Float32Array(4);

  /** m_clusterParticleDensityAdjust (float) [READ] */
  @type.float32
  clusterParticleDensityAdjust = 1;

  /** m_estimatedSize (float) [READ] */
  @type.float32
  estimatedSize = 0;

  /** m_clusterParticleDensity (float) [READWRITE] */
  @type.float32
  clusterParticleDensity = 100;

  /** m_maxSize (float) [READWRITE] */
  @type.float32
  maxSize = 200;

  /** m_minSize (float) [READWRITE] */
  @type.float32
  minSize = 5;

  /** m_mesh (Tr2InstancedMeshPtr) [READWRITE] */
  @type.object.ref("Tr2InstancedMesh")
  mesh = null;

  /** m_maxParticleCount (size_t) [READWRITE] */
  @type.uint64
  maxParticleCount = 100000;

  /** m_visible (bool) [READ] */
  @type.boolean
  visible = false;

  /** m_worldMatrix (EveSceneStaticParticles.h:93; ctor identity, cpp:27) -
   *
   * @carbon
   * the camera-relative placement stamped by Update. */
  worldMatrix = mat4.create();

  /** m_lastWorldMatrix (h:94; ctor identity, cpp:28) - the previous frame's
   *
   * @carbon
   * placement, consumed by GetPerObjectData for motion vectors. */
  lastWorldMatrix = mat4.create();

  /** m_center (h:95; ctor zero, cpp:24) - the world-space sphere center
   *
   * @carbon
   * stamped by Update. */
  center = vec3.create();

  /**
   * Carbon's post-hydration initializer has no additional work.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    return true;
  }

  /**
   * Carbon EveSceneStaticParticles::Update (cpp:90-105): the same
   * low-quality/clusters/mesh triple early-out as UpdateVisibility; stashes
   * the previous world matrix, rebuilds the camera-relative translation from
   * the DOUBLE-precision offset centerOfClusters - origin (narrowed to
   * float32 per component only when it enters the matrix, Carbon's
   * float(offset.x) casts), and stamps the world-space sphere center.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the camera origin.
   */
  Update(updateContext)
  {
    if (Tr2Renderer.IsLowQuality() || this.clusters.length === 0 || !this.mesh)
    {
      return;
    }

    mat4.copy(this.lastWorldMatrix, this.worldMatrix);
    const origin = updateContext.GetOrigin();
    // Double-precision subtraction (Carbon Vector3d, cpp:100), narrowed per
    // component at the matrix boundary (cpp:102).
    vec3.set(
      OFFSET_SCRATCH,
      Math.fround(this.centerOfClusters[0] - origin[0]),
      Math.fround(this.centerOfClusters[1] - origin[1]),
      Math.fround(this.centerOfClusters[2] - origin[2])
    );
    mat4.fromTranslation(this.worldMatrix, OFFSET_SCRATCH);
    vec3.transformMat4(this.center, this.boundingSphere, this.worldMatrix);
  }

  /**
   * Carbon EveSceneStaticParticles::UpdateVisibility (cpp:107-123): visible
   * is stamped false first (so a quality toggle / cleared clusters drop the
   * system the same frame); the pixel size is measured on the UNTRANSLATED
   * LOCAL bounding sphere (cpp:117) while the inside test and the frustum
   * test use the world-space center - Carbon's asymmetry, preserved; the
   * camera being inside the cluster sphere bypasses BOTH the frustum test
   * and the size gate; the size gate is strict > against
   * PARTICLE_CLUSTER_MIN_SIZE * lodFactor. estimatedSize is stamped even
   * when invisible - GetBatches consumes it as the LOD size (cpp:139).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frustum and the LOD factor.
   */
  UpdateVisibility(updateContext)
  {
    this.visible = false;
    if (Tr2Renderer.IsLowQuality() || this.clusters.length === 0 || !this.mesh)
    {
      return;
    }
    const frustum = updateContext.GetFrustum();
    this.estimatedSize = frustum.GetPixelSizeAccross(this.boundingSphere);

    const estimatedSizeWithinBounds = this.estimatedSize > PARTICLE_CLUSTER_MIN_SIZE * updateContext.GetLodFactor();
    const viewPos = frustum.viewPos;
    const dx = this.center[0] - viewPos[0];
    const dy = this.center[1] - viewPos[1];
    const dz = this.center[2] - viewPos[2];
    const inBoundingSphere =
      dx * dx + dy * dy + dz * dz <= this.boundingSphere[3] * this.boundingSphere[3];

    this.visible = inBoundingSphere || (this.IsVisible(updateContext) && estimatedSizeWithinBounds);
  }

  /**
   * Carbon EveSceneStaticParticles::IsVisible (cpp:170-174): the world-space
   * center with the local radius through the ONE-ARG IsSphereVisible - the
   * back-plane-ignored TriFrustum quirk applies (cullBackPlane false).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frustum.
   * @returns {boolean} True when the world-space cluster sphere is in the frustum.
   */
  IsVisible(updateContext)
  {
    vec4.set(SPHERE_SCRATCH, this.center[0], this.center[1], this.center[2], this.boundingSphere[3]);
    return updateContext.GetFrustum().IsSphereVisible(SPHERE_SCRATCH);
  }

  /**
   * Carbon EveSceneStaticParticles::GetRenderables (cpp:129-135): pushes the
   * object ITSELF when visible; the frustum parameter is deliberately unused
   * (kept for the scene call-site contract, EveSpaceScene.cpp:1504-1507).
   *
   * @implemented
   * @carbon
   * @param {*} _frustum The frustum; unused.
   * @param {Array} out Receives this object when it is visible.
   * @returns {Array} `out`.
   */
  GetRenderables(_frustum, out)
  {
    if (this.visible)
    {
      out.push(this);
    }
    return out;
  }

  /**
   * Carbon EveSceneStaticParticles::GetBatches (cpp:137-140): the mesh's
   * areas of the requested type with the stamped estimatedSize as the LOD
   * screen size.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} batches Receives the mesh batches.
   * @param {number} batchType The TriBatchType that selects the mesh areas.
   * @param {Tr2PerObjectData} perObjectData The per-object data handed to the mesh.
   * @param {number} _reason The render reason; unused.
   */
  GetBatches(batches, batchType, perObjectData, _reason)
  {
    this.mesh.GetBatches(batches, this.mesh.GetAreas(batchType), perObjectData, this.estimatedSize);
  }

  /**
   * Carbon EveSceneStaticParticles::GetShadowBatches (cpp:142-145): the
   * particle clusters never cast shadows.
   *
   * @implemented
   * @carbon
   * @param {ITriRenderBatchAccumulator} _batches The batch accumulator; unused.
   * @param {Tr2PerObjectData} _perObjectData The per-object data; unused.
   * @param {number} _shadowPixelSize The shadow pixel size; unused.
   * @returns {boolean} Always false.
   */
  GetShadowBatches(_batches, _perObjectData, _shadowPixelSize)
  {
    return false;
  }

  /**
   * Carbon EveSceneStaticParticles::GetPerObjectData (cpp:147-158): the
   * world/lastWorld pair (HLSL packing transposes of single matrices - no
   * composition).
   *
   * @adapted the accumulator allocates the catalogued record by name, and
   *   SetAndTranspose writes the stored layout.
   * @carbon
   * @param {ITriRenderBatchAccumulator} accumulator Allocates the per-object data.
   * @returns {Tr2PerObjectData|null} The filled record, or null when allocation fails.
   */
  GetPerObjectData(accumulator)
  {
    const data = accumulator.Alloc("EveSceneStaticParticlesPerObjectData");
    if (!data)
    {
      return null;
    }
    data.SetAndTranspose("world", this.worldMatrix);
    data.SetAndTranspose("lastWorld", this.lastWorldMatrix);
    return data;
  }

  /**
   * Carbon EveSceneStaticParticles::HasTransparentBatches (cpp:160-163).
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always false.
   */
  HasTransparentBatches()
  {
    return false;
  }

  /**
   * Carbon EveSceneStaticParticles::GetSortValue (cpp:165-168).
   *
   * @implemented
   * @carbon
   * @returns {number} Always 0.
   */
  GetSortValue()
  {
    return 0;
  }

  /**
   * Carbon EveSceneStaticParticles::GetDebugOptions (cpp:176-179).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Bounding Sphere");
  }

  /**
   * Carbon EveSceneStaticParticles::RenderDebugInfo (cpp:185-193): the
   * cluster bounding sphere, centre transformed into world space.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (renderer.HasOption(this, "Bounding Sphere"))
    {
      vec3.transformMat4(DEBUG_CENTER_SCRATCH, this.boundingSphere, this.worldMatrix);
      renderer.DrawSphere__CenterRadius(
        Tr2DebugObjectReference.create__Object(this),
        DEBUG_CENTER_SCRATCH,
        this.boundingSphere[3],
        10,
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xffffff00));
    }
  }

  /**
   * Carbon method AddCluster (MAP_METHOD_AND_WRAP; cpp:49-58): a ClusterData holding the cluster.
   *
   * @implemented
   * @param {vec3} position The cluster position.
   * @param {number} radius The cluster radius.
   * @param {vec4} color1 The cluster's first colour.
   * @param {vec4} color2 The cluster's second colour.
   * @param {number} randomSeed The cluster seed, converted to an unsigned 32-bit integer.
   */
  AddCluster(position, radius, color1, color2, randomSeed)
  {
    const cd = new EveSceneStaticParticlesClusterData();
    cd.position.set(position);
    cd.radius = radius;
    vec4.copy(cd.color1, color1);
    vec4.copy(cd.color2, color2);
    cd.randomSeed = randomSeed >>> 0;
    this.clusters.push(cd);
  }

  /**
   * Rebuilds particle instance rows and publishes their bounds.
   * Source: trinity/trinity/Eve/Renderable/EveSceneStaticParticles.cpp:225-327
   *
   * @adapted CPU rows use SetElementLayout/SetData in place of native buffer
   *   writes. Random draws use Carbon's shared CRT stream; a nonzero cluster seed reseeds it.
   *   Boolean return and empty-cluster cleanup still differ from native.
   * @returns {boolean} False when there is no instance data object; otherwise true.
   */
  Rebuild()
  {
    const instanceData = this._GetInstanceDataObject();
    if (!instanceData)
    {
      return false;
    }
    if (this.clusters.length === 0)
    {
      instanceData.DestroyData();
      this.centerOfClusters.fill(0);
      this.boundingSphere.fill(0);
      return true;
    }

    this.centerOfClusters.fill(0);
    for (const cluster of this.clusters)
    {
      this.centerOfClusters[0] += cluster.position[0];
      this.centerOfClusters[1] += cluster.position[1];
      this.centerOfClusters[2] += cluster.position[2];
    }
    for (let axis = 0; axis < 3; axis++)
    {
      this.centerOfClusters[axis] /= this.clusters.length;
    }

    let unadjustedCount = 0;
    for (const cluster of this.clusters)
    {
      unadjustedCount += Math.max(0, Math.trunc(this.clusterParticleDensity * cluster.radius));
    }
    const maximum = Math.max(0, Number(this.maxParticleCount));
    this.clusterParticleDensityAdjust = unadjustedCount > maximum && unadjustedCount > 0
      ? maximum / unadjustedCount
      : 1;

    const rows = [];
    for (let clusterIndex = 0; clusterIndex < this.clusters.length; clusterIndex++)
    {
      const cluster = this.clusters[clusterIndex];
      const count = Math.max(0, Math.trunc(this.clusterParticleDensityAdjust * this.clusterParticleDensity * cluster.radius));
      const deviation = Math.min(cluster.radius, 2000);
      const relative = vec3.fromValues(
        cluster.position[0] - this.centerOfClusters[0],
        cluster.position[1] - this.centerOfClusters[1],
        cluster.position[2] - this.centerOfClusters[2]
      );
      if (cluster.randomSeed > 0) carbonRandom.triRandomSeed(cluster.randomSeed);

      for (let index = 0; index < count; index++)
      {
        const offsetZ = carbonRandom.triFloatRandomGauss(0, 2 * deviation);
        const offsetY = carbonRandom.triFloatRandomGauss(0, deviation);
        const offsetX = carbonRandom.triFloatRandomGauss(0, 2 * deviation);
        const offset = vec3.fromValues(offsetX, offsetY, offsetZ);
        const length = vec3.length(offset);
        const position = vec3.clone(relative);
        vec3.add(position, position, offset);
        if (length > 0)
        {
          vec3.scaleAndAdd(position, position, offset, cluster.radius / length);
        }

        const mix = carbonRandom.triFloatRandom01();
        const color = vec4.create();
        for (let channel = 0; channel < 4; channel++)
        {
          color[channel] = cluster.color1[channel] + (cluster.color2[channel] - cluster.color1[channel]) * mix;
        }
        color[3] = count > 0 ? index / count : 0;
        const size = carbonRandom.triFloatRandom01() * Math.min(cluster.radius / 10, this.maxSize) + this.minSize;
        rows.push([position, size, color]);
      }
    }

    instanceData.SetElementLayout([
      { usage: "POSITION", usageIndex: 0, type: "FLOAT32_3", name: "position" },
      { usage: "TEXCOORD", usageIndex: 0, type: "FLOAT32_1", name: "size" },
      { usage: "TEXCOORD", usageIndex: 1, type: "FLOAT32_4", name: "color" }
    ]);
    instanceData.SetData(rows);
    instanceData.UpdateBoundingBox();
    instanceData.UpdateData();

    const min = BOUNDS_MIN_SCRATCH, max = BOUNDS_MAX_SCRATCH;
    instanceData.GetBoundingBox(min, max);
    this.mesh.SetBoundingBox(min, max);
    for (let axis = 0; axis < 3; axis++)
    {
      this.boundingSphere[axis] = (min[axis] + max[axis]) * 0.5;
    }
    const sizeX = max[0] - min[0], sizeY = max[1] - min[1], sizeZ = max[2] - min[2];
    this.boundingSphere[3] = Math.sqrt(sizeX * sizeX + sizeY * sizeY + sizeZ * sizeZ) * 0.5;
    return true;
  }

  /**
   * Clears clusters and destroys data only on the runtime instance-data class.
   * Source: trinity/trinity/Eve/Renderable/EveSceneStaticParticles.cpp:64-74
   *
   * @implemented
   */
  ClearClusters()
  {
    this.clusters.length = 0;
    const instanceData = this._GetInstanceDataObject();
    if (!instanceData) return;
    instanceData.DestroyData();
  }

  /**
   * Gets the mesh's concrete runtime instance data, or null on a failed cast.
   * Source: trinity/trinity/Eve/Renderable/EveSceneStaticParticles.cpp:200-218
   *
   * @adapted BeClasses.DynamicCast represents QueryInterface and the logging channel
   *   is explicit because JavaScript modules have no native module-name linker symbol.
   * @private
   * @returns {Tr2RuntimeInstanceData|null} The accepted instance-data receiver.
   * @carbon
   */
  _GetInstanceDataObject()
  {
    if (!this.mesh) return null;
    const instanceData = this.mesh.GetInstanceGeometryResource();
    const data = BeClasses.DynamicCast(instanceData, Tr2RuntimeInstanceData);
    if (!data)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "EveSceneStaticParticles: instance data is not of correct type!");
      return null;
    }
    return data;
  }


  /**
   * Carbon EveSceneStaticParticles::ClusterData (private, h:31-38).
   *
   * @carbon
   */
  static ClusterData = EveSceneStaticParticlesClusterData;

}
