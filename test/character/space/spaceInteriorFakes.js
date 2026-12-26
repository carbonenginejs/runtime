// Stand-ins for the space interior tests that run without content: a dynamic with a model of meshes and areas, as
// much of each as CjsEveChildInteriorAvatar asks for, and constant buffers that keep what is uploaded.
import { CjsEveChildInteriorAvatar } from "../../../npm/dist/character/space/CjsEveChildInteriorAvatar.js";
import { Tr2RenderBatch } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";

/**
 * A mesh area. Its effect is good, counts the times it is asked (`asked`) and has a shader that answers its techniques.
 * @param {string} name A label for the assertions.
 * @param {{ techniques?: string[], mapping?: Uint32Array|null }} [options] Its effect's techniques and its joint mapping.
 * @returns {object}
 */
export function Area(name, { techniques = [ "Main" ], mapping = null } = {})
{
    const shader = { GetTechniqueIndex: technique => techniques.indexOf(technique) };
    const effect = {
        asked: 0,
        IsGood()
        {
            effect.asked++;
            return true;
        },
        GetShaderStateInterface: () => shader
    };
    return {
        name,
        techniques,
        GetDisplay: () => true,
        GetMaterialInterface: () => effect,
        GetJointCount: () => mapping === null ? 0 : mapping.length,
        GetJointMappingAnimRig: () => mapping
    };
}

/**
 * A mesh with ready geometry, holding areas by TriBatchType. Its batches carry their per-object data as `objectData`;
 * their shaders carry their area's name as `label` and whether they reverse their winding as `reverseWinding`, which
 * the accumulator's copy keeps.
 * @param {Object<string, object[]>} lists Areas by TriBatchType.
 * @returns {object}
 */
export function Mesh(lists)
{
    const geometry = { IsGood: () => true, GetMeshCount: () => 1, GetMeshLod__LodIndex: () => ({ allocationsValid: true }) };
    return {
        GetDisplay: () => true,
        GetAreas: batchType => lists[batchType] ?? null,
        GetGeometryResource: () => geometry,
        GetMeshIndex: () => 0,
        CreateGeometryBatch: (_geometry, area, data, reverseWinding) =>
        {
            const batch = new Tr2RenderBatch();
            batch.shader = { label: area.name, reverseWinding, GetTechniqueIndex: technique => area.techniques.indexOf(technique) };
            batch.objectData = data;
            return batch;
        }
    };
}

/**
 * A displayed dynamic showing a skinned model of the given meshes. Its palette and skinning transform are the objects
 * passed, so a test can rewrite them in place, as the animator does.
 * @param {object[]} meshes The model's meshes.
 * @param {{ palette?: Float32Array, transform?: mat4 }} [options] Its palette and skinning transform.
 * @returns {object}
 */
export function Dynamic(meshes, { palette = new Float32Array(12), transform = mat4.create() } = {})
{
    const dynamic = {
        palette,
        transform,
        depthOffset: 0,
        visualModel: { GetMeshes: () => meshes, GetSkeleton: () => ({}) },
        DoDisplay: () => true,
        GetLocalBoundingBox(min, max)
        {
            min.set([ -1, -1, -1 ]);
            max.set([ 1, 1, 1 ]);
            return true;
        },
        // Its world box, in its holder's space: a 2 m cube about the origin.
        GetWorldBoundingBox(min, max)
        {
            min.set([ -1, -1, -1 ]);
            max.set([ 1, 1, 1 ]);
            return true;
        },
        // Its probe point, the centre of its box, and the SH matrices its interior's probe blend writes.
        GetShProbePosition(position)
        {
            position.set([ 0, 0, 0 ]);
            return true;
        },
        shMatrices: [ new Float32Array(16), new Float32Array(16), new Float32Array(16) ],
        GetRedLightProbeMatrix: () => dynamic.shMatrices[0],
        GetGreenLightProbeMatrix: () => dynamic.shMatrices[1],
        GetBlueLightProbeMatrix: () => dynamic.shMatrices[2],
        GetSkinningTransform: () => dynamic.transform,
        GetSkinningMatrices: () => dynamic.palette,
        HasTransparentBatches: () => true,
        GetID: () => dynamic,
        // No garments; it enters and leaves its interior's cloth scene at once.
        clothMeshes: [],
        lod: { IsSimulatingCloth: () => true },
        AddToScene: () => true,
        RemoveFromScene() {}
    };
    return dynamic;
}

/**
 * Per-object constant buffers that keep the floats last uploaded, and a render context that records each binding.
 * @returns {{ buffers: object[], context: object, bound: Array<[number, number]>, floats: (stage: number) => Float32Array }}
 */
export function Buffers()
{
    const Buffer = () =>
    {
        let bytes = null;
        return {
            IsValid: () => bytes !== null,
            GetSize: () => bytes === null ? 0 : bytes.byteLength,
            Create__Size(size) { bytes = new Uint8Array(size); return 0; },
            Lock: () => ({ result: 0, data: bytes }),
            Unlock() {},
            Floats: () => new Float32Array(bytes.buffer, 0, bytes.byteLength / 4)
        };
    };
    const buffers = [ Buffer(), Buffer() ], bound = [];
    const context = { SetConstants: (_buffer, stage, register) => bound.push([ stage, register ]) };
    return { buffers, context, bound, floats: stage => buffers[stage].Floats() };
}

/**
 * Twelve floats per joint, joint `j` holding `base + j * 12 + k` at float `k`, so each copy is traceable.
 * @param {number} joints The joint count.
 * @param {number} base The first value.
 * @returns {Float32Array}
 */
export function Palette(joints, base)
{
    return Float32Array.from({ length: joints * 12 }, (_, i) => base + i);
}

/**
 * Adds a character to an interior as a host does: a `CjsEveChildInteriorAvatar` holding the dynamic, added to the
 * interior's effect children.
 * @param {CjsSpaceInterior} interior The interior.
 * @param {object} dynamic The dynamic.
 * @returns {CjsEveChildInteriorAvatar} The character.
 */
export function AddAvatar(interior, dynamic)
{
    const character = new CjsEveChildInteriorAvatar();
    character.dynamic = dynamic;
    interior.AddToEffectChildrenList(character);
    return character;
}

/**
 * Removes the character holding a dynamic from an interior, as a host does.
 * @param {CjsSpaceInterior} interior The interior.
 * @param {object} dynamic The dynamic.
 * @returns {CjsEveChildInteriorAvatar} The character removed.
 */
export function RemoveAvatar(interior, dynamic)
{
    const character = interior._characters.find(value => value.dynamic === dynamic);
    interior.RemoveFromEffectChildrenList(character);
    return character;
}
