/**
 * Normalize a native CMF graph into the published plain shape: each mesh
 * carries its first LOD's vertex and index data, and absent optional nodes get
 * their empty defaults.
 *
 * @param {import("../helpers.js").CmfGraph} root Native CMF graph.
 * @returns {object} The normalized CMF root.
 */
export function normalizeCmfGraph(root)
{
    const fields = {
        ...root,
        metadata: root.metadata ? normalizeMetadata(root.metadata) : null,
        meshes: (root.meshes ?? []).map((mesh) => normalizeMesh(mesh)),
        skeletons: (root.skeletons ?? []).map((skeleton) => normalizeSkeleton(skeleton)),
        animations: (root.animations ?? []).map((animation) => normalizeAnimation(animation))
    };

    if (Array.isArray(root.sections))
    {
        fields.sections = root.sections.slice();
    }

    return fields;
}

/**
 * Copies the metadata node and its entry list.
 *
 * @param {import("../helpers.js").CmfMetadata} metadata Metadata.
 * @returns {object} The metadata copy.
 */
function normalizeMetadata(metadata)
{
    return {
        ...metadata,
        entries: (metadata.entries ?? []).slice()
    };
}

/**
 * Normalizes a mesh and its child nodes, lifting the first LOD's vertex and index data.
 *
 * @param {import("../helpers.js").CmfMesh} mesh Mesh.
 * @returns {object} The normalized mesh.
 */
function normalizeMesh(mesh)
{
    const
        morphTargets = mesh.morphTargets ?? { decl: [], targets: [] },
        lods = (mesh.lods ?? []).map((lod) => normalizeLod(lod)),
        indices = Array.isArray(lods[0]?.indices)
            ? lods[0].indices
            : (mesh.indices ?? []).slice(),
        vertex = lods[0]?.vertex ?? mesh.vertex;

    return {
        ...mesh,
        vertex,
        indices,
        decl: (mesh.decl ?? []).slice(),
        lods,
        areas: (mesh.areas ?? []).slice(),
        boneBindings: (mesh.boneBindings ?? []).slice(),
        morphTargets: {
            ...morphTargets,
            decl: (morphTargets.decl ?? []).slice(),
            targets: (morphTargets.targets ?? []).slice()
        },
        audioOcclusionMesh: mesh.audioOcclusionMesh ?? {
            vertices: [],
            indices: [],
            bounds: { min: [ 0, 0, 0 ], max: [ 0, 0, 0 ] }
        }
    };
}

/**
 * Copies a mesh LOD and its area, morph-target and index lists.
 *
 * @param {import("../helpers.js").CmfMeshLod} lod LOD.
 * @returns {object} The LOD copy.
 */
function normalizeLod(lod)
{
    const fields = {
        ...lod,
        areas: (lod.areas ?? []).slice(),
        morphTargets: (lod.morphTargets ?? []).slice()
    };

    if (Array.isArray(lod.indices))
    {
        fields.indices = lod.indices.slice();
    }

    return fields;
}

/**
 * Copies a skeleton and its bone masks.
 *
 * @param {import("../helpers.js").CmfSkeleton} skeleton Skeleton.
 * @returns {object} The skeleton copy.
 */
function normalizeSkeleton(skeleton)
{
    return {
        ...skeleton,
        boneMasks: (skeleton.boneMasks ?? []).map((mask) => ({
            ...mask,
            weights: (mask.weights ?? []).slice()
        }))
    };
}

/**
 * Copies an animation and its channel and curve lists.
 *
 * @param {import("../helpers.js").CmfAnimation} animation Animation.
 * @returns {object} The animation copy.
 */
function normalizeAnimation(animation)
{
    return {
        ...animation,
        channels: (animation.channels ?? []).slice(),
        curves: (animation.curves ?? []).slice()
    };
}
