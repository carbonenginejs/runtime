// Source: trinity/trinity/Utilities/BVH.h
// Source: trinity/trinity/Utilities/BVH.cpp
import { meta } from "#schema";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { ITr2DebugRenderer2 } from "../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../blue/interfaces/Tr2DebugColor.js";
import { IntersectTriXM } from "./geometryUtils.js";


/** BVH_MAX_NODE_SIZE (BVH.h:14): the most triangles a leaf holds. */
const BVH_MAX_NODE_SIZE = 4;

/** INVALID_AREA_OFFSET (BVH.cpp:296): the area offset of a mesh that is not a triangle list. */
const INVALID_AREA_OFFSET = 0xffffffff;

/** std::numeric_limits<float>::max(), the clamp on the inverse ray direction (BVH.cpp:207-210). */
const FLT_MAX = 3.4028234663852886e38;

/** Visualize's colours (BVH.cpp:497, :501): red for a leaf, white for an inner node. */
const LEAF_COLOR = Tr2DebugColor.create__Color(vec4.fromValues(1, 0, 0, 1));
const NODE_COLOR = Tr2DebugColor.create__Color(vec4.fromValues(1, 1, 1, 1));

/** Scratch: createNodes' node extent, then intersection's inverse ray direction. */
const vec3_0 = vec3.create();

/**
 * @typedef {object} BVHNode A tree node. Carbon: BVH::Node (BVH.h:16-36).
 * @property {vec3} boundsMin The node's lower corner.
 * @property {number} firstChildIndex An inner node's left child (the right child follows it), or a leaf's first
 *   triangle.
 * @property {number} numObj Two for an inner node; a leaf's triangle count.
 * @property {boolean} leaf Whether the node holds triangles.
 * @property {vec3} boundsMax The node's upper corner.
 */

/**
 * @typedef {object} BVHTriangle A triangle as the tree stores it. Carbon: BVH::Triangle (BVH.h:38-58).
 * @property {vec3} vertex0 The first vertex.
 * @property {number} element The triangle's index in the LOD's index buffer.
 * @property {vec3} edge1 The second vertex less the first.
 * @property {vec3} edge2 The third vertex less the first.
 */

/**
 * @typedef {object} BVHTree One area's tree. Carbon: BVH::Tree (BVH.h:66-70).
 * @property {BVHTriangle[]} triangles The area's triangles, in leaf order.
 * @property {BVHNode[]} nodes The nodes; the root is the first.
 */

/**
 * @typedef {object} BVHIntersectedNode A node a traversal still has to visit. Carbon: BVH::IntersectedNode
 *   (BVH.h:72-76).
 * @property {BVHNode} node The node.
 * @property {number} distance Where the ray enters its bounds.
 */

/**
 * @typedef {object} BVHRayHit A query's answer. Carbon: BVH::RayHit (BVH.h:78-85).
 * @property {number} meshIndex The mesh hit.
 * @property {number} primitive The triangle hit, as its index in the LOD's index buffer.
 * @property {number} u The hit's first barycentric.
 * @property {number} v The hit's second barycentric.
 * @property {number} distance The hit's distance, in ray direction lengths.
 */

/**
 * @typedef {object} BVHRay A ray. Carbon: CcpMath::Ray (math/include/Ray.h:10-17).
 * @property {vec3} origin The ray origin.
 * @property {vec3} direction The ray direction; its length is the unit of every distance.
 */

/**
 * A bounding-volume hierarchy over one LOD of each mesh of a CMF file, with one tree per area, answering ray
 * queries on the CPU. Tr2RaycastGeometryRes builds one when it loads.
 *
 * Carbon: BVH::BoundingVolumeHierarchy (trinity/trinity/Utilities/BVH.h:87-131)
 * Carbon: BVH::BoundingVolumeHierarchy (trinity/trinity/Utilities/BVH.cpp:298-509)
 *
 * The content is the CMF data CjsCmfFormat reads, in place of Carbon's Tr2CmfContents; its decoded channels and
 * index groups stand for Carbon's buffer streams. Nodes and triangles are plain records holding float32 vectors,
 * where Carbon packs them into 32- and 48-byte structs for SIMD loads. The namespace's free functions are statics.
 *
 * No own teardown hook: Carbon's class declares no destructor; its members are GC-owned here.
 *
 * @carbon
 */
