// CjsCharacterClothBuilder on shipped garments: the two female pencil skirts, read through tools-core.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsGr2Format } from "../../../npm/dist/resource/formats/gr2/index.js";
import { CjsCharacterClothBuilder } from "../../../npm/dist/character/index.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const SKIRTS = [
  "res:/graphics/character/female/paperdoll/bottomouter/skirtmilf01/skirtmilf01.gr2",
  "res:/graphics/character/female/paperdoll/bottomouter/skirtmilf02/skirtmilf02.gr2"
];

/** The skirt's cloth mesh and skeleton, as the builder takes them. */
async function Skirt(path)
{
  const json = CjsGr2Format.read(CjsGr2Format.readRaw(await resources.Read(path)), { emit: "json" });
  return CjsCharacterClothBuilder.sourceFromGranny(json, json.meshes.find(candidate => /^Skirt/.test(candidate.name)).name);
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
    assert.equal(document.capsules.length, 5);
    assert.ok(document.capsules.every(capsule => capsule.ends.length === 6), "each capsule carries its ends' bind positions");
    assert.ok(document.tether[0] > high - low - 1e-6, "the hem's tether is at least the skirt's height");
  });
}
