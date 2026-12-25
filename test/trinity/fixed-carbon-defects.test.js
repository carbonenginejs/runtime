// Carbon defects that make output look wrong are fixed, not reproduced, and marked at the site: CE-433 in the
// consecutive-integer generator, CE-434 in the plane and sphere constraints, CE-447 in the LUT accumulator and CE-454 in
// the plane constraint's normalize, CE-488 in the turbulence force. Each test sets up the case where Carbon goes wrong
// and asserts the fixed output.
import assert from "node:assert/strict";
import { test } from "node:test";
import "../../npm/dist/trinity/index.js";
import {
  Tr2ConsecutiveIntegerAttributeGenerator,
  Tr2ParticleElementDeclaration,
  Tr2ParticleSystem,
  Tr2PlaneConstraint,
  Tr2ParticleTurbulenceForce,
  Tr2PostProcessAttributes,
  Tr2SphereConstraint
} from "../../npm/dist/trinity/index.js";
import { noise } from "../../npm/dist/global/math/noise.js";

/** A particle system with POSITION, VELOCITY and the given CPU-only custom elements. */
function systemWith(customs)
{
  const system = new Tr2ParticleSystem();
  system.maxParticleCount = 2;
  for (const type of [ Tr2ParticleElementDeclaration.Type.POSITION, Tr2ParticleElementDeclaration.Type.VELOCITY ])
  {
    const declaration = new Tr2ParticleElementDeclaration();
    declaration.elementType = type;
    system.elements.push(declaration);
  }
  for (const [ name, dimension ] of customs)
  {
    const declaration = new Tr2ParticleElementDeclaration();
    declaration.elementType = Tr2ParticleElementDeclaration.Type.CUSTOM;
    declaration.customName = name;
    declaration.dimension = dimension;
    declaration.usedByGPU = false;
    system.elements.push(declaration);
  }
  assert.equal(system.UpdateElementDeclaration(), true);
  return system;
}

test("CE-433: a negative consecutive-integer range gives minRange, where Carbon converts it to uint32", () =>
{
  const system = systemWith([ [ "counter", 1 ] ]);
  const generator = new Tr2ConsecutiveIntegerAttributeGenerator();
  generator.customName = "counter";
  generator.minRange[0] = 5;
  generator.maxRange[0] = 2;
  assert.equal(generator.Bind(system, new Set()), true);

  generator.Generate(null, null, 0);

  const element = system.GetElement("counter");
  assert.equal(element.buffer[element.startOffset], 5);
});

for (const Constraint of [ Tr2PlaneConstraint, Tr2SphereConstraint ])
{
  test(`CE-434: ${Constraint.name} reads only the radius element's own components`, () =>
  {
    const system = systemWith([ [ "radius", 1 ], [ "after", 3 ] ]);
    const radius = system.GetElement("radius"), after = system.GetElement("after");
    radius.buffer[radius.startOffset] = 2;
    after.buffer.fill(5, after.startOffset, after.startOffset + 3);
    const constraint = new Constraint();
    constraint.particleRadiusComponent = "radius";
    constraint.particleRadiusCoefficient.set([ 1, 1, 1, 1 ]);
    assert.equal(constraint.Bind(system), true);

    assert.equal(constraint._dotRadius(0), 2, "Carbon would add the three floats after it: 17");
  });
}

test("CE-447: a LUT of negative weight keeps its slot, where Carbon sorts an empty slot above it", () =>
{
  const sources = [
    { priority: 0, lutPathEnabled: true, intensity: 1, lutPath: "res:/a.dds" },
    { priority: 0, lutPathEnabled: true, intensity: -0.5, lutPath: "res:/b.dds" }
  ];

  const luts = Tr2PostProcessAttributes.AccumulateLuts(sources);

  assert.deepEqual(luts.map(lut => lut.value), [ "res:/a.dds", "res:/b.dds" ]);
  assert.deepEqual(luts.map(lut => lut.weight), [ 2, -1 ]);
});

test("CE-454: a zero plane constrains as the up plane, where Carbon's normalize makes it NaN", () =>
{
  const constraint = new Tr2PlaneConstraint();
  constraint.plane.set([ 0, 0, 0, 3 ]);
  constraint._normalizePlane();
  assert.deepEqual(Array.from(constraint._normalizedPlane), [ 0, 1, 0, 0 ]);
});

test("CE-488: a zero noise ratio gives the first level's force, where Carbon's 1/noiseRatio makes it NaN", () =>
{
  const force = new Tr2ParticleTurbulenceForce();
  force.amplitude.set([ 2, 3, 4 ]);
  force.noiseRatio = 0;
  const position = new Float32Array([ 0.3, -1.7, 2.2 ]);
  const one = new Float32Array(3), three = new Float32Array(3);
  force.noiseLevel = 1;
  force.GetForce(position, null, 0, 1, one);
  force.noiseLevel = 3;
  force.GetForce(position, null, 0, 1, three);

  // Carbon with one level: Noise4D at the scaled position times power 0.5, then amplitude times the 0.5 sum.
  const expected = noise.turbulence(new Float32Array(3), Math.fround(0.3), Math.fround(-1.7), Math.fround(2.2), 0, 0.5);
  for (let i = 0; i < 3; i++) expected[i] *= force.amplitude[i] * 0.5;
  assert.ok(one.some(value => value !== 0));
  assert.deepEqual(Array.from(one), Array.from(expected));
  assert.deepEqual(Array.from(three), Array.from(one));
});