@meta.define("BoundingVolumeHierarchy")
export class BoundingVolumeHierarchy
{
  /** @carbon */
  _content = null;

  /** @carbon */
  _lodIndices = [];

  /** @carbon */
  _areaTrees = [];

  /** @carbon */
  _areaOffsets = [];

  /**
   * Carbon BoundingVolumeHierarchy::IntersectArea (BVH.cpp:328-347): the nearest hit on one area of one mesh.
   *
   * @implemented
   * @param {BVHIntersectedNode[]} stack The traversal stack, which the caller owns.
   * @param {BVHRay} ray The ray.
   * @param {number} rayLength The farthest distance that counts.
   * @param {number} meshIndex The mesh.
   * @param {number} areaIndex The area of that mesh.
   * @param {BVHRayHit} result Receives the hit.
   * @returns {boolean} Whether the ray hit.
   * @carbon
   */
  IntersectArea(stack, ray, rayLength, meshIndex, areaIndex, result)
  {
    const areasOffset = this._areaOffsets[meshIndex];
    if (areasOffset === INVALID_AREA_OFFSET)
    {
      return false;
    }

    const hit = BoundingVolumeHierarchy.intersection(this._areaTrees[areasOffset + areaIndex], stack, ray, rayLength, result);
    if (hit)
    {
      result.meshIndex = meshIndex;
    }
    return hit;
  }

  /**
   * Carbon BoundingVolumeHierarchy::IntersectMesh (BVH.cpp:349-375): the nearest hit on any area of one mesh; each
   * hit shortens the ray for the areas after it.
   *
   * @implemented
   * @param {BVHIntersectedNode[]} stack The traversal stack, which the caller owns.
   * @param {BVHRay} ray The ray.
   * @param {number} rayLength The farthest distance that counts.
   * @param {number} meshIndex The mesh.
   * @param {BVHRayHit} result Receives the hit.
   * @returns {boolean} Whether the ray hit.
   * @carbon
   */
  IntersectMesh(stack, ray, rayLength, meshIndex, result)
  {
    const areasOffset = this._areaOffsets[meshIndex];
    if (areasOffset === INVALID_AREA_OFFSET)
    {
      return false;
    }

    let hit = false;
    const areaCount = this._content.meshes[meshIndex].areas.length;
    for (let areaIndex = 0; areaIndex < areaCount; areaIndex++)
    {
      const tree = this._areaTrees[areasOffset + areaIndex];
      if (BoundingVolumeHierarchy.intersection(tree, stack, ray, rayLength, result))
      {
        rayLength = result.distance;
        result.meshIndex = meshIndex;
        hit = true;
      }
    }

    return hit;
  }

