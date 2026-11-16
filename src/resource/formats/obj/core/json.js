/**
 * JSON output helpers for the shared CarbonEngineJS mesh schema.
 */

/**
 * Build the published shared JSON graph from the parsed one.
 *
 * @param {object} root Plain JSON graph.
 * @returns {object} The shared JSON graph.
 */
export function buildJson(root)
{
    return {
        grannyFileFormatRevision: root.grannyFileFormatRevision,
        grannyFileSource: root.grannyFileSource,
        meshes: root.meshes.map(mesh => ({
            name: mesh.name,
            morphTargets: mesh.morphTargets,
            minBounds: mesh.minBounds,
            maxBounds: mesh.maxBounds,
            boneBindings: mesh.boneBindings,
            vertex: mesh.vertex,
            indices: mesh.indices.map(group => ({
                name: group.name,
                bytesPerIndex: group.bytesPerIndex,
                faces: group.faces
            }))
        })),
        models: root.models,
        animations: root.animations
    };
}
