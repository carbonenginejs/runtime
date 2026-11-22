import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Tr2Model.h
// Source: trinity/trinity/Tr2Model.cpp
// Source: trinity/trinity/Tr2Model_Blue.cpp
import { type } from "#schema";
import { vec3 } from "#math/vec3";
import { TriBatchType } from "#consts/graphics";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../trinity/core/context/Tr2RenderContext.js";
import { CreateLodAllocations } from "../../../trinity/core/mesh/TriGeometryResAllocations.js";
import { Tr2Renderer } from "../../../trinity/core/Tr2Renderer.js";
import { BlueList } from "#blue";
import { Tr2Mesh } from "../../../trinity/core/mesh/Tr2Mesh.js";

/** Named character model record grouping its Trinity mesh objects. */
@be.define({
  name: "Tr2Model",
  // Tr2Model.h:18: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2Model_Blue.cpp:10-17, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "meshes", be.READ | be.PERSIST ],
    [ be.METHOD, "GetBoundingBoxInLocalSpace", be.WRAP ]
  ]
})

export class Tr2Model extends IRoot
{

  /** m_meshes (PTr2MeshVector) [READ, PERSIST] */

  @type.list("Tr2Mesh")
  meshes = new BlueList(Tr2Mesh, { className: "Tr2Mesh" });

  /** m_name (std::string) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** Scratch is used only inside this model, never across another model call. */
  static scratch = { vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create() };

  /**
   * Returns the authored mesh count.
   *
   * @implemented
   * @carbon
   */

  GetNumOfMeshes()
  {
    return this.meshes.length;
  }

  /**
   * Returns the mesh at the requested index.
   *
   * @implemented
   * @carbon
   */

  GetMesh(index)
  {
    return this.meshes[index];
  }

  /**
   * Returns the live mesh collection.
   *
   * @implemented
   * @carbon
   */

  GetMeshes()
  {
    return this.meshes;
  }

  /**
   * Appends a mesh to the authored collection.
   *
   * @implemented
   * @carbon
   */

  AddMesh(mesh)
  {
    this.meshes.push(mesh);
  }

  /**
   * Includes hidden meshes, matching Carbon's area-list test.
   *
   * @implemented
   * @carbon
   */

  HasTransparency()
  {
    return this.meshes.some(mesh => mesh.GetAreas(TriBatchType.TRIBATCHTYPE_TRANSPARENT).length !== 0);
  }

  /**
   * Reports pending preparation in any mesh.
   *
   * @implemented
   * @carbon
   */

  IsLoading()
  {
    return this.meshes.some(mesh => mesh.IsLoading());
  }

  /**
   * Copies aggregate bounds only when every mesh has finished and has bounds.
   *
   * @implemented
   * @carbon
   */

  GetBoundingBox(min, max)
  {
    if (this.IsLoading() || !this.meshes.length) return false;
    const { vec3_0, vec3_1 } = Tr2Model.scratch;
    vec3.set(vec3_0, Infinity, Infinity, Infinity);
    vec3.set(vec3_1, -Infinity, -Infinity, -Infinity);
    for (const mesh of this.meshes)
    {
      const bounds = mesh.GetBounds();
      if (!bounds) return false;
      vec3.min(vec3_0, vec3_0, bounds.min);
      vec3.max(vec3_1, vec3_1, bounds.max);
    }
    vec3.copy(min, vec3_0);
    vec3.copy(max, vec3_1);
    return true;
  }

  /**
   * Returns bounds of any available meshes, unlike the all-ready resource API.
   *
   * @adapted the Blue pair becomes an array of vectors, and the native error
   *   result becomes an exception when no mesh supplies bounds.
   */
  GetBoundingBoxInLocalSpace()
  {
    const min = vec3.fromValues(Infinity, Infinity, Infinity); // alloc: returned bound pair
    const max = vec3.fromValues(-Infinity, -Infinity, -Infinity); // alloc: returned bound pair
    let found = false;
    for (const mesh of this.meshes)
    {
      const bounds = mesh.GetBounds();
      if (!bounds) continue;
      found = true;
      vec3.min(min, min, bounds.min);
      vec3.max(max, max, bounds.max);
    }
    if (!found) throw new Error("No meshes, or meshes aren't loaded yet.");
    return [min, max];
  }

  /**
   * Submits authored order except transparent meshes, sorted farthest first.
   *
   * @adapted JS batches own their references so Carbon's accumulator matrix
   *   allocation is unnecessary.
   *   Carbon declaration: Tr2Model::GetBatches (trinity/trinity/Tr2Model.h:26).
   * @carbon
   */
  GetBatches(batches, batchType, matrix, data)
  {
    if (batchType === TriBatchType.TRIBATCHTYPE_TRANSPARENT)
    {
      const viewPosition = Tr2Renderer.GetViewPosition();
      const { vec3_2 } = Tr2Model.scratch;
      const sorted = [];
      for (const mesh of this.meshes)
      {
        if (!mesh.GetDisplay()) continue;
        const bounds = mesh.GetBounds();
        if (bounds)
        {
          vec3.add(vec3_2, bounds.min, bounds.max);
          vec3.scale(vec3_2, vec3_2, 0.5);
        }
        else
        {
          // Carbon's uninitialized AABB has opposing FLT_MAX extrema: center 0.
          vec3.set(vec3_2, 0, 0, 0);
        }
        // Carbon TransformCoord(center, matrix) has the same single-matrix layout.
        vec3.transformMat4(vec3_2, vec3_2, matrix);
        sorted.push({ mesh, distance: vec3.squaredDistance(vec3_2, viewPosition) });
      }
      sorted.sort((a, b) => b.distance - a.distance);
      for (const item of sorted) this.GetBatchesFromMesh(item.mesh, batchType, batches, matrix, data);
    }
    else
    {
      for (const mesh of this.meshes) this.GetBatchesFromMesh(mesh, batchType, batches, matrix, data);
    }
  }

  /**
   * Uses Carbon's integer-zero LOD overload and shared mesh batch construction.
   *
   * @adapted AL allocations are lazy in JavaScript, so the shared geometry owner
   *   realizes the selected LOD here before applying the native allocation gate.
   *   Carbon declaration: Tr2Model::GetBatchesFromMesh (trinity/trinity/Tr2Model.h:63).
   * @carbon
   */
  GetBatchesFromMesh(mesh, batchType, batches, matrix, data)
  {
    if (!mesh.GetDisplay()) return;
    const areas = mesh.GetAreas(batchType);
    if (!areas) return;
    const geometry = mesh.GetGeometryResource();
    if (!geometry || !geometry.IsGood()) return;
    // Native literal 0 selects the int lodIndex overload, not float screenSize.
    const lod = geometry.GetMeshLod__LodIndex(mesh.GetMeshIndex(), 0);
    if (!lod || !CreateLodAllocations(geometry, mesh.GetMeshIndex(), lod, Tr2RenderContext_GetMainThreadRenderContext())) return;
    for (const area of areas)
    {
      if (!area.GetDisplay() || !area.GetMaterialInterface()) continue;
      const batch = mesh.CreateGeometryBatch(geometry, area, data, false, lod);
      if (batch) batches.Commit(batch);
    }
  }

}

