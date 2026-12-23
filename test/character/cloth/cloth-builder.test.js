// CjsCharacterClothBuilder on shipped garments: the two female pencil skirts, read through tools-core.
import test from "node:test";
import assert from "node:assert/strict";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import { CjsGr2Format } from "../../../npm/dist/resource/formats/gr2/index.js";
import { CjsCharacterClothBuilder } from "../../../npm/dist/character/index.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const SKIRTS = [
  "res:/graphics/character/female/paperdoll/bottomouter/skirtmilf01/skirtmilf01.gr2",
  "res:/graphics/character/female/paperdoll/bottomouter/skirtmilf02/skirtmilf02.gr2"
];

/** A bone's bind position in the model's space, composing its local transforms up to the root. */
function BindPosition(bones, name)
{
  const world = mat4.create(), local = mat4.create(), rotation = quat.create();
  for (let i = bones.findIndex(bone => bone.name === name); i !== -1; i = bones[i].parentIndex)
  {
    // Granny leaves out a transform part its flags mark as identity.
    const bone = bones[i], orientation = bone.orientation ?? [ 0, 0, 0, 1 ];
    quat.set(rotation, orientation[0], orientation[1], orientation[2], orientation[3]);
    mat4.fromRotationTranslation(local, rotation, bone.position ?? [ 0, 0, 0 ]);
    mat4.multiply(world, local, world);
  }
  return [ world[12], world[13], world[14] ];
}

/** The skirt's cloth mesh and its skeleton's Hips, as the builder takes them. */
async function Skirt(path)
{
  const json = CjsGr2Format.read(CjsGr2Format.readRaw(await resources.Read(path)), { emit: "json" });
  const mesh = json.meshes.find(candidate => /^Skirt/.test(candidate.name));
  return {
    positions: mesh.vertex.position,
    boneNames: mesh.boneBindings.map(binding => binding.name),
    boneIndices: mesh.vertex.blendIndice,
    boneWeights: mesh.vertex.blendWeight,
    axis: BindPosition(json.models[0].skeleton.bones, "Hips")
  };
}

for (const path of SKIRTS)
{
  test(`the builder grids, links, colours and weights ${path.split("/").pop()}`, { skip: resources.skip }, async () =>
  {
    const source = await Skirt(path);
    const document = CjsCharacterClothBuilder.build(source);
    const { columns, rows } = document;
    const particles = columns * rows;

    assert.equal(document.type, "carbonenginejs.cloth");
    assert.equal(particles, 288);
    assert.equal(document.positions.length, 3 * particles);
    assert.equal(document.rest.length, 1608, "stretch, shear and bend links of a 24 by 12 grid wrapping around");
    assert.equal(document.helpers.length, 60);
    assert.equal(document.vertexCount, source.positions.length / 3);

    // The grid runs from the mesh's lowest point at the hem to its highest at the waist.
    let low = Infinity, high = -Infinity;
    for (let i = 1; i < source.positions.length; i += 3) { low = Math.min(low, source.positions[i]); high = Math.max(high, source.positions[i]); }
    assert.equal(document.positions[1], low);
    assert.ok(Math.abs(document.positions[3 * (particles - 1) + 1] - high) < 1e-6);

    // No two links of a colour share a particle.
    for (let colour = 0; colour + 1 < document.colours.length; colour++)
    {
      const seen = new Set();
      for (let link = document.colours[colour]; link < document.colours[colour + 1]; link++)
      {
        const a = document.links[2 * link], b = document.links[2 * link + 1];
        assert.ok(!seen.has(a) && !seen.has(b), `colour ${colour} shares a particle at link ${link}`);
        seen.add(a);
        seen.add(b);
      }
    }
    assert.equal(document.colours[document.colours.length - 1], document.rest.length);

    // Every cloth vertex is weighted to at most four helpers, its weights summing to 1.
    for (let v = 0; v < document.vertexCount; v++)
    {
      let sum = 0;
      for (let c = 0; c < 4; c++)
      {
        const weight = document.helperWeights[4 * v + c];
        assert.ok(weight >= 0 && document.helperIndices[4 * v + c] < 60);
        sum += weight;
      }
      assert.ok(Math.abs(sum - 1) < 1e-9, `vertex ${v} sums to ${sum}`);
    }

    // Each particle's skin sums to 1 over bones the mesh binds; the waist rows are pinned, the hem free.
    for (let i = 0; i < particles; i++)
    {
      const sum = [ 0, 1, 2, 3 ].reduce((s, c) => s + document.skinWeights[4 * i + c], 0);
      assert.ok(Math.abs(sum - 1) < 1e-9);
    }
    assert.ok(document.skinBones.every(name => source.boneNames.includes(name)));
    assert.equal(document.pins[particles - 1], 1);
    assert.equal(document.pins[0], 0);
    assert.equal(document.tether[particles - 1], 0, "the waist has no tether");
    assert.ok(document.tether[0] > high - low - 1e-6, "the hem's tether is at least the skirt's height");
  });
}
