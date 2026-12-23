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

/** The distance from a point to a capsule's axis, its radius there, both at the bind pose. */
function CapsuleClearance(positions, p, capsule)
{
  const e = capsule.ends, ux = e[3] - e[0], uy = e[4] - e[1], uz = e[5] - e[2];
  const dx = positions[3 * p] - e[0], dy = positions[3 * p + 1] - e[1], dz = positions[3 * p + 2] - e[2];
  const t = Math.min(Math.max((dx * ux + dy * uy + dz * uz) / (ux * ux + uy * uy + uz * uz), 0), 1);
  return { distance: Math.hypot(dx - t * ux, dy - t * uy, dz - t * uz), radius: capsule.radii[0] + (capsule.radii[1] - capsule.radii[0]) * t };
}

for (const path of SKIRTS)
{
  test(`${path.split("/").pop()}, narrower at the hem than at the hips, follows its skin, and its capsules clear it at bind`, { skip: resources.skip }, async () =>
  {
    const source = await Skirt(path);
    const document = CjsCharacterClothBuilder.build(source);
    const frame = CjsCharacterClothBuilder.fitFrame(source);
    const flare = CjsCharacterClothBuilder.flare(source, frame, document.positions, document.columns, document.rows, CjsCharacterClothBuilder.defaults.hipBones);
    assert.ok(flare < 1, `flare ${flare}`);
    assert.ok(document.follow.every(lean => lean === 0));

    for (const capsule of document.capsules)
    {
      for (let p = 0; p < document.pins.length; p++)
      {
        if (document.pins[p] >= 1) continue;
        const { distance, radius } = CapsuleClearance(document.positions, p, capsule);
        assert.ok(distance - radius >= 0.012 - 1e-6, `particle ${p} is inside ${capsule.bones.join("-")} at bind: ${distance} from its axis, radius ${radius}`);
      }
    }
  });
}

test("a garment flaring well out from its hips leans its lower rows the library's follow, and its capsules keep their radii", () =>
{
  // A cone: 20 cm about the axis at the waist (1.0 m) to 50 cm at the hem (0.4 m), every vertex skinned to Hips.
  const positions = [], boneIndices = [], boneWeights = [];
  for (let ring = 0; ring <= 12; ring++)
  {
    const y = 1.0 - 0.05 * ring, radius = 0.2 + 0.025 * ring;
    for (let k = 0; k < 48; k++)
    {
      const angle = k / 48 * 2 * Math.PI;
      positions.push(radius * Math.sin(angle), y, radius * Math.cos(angle));
      boneIndices.push(0, 0, 0, 0);
      boneWeights.push(1, 0, 0, 0);
    }
  }
  const bindPositions = {
    Hips: [ 0, 0.95, 0 ], Spine1: [ 0, 1.1, 0 ],
    LeftUpLeg: [ 0.09, 0.9, 0 ], LeftLeg: [ 0.1, 0.5, 0 ], LeftFoot: [ 0.1, 0.08, 0 ],
    RightUpLeg: [ -0.09, 0.9, 0 ], RightLeg: [ -0.1, 0.5, 0 ], RightFoot: [ -0.1, 0.08, 0 ]
  };
  const source = { positions, boneNames: [ "Hips" ], boneIndices, boneWeights, axis: bindPositions.Hips, bindPositions };
  const document = CjsCharacterClothBuilder.build(source);
  const defaults = CjsCharacterClothBuilder.defaults;

  assert.ok(Math.abs(document.follow[0] - defaults.follow) < 1e-9, `the hem leans ${document.follow[0]}`);
  document.capsules.forEach((capsule, c) => assert.deepEqual(capsule.radii, defaults.capsules[c].radii, `${capsule.bones.join("-")} keeps its radii`));
});