  /**
   * Carbon BoundingVolumeHierarchy::IntersectAll (BVH.cpp:377-405): the nearest hit on any area of any triangle-list
   * mesh.
   *
   * @implemented
   * @param {BVHIntersectedNode[]} stack The traversal stack, which the caller owns.
   * @param {BVHRay} ray The ray.
   * @param {number} rayLength The farthest distance that counts.
   * @param {BVHRayHit} result Receives the hit.
   * @returns {boolean} Whether the ray hit.
   * @carbon
   */
  IntersectAll(stack, ray, rayLength, result)
  {
    let hit = false;
    const meshes = this._content.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const areasOffset = this._areaOffsets[i];
      if (areasOffset === INVALID_AREA_OFFSET)
      {
        continue;
      }

      const areaCount = meshes[i].areas.length;
      for (let areaIndex = 0; areaIndex < areaCount; areaIndex++)
      {
        const tree = this._areaTrees[areasOffset + areaIndex];
        if (BoundingVolumeHierarchy.intersection(tree, stack, ray, rayLength, result))
        {
          result.meshIndex = i;
          rayLength = result.distance;
          hit = true;
        }
      }
    }
    return hit;
  }

  /**
   * Carbon BoundingVolumeHierarchy::IntersectAreaAcrossMeshes (BVH.cpp:407-435): the nearest hit on one area index
   * of every triangle-list mesh that has it.
   *
   * @implemented
   * @param {BVHIntersectedNode[]} stack The traversal stack, which the caller owns.
   * @param {BVHRay} ray The ray.
   * @param {number} rayLength The farthest distance that counts.
   * @param {number} areaIndex The area index.
   * @param {BVHRayHit} result Receives the hit.
   * @returns {boolean} Whether the ray hit.
   * @carbon
   */
  IntersectAreaAcrossMeshes(stack, ray, rayLength, areaIndex, result)
  {
    let hit = false;
    const meshes = this._content.meshes;
    for (let i = 0; i < meshes.length; i++)
    {
      const areasOffset = this._areaOffsets[i];
      if (areasOffset === INVALID_AREA_OFFSET)
      {
        continue;
      }

      if (areaIndex < meshes[i].areas.length)
      {
        const tree = this._areaTrees[areasOffset + areaIndex];
        if (BoundingVolumeHierarchy.intersection(tree, stack, ray, rayLength, result))
        {
          result.meshIndex = i;
          rayLength = result.distance;
          hit = true;
        }
      }
    }
    return hit;
  }

  /**
   * Carbon BoundingVolumeHierarchy::GetIndices (BVH.cpp:437-445): the index buffer of the mesh's chosen LOD.
   *
   * @adapted a new array rebuilt from the reader's per-area index groups, each at its first element, stands for
   *   Carbon's stream over the index section; a LOD without areas has one group and no first element, which places
   *   it at the start.
   * @param {number} meshIndex The mesh.
   * @returns {Uint32Array} The indices.
   * @carbon
   */
  GetIndices(meshIndex)
  {
    const mesh = this._content.meshes[meshIndex];
    const lod = mesh.lods[this._lodIndices[meshIndex]];
    const indices = new Uint32Array(lod.ib.size / lod.ib.stride); // alloc: the reader keeps no whole index buffer
    for (let i = 0; i < lod.indices.length; i++)
    {
      indices.set(lod.indices[i].faces, lod.indices[i].firstElement * 3);
    }
    return indices;
  }

  /**
   * Carbon BoundingVolumeHierarchy::GetPositions (BVH.cpp:447-457): each vertex's Position element as a Vector3,
   * from the mesh's chosen LOD.
   *
   * @adapted a new array of three floats per vertex, read from the reader's decoded channel, stands for Carbon's
   *   converting stream over the vertex section.
   * @param {number} meshIndex The mesh.
   * @returns {Float32Array} The positions.
   * @carbon
   */
  GetPositions(meshIndex)
  {
    return this._GetElements(meshIndex, "Position", "position", 3, Float32Array);
  }

  /**
   * Carbon BoundingVolumeHierarchy::GetBones (BVH.cpp:459-473): each vertex's BoneIndices element as four integers,
   * from the mesh's chosen LOD, or none when the mesh has no such element.
   *
   * @adapted a new array of four integers per vertex, read from the reader's decoded channel, stands for Carbon's
   *   converting stream; null stands for the empty std::optional.
   * @param {number} meshIndex The mesh.
   * @returns {Uint32Array|null} The bone indices, or null.
   * @carbon
   */
  GetBones(meshIndex)
  {
    return this._GetElements(meshIndex, "BoneIndices", "blendIndice", 4, Uint32Array);
  }

  /**
   * Carbon BoundingVolumeHierarchy::GetColors (BVH.cpp:475-489): each vertex's Color element as a Vector4, from the
   * mesh's chosen LOD, or none when the mesh has no such element.
   *
   * @adapted a new array of four floats per vertex, read from the reader's decoded channel, stands for Carbon's
   *   converting stream; null stands for the empty std::optional.
   * @param {number} meshIndex The mesh.
   * @returns {Float32Array|null} The colours, or null.
   * @carbon
   */
  GetColors(meshIndex)
  {
    return this._GetElements(meshIndex, "Color", "color0", 4, Float32Array);
  }

  /**
   * Carbon BoundingVolumeHierarchy::Visualize (BVH.cpp:491-507): every node of every tree as a wireframe box, red for
   * a leaf and white for an inner node.
   *
   * @implemented
   * @param {Tr2DebugObjectReference} owner The object the boxes belong to.
   * @param {mat4} transform The boxes' world transform.
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @carbon
   */
  Visualize(owner, transform, renderer)
  {
    for (let t = 0; t < this._areaTrees.length; t++)
    {
      const nodes = this._areaTrees[t].nodes;
      for (let n = 0; n < nodes.length; n++)
      {
        const node = nodes[n];
        renderer.DrawBox__Transform(owner, transform, node.boundsMin, node.boundsMax,
          ITr2DebugRenderer2.Effect.Wireframe, node.leaf ? LEAF_COLOR : NODE_COLOR);
      }
    }
  }

  /**
   * One vertex element of the mesh's chosen LOD, usage index 0, read from the reader's decoded channel into
   * `width` components per vertex, as Carbon's DeclTypeConverter does (mesh/include/cmf/converters.h:191-302): the
   * element's first components, and zero for any it lacks. Shared by GetPositions, GetBones and GetColors.
   *
   * @param {number} meshIndex The mesh.
   * @param {string} usage The CMF usage name.
   * @param {string} channel The reader's channel name for that usage at index 0.
   * @param {number} width Components per vertex in the answer.
   * @param {Float32ArrayConstructor|Uint32ArrayConstructor} ArrayType The answer's array type.
   * @returns {Float32Array|Uint32Array|null} The values, or null when the mesh has no such element.
   */
  _GetElements(meshIndex, usage, channel, width, ArrayType)
  {
    const mesh = this._content.meshes[meshIndex];
    const lod = mesh.lods[this._lodIndices[meshIndex]];
    const element = mesh.decl.find(item => item.usage === usage && item.usageIndex === 0);
    if (element === undefined)
    {
      return null;
    }

    const count = lod.vb.size / lod.vb.stride;
    const components = Math.min(element.elementCount, width);
    const source = lod.vertex[channel];
    const values = new ArrayType(count * width); // alloc: the reader keeps no vertex section
    for (let vertex = 0; vertex < count; vertex++)
    {
      for (let component = 0; component < components; component++)
      {
        values[vertex * width + component] = source[vertex * element.elementCount + component];
      }
    }
    return values;
  }

  /**
   * Carbon BoundingVolumeHierarchy::BoundingVolumeHierarchy( Tr2CmfContents&&, const std::vector<int32_t>& )
   * (BVH.cpp:298-326): one tree per area of the chosen LOD of each triangle-list mesh. A mesh of any other topology
   * gets INVALID_AREA_OFFSET and no trees.
   *
   * Quirk (BVH.cpp:311-319): the offsets advance by the mesh's area count while the trees are built from its LOD's
   * areas, so the two counts must agree.
   *
   * @implemented
   * @param {object} content The CMF data CjsCmfFormat reads.
   * @param {number[]} lodIndices One LOD index per mesh.
   * @returns {BoundingVolumeHierarchy} The hierarchy.
   * @carbon
   */
  static create__Content(content, lodIndices)
  {
    const bvh = new BoundingVolumeHierarchy();
    bvh._content = content;
    bvh._lodIndices = Array.from(lodIndices);
    let areasOffset = 0;
    for (let i = 0; i < content.meshes.length; i++)
    {
      const mesh = content.meshes[i];

      if (mesh.topology !== "TriangleList")
      {
        bvh._areaOffsets.push(INVALID_AREA_OFFSET);
        continue;
      }
      bvh._areaOffsets.push(areasOffset);
      areasOffset += mesh.areas.length;

      const indices = bvh.GetIndices(i);
      const positions = bvh.GetPositions(i);

      const areas = mesh.lods[lodIndices[i]].areas;
      for (let a = 0; a < areas.length; a++)
      {
        bvh._areaTrees.push(BoundingVolumeHierarchy.createTree(indices, positions, areas[a].firstElement, areas[a].elementCount));
      }
    }
    return bvh;
  }

  /**
   * Carbon BVH::Node::Node (BVH.h:25-34): a node with empty bounds and no children.
   *
   * @implemented
   * @returns {BVHNode} The node.
   * @carbon
   */
  static createNode()
  {
    return {
      boundsMin: vec3.create(), // alloc: one per node, kept by the tree
      firstChildIndex: 0,
      numObj: 0,
      leaf: false,
      boundsMax: vec3.create() // alloc: one per node, kept by the tree
    };
  }

  /**
   * Carbon BVH::FindLargestDimension (BVH.cpp:15-39): the axis with the largest extent; a tie goes to the later
   * axis.
   *
   * @implemented
   * @param {vec3} dimensions The extents.
   * @returns {number} 0, 1 or 2.
   * @carbon
   */
  static findLargestDimension(dimensions)
  {
    if (dimensions[0] > dimensions[1])
    {
      return dimensions[0] > dimensions[2] ? 0 : 2;
    }
    return dimensions[1] > dimensions[2] ? 1 : 2;
  }

  /**
   * Carbon BVH::CreateAABB (BVH.cpp:41-49): the box around a range of primitives, from an empty box.
   *
   * @adapted the box is written into the node's bounds, which Carbon assigns from the box it returns.
   * @param {vec3} outMin Receives the lower corner.
   * @param {vec3} outMax Receives the upper corner.
   * @param {object[]} primitives The primitives.
   * @param {number} from The first primitive.
   * @param {number} to One past the last primitive.
   * @carbon
   */
  static createAABB(outMin, outMax, primitives, from, to)
  {
    vec3.set(outMin, FLT_MAX, FLT_MAX, FLT_MAX);
    vec3.set(outMax, -FLT_MAX, -FLT_MAX, -FLT_MAX);
    for (let i = from; i < to; i++)
    {
      vec3.min(outMin, outMin, primitives[i].aabb.min);
      vec3.max(outMax, outMax, primitives[i].aabb.max);
    }
  }

  /**
   * Carbon BVH::CreateNodes (BVH.cpp:51-103): splits a node holding more than BVH_MAX_NODE_SIZE primitives on its
   * longest axis, at the sum of its bounds compared with each primitive's sum (twice the centres), and recurses
   * into the two children it appends; a node with fewer becomes a leaf over its range. When every primitive falls
   * on one side, the range is split at its middle by that key.
   *
   * @adapted std::partition is MSVC's two-ended swap; a sort of the range stands for std::nth_element, which
   *   gives the same two halves, though their order within each half may differ from MSVC's.
   * @param {object[]} primitives The primitives, reordered in place.
   * @param {BVHNode[]} nodes The tree's nodes.
   * @param {number} leftIndex The node's first primitive.
   * @param {number} rightIndex One past its last primitive.
   * @param {number} nodeIndex The node.
   * @carbon
   */
  static createNodes(primitives, nodes, leftIndex, rightIndex, nodeIndex)
  {
    const node = nodes[nodeIndex];
    if (rightIndex - leftIndex > BVH_MAX_NODE_SIZE)
    {
      const dimension = BoundingVolumeHierarchy.findLargestDimension(vec3.subtract(vec3_0, node.boundsMax, node.boundsMin));

      const target = Math.fround(node.boundsMax[dimension] + node.boundsMin[dimension]);
      let first = leftIndex;
      let last = rightIndex;
      for (;;)
      {
        while (first !== last && Math.fround(primitives[first].aabb.max[dimension] + primitives[first].aabb.min[dimension]) < target)
        {
          first++;
        }
        if (first === last) break;
        do
        {
          last--;
        }
        while (first !== last && !(Math.fround(primitives[last].aabb.max[dimension] + primitives[last].aabb.min[dimension]) < target));
        if (first === last) break;
        const swap = primitives[first];
        primitives[first] = primitives[last];
        primitives[last] = swap;
        first++;
      }

      let split = first;
      if (split <= leftIndex || split >= rightIndex)
      {
        split = (rightIndex + leftIndex) >> 1;
        const range = primitives.slice(leftIndex, rightIndex);
        range.sort((a, b) => Math.fround(a.aabb.max[dimension] + a.aabb.min[dimension]) - Math.fround(b.aabb.max[dimension] + b.aabb.min[dimension]));
        for (let i = 0; i < range.length; i++)
        {
          primitives[leftIndex + i] = range[i];
        }
      }

      node.firstChildIndex = nodes.length;
      node.numObj = 2;
      node.leaf = false;
      const leftChild = BoundingVolumeHierarchy.createNode();
      BoundingVolumeHierarchy.createAABB(leftChild.boundsMin, leftChild.boundsMax, primitives, leftIndex, split);
      const rightChild = BoundingVolumeHierarchy.createNode();
      BoundingVolumeHierarchy.createAABB(rightChild.boundsMin, rightChild.boundsMax, primitives, split, rightIndex);
      nodes.push(leftChild, rightChild);
      const leftChildIndex = nodes.length - 2;
      const rightChildIndex = nodes.length - 1;
      BoundingVolumeHierarchy.createNodes(primitives, nodes, leftIndex, split, leftChildIndex);
      BoundingVolumeHierarchy.createNodes(primitives, nodes, split, rightIndex, rightChildIndex);
    }
    else
    {
      node.firstChildIndex = leftIndex;
      node.numObj = rightIndex - leftIndex;
      node.leaf = true;
    }
  }

  /**
   * Carbon BVH::CreateTree (BVH.cpp:105-170): the tree over the triangles `firstElement` to `firstElement +
   * elementCount`; each triangle is bounded, the nodes are built, and the triangles are stored in the order the
   * build left them, as a vertex and two edges. No triangles give an empty tree.
   *
   * @implemented
   * @param {ArrayLike<number>} indices The LOD's index buffer.
   * @param {ArrayLike<number>} positions Three floats per vertex.
   * @param {number} firstElement The area's first triangle.
   * @param {number} elementCount The area's triangle count.
   * @returns {BVHTree} The tree.
   * @carbon
   */
  static createTree(indices, positions, firstElement, elementCount)
  {
    const tree = { triangles: [], nodes: [] };

    if (elementCount === 0)
    {
      return tree;
    }

    const primitives = [];
    for (let i = firstElement; i < firstElement + elementCount; i++)
    {
      const index0 = indices[i * 3] * 3;
      const index1 = indices[i * 3 + 1] * 3;
      const index2 = indices[i * 3 + 2] * 3;
      const aabb = { min: vec3.create(), max: vec3.create() }; // alloc: one box per triangle, for the build
      for (let k = 0; k < 3; k++)
      {
        aabb.min[k] = Math.min(positions[index0 + k], positions[index1 + k], positions[index2 + k]);
        aabb.max[k] = Math.max(positions[index0 + k], positions[index1 + k], positions[index2 + k]);
      }
      primitives.push({ element: i, aabb });
    }

    const root = BoundingVolumeHierarchy.createNode();
    BoundingVolumeHierarchy.createAABB(root.boundsMin, root.boundsMax, primitives, 0, primitives.length);
    tree.nodes.push(root);
    BoundingVolumeHierarchy.createNodes(primitives, tree.nodes, 0, elementCount, 0);

    for (let i = 0; i < primitives.length; i++)
    {
      const element = primitives[i].element;
      const index0 = indices[element * 3] * 3;
      const index1 = indices[element * 3 + 1] * 3;
      const index2 = indices[element * 3 + 2] * 3;
      const vertex0 = vec3.fromValues(positions[index0], positions[index0 + 1], positions[index0 + 2]); // alloc: kept by the tree
      const edge1 = vec3.fromValues(positions[index1], positions[index1 + 1], positions[index1 + 2]); // alloc: kept by the tree
      const edge2 = vec3.fromValues(positions[index2], positions[index2 + 1], positions[index2 + 2]); // alloc: kept by the tree
      tree.triangles.push({
        vertex0,
        element,
        edge1: vec3.subtract(edge1, edge1, vertex0),
        edge2: vec3.subtract(edge2, edge2, vertex0)
      });
    }

    return tree;
  }

  /**
   * Carbon BVH::Intersects (BVH.cpp:172-190): the slab test of a ray against a node's bounds. The ray enters at the
   * largest of the per-axis near distances, which is negative when the origin is inside.
   *
   * @adapted returns the entry distance, or null for a miss, as JavaScript has no reference parameters; each step
   *   is rounded to float32 as Carbon's SIMD arithmetic is.
   * @param {vec3} origin The ray origin.
   * @param {vec3} invRayDir The reciprocal of the ray direction, clamped to the float range.
   * @param {BVHNode} node The node.
   * @returns {number|null} The entry distance, or null.
   * @carbon
   */
  static intersects(origin, invRayDir, node)
  {
    const f = Math.fround;
    const minA = node.boundsMin;
    const maxA = node.boundsMax;

    const t0x = f(f(minA[0] - origin[0]) * invRayDir[0]);
    const t0y = f(f(minA[1] - origin[1]) * invRayDir[1]);
    const t0z = f(f(minA[2] - origin[2]) * invRayDir[2]);
    const t1x = f(f(maxA[0] - origin[0]) * invRayDir[0]);
    const t1y = f(f(maxA[1] - origin[1]) * invRayDir[1]);
    const t1z = f(f(maxA[2] - origin[2]) * invRayDir[2]);

    const minT = Math.max(Math.min(t0x, t1x), Math.max(Math.min(t0y, t1y), Math.min(t0z, t1z)));
    const maxT = Math.min(Math.max(t0x, t1x), Math.min(Math.max(t0y, t1y), Math.max(t0z, t1z)));

    return maxT > 0 && maxT >= minT ? minT : null;
  }

  /**
   * Carbon BVH::Intersection (BVH.cpp:192-294): the nearest triangle of a tree the ray hits within `rayLength`. The
   * walk descends into the nearer child of each pair, keeps the farther one on the stack, shortens the ray at each
   * hit and drops stacked nodes that start beyond it.
   *
   * @adapted the hit's primitive, barycentrics and distance are written into `result`, as JavaScript has no
   *   reference parameters; they are written only on a hit, as Carbon's are.
   * @param {BVHTree} tree The tree.
   * @param {BVHIntersectedNode[]} stack The traversal stack, which the caller owns.
   * @param {BVHRay} ray The ray.
   * @param {number} rayLength The farthest distance that counts.
   * @param {BVHRayHit} result Receives the hit's primitive, u, v and distance.
   * @returns {boolean} Whether the ray hit.
   * @carbon
   */
  static intersection(tree, stack, ray, rayLength, result)
  {
    if (tree.nodes.length === 0)
    {
      return false;
    }

    const rayOrigin = ray.origin;
    const rayDir = ray.direction;
    const invRayDir = vec3_0;
    for (let k = 0; k < 3; k++)
    {
      invRayDir[k] = Math.min(Math.max(Math.fround(1 / rayDir[k]), -FLT_MAX), FLT_MAX);
    }

    const rootDistance = BoundingVolumeHierarchy.intersects(rayOrigin, invRayDir, tree.nodes[0]);
    if (rootDistance === null || rayLength < rootDistance)
    {
      return false;
    }

    stack.length = 0;
    let hit = false;
    let currentNode = tree.nodes[0];
    while (true)
    {
      if (!currentNode.leaf)
      {
        const leftChild = tree.nodes[currentNode.firstChildIndex];
        const rightChild = tree.nodes[currentNode.firstChildIndex + 1];
        const leftDistance = BoundingVolumeHierarchy.intersects(rayOrigin, invRayDir, leftChild);
        const rightDistance = BoundingVolumeHierarchy.intersects(rayOrigin, invRayDir, rightChild);
        const hitLeft = leftDistance !== null && leftDistance <= rayLength;
        const hitRight = rightDistance !== null && rightDistance <= rayLength;
        if (hitLeft && hitRight)
        {
          if (leftDistance < rightDistance)
          {
            stack.push({ node: rightChild, distance: rightDistance });
            currentNode = leftChild;
          }
          else
          {
            stack.push({ node: leftChild, distance: leftDistance });
            currentNode = rightChild;
          }
          continue;
        }
        else if (hitLeft)
        {
          currentNode = leftChild;
          continue;
        }
        else if (hitRight)
        {
          currentNode = rightChild;
          continue;
        }
      }
      else
      {
        for (let i = currentNode.firstChildIndex; i < currentNode.firstChildIndex + currentNode.numObj; i++)
        {
          const triangle = tree.triangles[i];
          const triangleHit = IntersectTriXM(triangle.vertex0, triangle.edge1, triangle.edge2, rayOrigin, rayDir);
          if (triangleHit !== null && triangleHit.dist < rayLength)
          {
            result.distance = rayLength = triangleHit.dist;
            result.u = triangleHit.u;
            result.v = triangleHit.v;
            result.primitive = triangle.element;
            hit = true;
          }
        }
      }
      while (stack.length > 0 && stack[stack.length - 1].distance > rayLength)
      {
        stack.pop();
      }
      if (stack.length > 0)
      {
        currentNode = stack.pop().node;
      }
      else
      {
        break;
      }
    }

    return hit;
  }
}
