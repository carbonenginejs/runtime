import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import assert from "node:assert/strict";
import test from "node:test";
import { IWorldPosition } from "../../npm/dist/trinity/core/IWorldPosition.js";
import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { IInitialize } from "../../npm/dist/blue/exposure/IInitialize.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { ITr2BoundingBox } from "../../npm/dist/global/interfaces/ITr2BoundingBox.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { classRows } from "../support/classRows.js";
import { applyReaderMember, finalizeReaderObject } from "../../npm/dist/blue/schema/hydration.js";
import { Tr2Mesh } from "../../npm/dist/trinity/core/mesh/Tr2Mesh.js";
import { IEveSpaceObject2 } from "../../npm/dist/trinity/eve/IEveSpaceObject2.js";
import { IEveTransform } from "../../npm/dist/trinity/eve/IEveTransform.js";
import { EveMissileWarhead } from "../../npm/dist/trinity/eve/spaceObject/EveMissileWarhead.js";
import { EveRootTransform } from "../../npm/dist/trinity/eve/spaceObject/EveRootTransform.js";
import { EveTransform } from "../../npm/dist/trinity/eve/spaceObject/EveTransform.js";
const { memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

// Synthetic, resource-free data exercises exposure-driven completion, not an
// authored asset or the unfinished declarations of the wider transform family.
function MakeMesh(name)
{
  const mesh = new Tr2Mesh();
  mesh.name = name;
  mesh.deferGeometryLoad = true;
  return mesh;
}

function AssertMeshCopy(copy, source)
{
  assert.ok(copy);
  assert.equal(CjsGraph.cast(copy, Tr2Mesh), copy);
  assert.notEqual(copy, source);
  assert.equal(copy.name, source.name);
}

test("transform exposure distinguishes Root from ordinary transforms and inherited Warhead completion", () =>
{
  const ordinary = mappedInterfaces(EveTransform);
  for (const Interface of [ EveTransform, IEveTransform, IEveSpaceObject2, IWorldPosition, IInitialize, ITr2BoundingBox ])
  {
    assert.equal(ordinary.has(Interface), true);
  }

  // Warhead's own concrete table is a separate class-owned declaration. This
  // prerequisite only checks the inherited EveTransform and IInitialize route.
  const warhead = mappedInterfaces(EveMissileWarhead);
  assert.equal(warhead.has(EveTransform), true);
  assert.equal(warhead.has(IInitialize), true);

  // EveRootTransform_Blue.cpp chains directly to Tr2Transform, bypassing the
  // EveTransform exposure table while retaining ordinary C++/JS inheritance.
  const root = new EveRootTransform();
  const rootInterfaces = mappedInterfaces(EveRootTransform);
  for (const Interface of [ EveRootTransform, IEveSpaceObject2, IWorldPosition, ITr2BoundingBox ])
  {
    assert.equal(rootInterfaces.has(Interface), true);
  }
  for (const Interface of [ EveTransform, IEveTransform, IInitialize ])
  {
    assert.equal(rootInterfaces.has(Interface), false);
  }
  assert.equal(CjsGraph.cast(root, EveTransform), root);
  assert.equal(root.Initialize, EveTransform.prototype.Initialize);
});

// The last column: whether the exposure holds meshLod. EveRootTransform chains to Tr2Transform
// (EveRootTransform_Blue.cpp:10), whose table maps mesh but not meshLod, so a copy leaves it out.
const cases = [
  [ "EveTransform", EveTransform, true, true ],
  [ "EveMissileWarhead", EveMissileWarhead, true, true ],
  [ "EveRootTransform", EveRootTransform, false, false ]
];

for (const [ name, Constructor, initializes, exposesLod ] of cases)
{
  test(`${name} Copier completion follows its mapped initializer for a lone LOD mesh`, () =>
  {
    const source = new Constructor();
    const lod = MakeMesh("synthetic lod");
    source.meshLod = lod;
    assert.equal(source.mesh, null);

    const copy = new Copier().CloneTo(source);

    assert.ok(copy);
    assert.equal(copy.constructor, Constructor);
    assert.notEqual(copy, source);
    if (initializes)
    {
      AssertMeshCopy(copy.mesh, lod);
      assert.equal(copy.meshLod, null, "EveTransform.Initialize moves the LOD reference");
    }
    else
    {
      assert.equal(copy.mesh, null, "an inherited method alone must not trigger initialization");
      if (exposesLod) AssertMeshCopy(copy.meshLod, lod);
      else assert.equal(copy.meshLod, null, "meshLod is not in this class's exposure, so it is not copied");
    }
    assert.equal(source.mesh, null);
    assert.equal(source.meshLod, lod, "copy completion leaves the source graph untouched");
  });

  test(`${name} Copier preserves both authored mesh fields when a primary mesh exists`, () =>
  {
    const source = new Constructor();
    source.mesh = MakeMesh("synthetic primary");
    source.meshLod = MakeMesh("synthetic lod");

    const copy = new Copier().CloneTo(source);

    assert.ok(copy);
    AssertMeshCopy(copy.mesh, source.mesh);
    if (exposesLod)
    {
      AssertMeshCopy(copy.meshLod, source.meshLod);
      assert.notEqual(copy.mesh, copy.meshLod);
    }
    else assert.equal(copy.meshLod, null, "meshLod is not in this class's exposure, so it is not copied");
    assert.equal(source.mesh.name, "synthetic primary");
    assert.equal(source.meshLod.name, "synthetic lod");
  });

  test(`${name} canonical reader completion preserves decoded identities and the primary-mesh guard`, t =>
  {
    // applyReaderMember takes a reader declaration (role, key, name, type, edit), built here from the class's row.
    const readerMember = row => ({ role: row.role, key: row.key, name: row.name, type: carbonTypeOfEntry(row),
      edit: { persist: (row.flags & EDITFLAGS.PERSIST) !== 0, notify: (row.flags & EDITFLAGS.NOTIFY) !== 0 } });
    const members = memberRows(Constructor);
    const meshMember = members.find(member => member.key === "mesh");
    const lodMember = members.find(member => member.key === "meshLod");
    assert.ok(meshMember);
    // A reader places only the rows the exposure maps: meshLod is one where the table holds it.
    assert.equal(lodMember !== undefined, exposesLod);

    for (const hasPrimary of [ false, true ])
    {
      const target = new Constructor();
      const lod = MakeMesh("decoded lod");
      const decodedLod = exposesLod ? lod : null;
      const primary = hasPrimary ? MakeMesh("decoded primary") : null;
      const initialize = t.mock.method(target, "Initialize");
      if (exposesLod) applyReaderMember(target, readerMember(lodMember), lod);
      if (primary) applyReaderMember(target, readerMember(meshMember), primary);

      assert.equal(target.mesh, primary, "member writes do not complete the object early");
      assert.equal(target.meshLod, decodedLod);
      assert.equal(initialize.mock.callCount(), 0);
      assert.equal(finalizeReaderObject(target), target);
      assert.equal(initialize.mock.callCount(), initializes ? 1 : 0);
      if (initializes && !hasPrimary)
      {
        assert.equal(target.mesh, lod, "completion promotes the exact decoded mesh reference");
        assert.equal(target.meshLod, null);
      }
      else
      {
        assert.equal(target.mesh, primary);
        assert.equal(target.meshLod, decodedLod);
      }
    }
  });
}
