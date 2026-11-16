import assert from "node:assert/strict";
import test from "node:test";

import { normalizeCmfGraph } from "../../../../../src/resource/formats/cmf/core/utils/normalize.js";

test("normalizes the complete native CMF graph as plain data", () =>
{
    const graph = {
        version: 1,
        sections: [ { type: "Data" } ],
        metadata: { entries: [ { key: "source", value: "fixture" } ] },
        meshes: [ {
            name: "mesh",
            decl: [ { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 } ],
            lods: [ {
                areas: [ { firstElement: 0, elementCount: 1 } ],
                morphTargets: [ { vertex: { position: [ 0, 0, 0 ] } } ],
                vertex: { position: [ 0, 0, 0 ] },
                indices: [ { name: "area", bytesPerIndex: 2, faces: [ 0, 0, 0 ] } ]
            } ],
            areas: [ { name: "area" } ],
            boneBindings: [ { name: "root" } ],
            morphTargets: {
                decl: [ { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 } ],
                targets: [ { name: "Smile" } ]
            },
            audioOcclusionMesh: { vertices: [], indices: [], bounds: { min: [ 0, 0, 0 ], max: [ 0, 0, 0 ] } },
            vertex: { position: [ 0, 0, 0 ] },
            indices: [ { name: "area", bytesPerIndex: 2, faces: [ 0, 0, 0 ] } ]
        } ],
        skeletons: [ {
            bones: [ "root" ],
            boneMasks: [ { name: "mask", weights: [ { index: 0, weight: 1 } ] } ]
        } ],
        animations: [ {
            channels: [ { target: "root", targetType: "BonePosition", curveIndex: 0 } ],
            curves: [ { valueDimension: 3, knotCount: 1 } ]
        } ]
    };

    const result = normalizeCmfGraph(graph);

    assert.equal(Object.getPrototypeOf(result), Object.prototype);
    assert.equal(result.sections[0].type, "Data");
    assert.equal(result.metadata.entries[0].value, "fixture");
    assert.equal(result.meshes[0].decl[0].usage, "Position");
    assert.equal(result.meshes[0].lods[0].areas[0].elementCount, 1);
    assert.deepEqual(result.meshes[0].lods[0].morphTargets[0].vertex.position, [ 0, 0, 0 ]);
    assert.equal(result.meshes[0].indices, result.meshes[0].lods[0].indices);
    assert.equal(result.meshes[0].vertex, result.meshes[0].lods[0].vertex);
    assert.equal(result.meshes[0].morphTargets.targets[0].name, "Smile");
    assert.equal(result.skeletons[0].boneMasks[0].weights[0].weight, 1);
    assert.equal(result.animations[0].channels[0].targetType, "BonePosition");
    assert.equal(result.animations[0].curves[0].knotCount, 1);
});
