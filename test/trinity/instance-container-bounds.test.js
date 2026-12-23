import assert from "node:assert/strict";
import test from "node:test";
import { EveChildContainer, EveChildInstanceContainer, EveChildMesh } from "../../npm/dist/trinity/index.js";

// Fix (EveChildInstanceContainer.cpp:462; Carbon known defect CE-297): in Carbon each instance writes its sphere into the
// same output, and EveChildMesh::GetBoundingSphere overwrites it (EveChildMesh.cpp:613-622), so the container reports the
// last instance that has a sphere; the port joins them.

function Instance(sphere)
{
  const mesh = new EveChildMesh();
  mesh._worldBoundingSphere.set(sphere);
  return mesh;
}

test("an instance container's bounding sphere joins its instances' (fixes CE-297)", () =>
{
  const container = new EveChildInstanceContainer();
  Array.prototype.push.call(container.instances, Instance([ 0, 0, 0, 5 ]), Instance([ 100, 0, 0, 1 ]));
  const sphere = new Float32Array(4);
  assert.equal(container.GetBoundingSphere(sphere), true);
  assert.deepEqual(Array.from(sphere), [ 48, 0, 0, 53 ]);
});

test("a hidden instance container reports true and leaves the sphere alone", () =>
{
  const container = new EveChildInstanceContainer();
  Array.prototype.push.call(container.instances, Instance([ 0, 0, 0, 5 ]));
  container.display = false;
  const sphere = Float32Array.of(7, 7, 7, 7);
  assert.equal(container.GetBoundingSphere(sphere), true);
  assert.deepEqual(Array.from(sphere), [ 7, 7, 7, 7 ]);
});

test("a container holding a hidden instance container reports Carbon's seed sphere", () =>
{
  // EveChildContainer::GetBoundingSphere seeds its temporary sphere once per call with (0, 0, 0, -1) (EveChildContainer.cpp:436); the
  // hidden instance container answers true without writing, so the seed is what the container reports.
  const inner = new EveChildInstanceContainer();
  inner.display = false;
  const container = new EveChildContainer();
  Array.prototype.push.call(container.objects, inner);
  const sphere = new Float32Array(4);
  assert.equal(container.GetBoundingSphere(sphere), true);
  assert.deepEqual(Array.from(sphere), [ 0, 0, 0, -1 ]);
});

test("a hidden first child retains the negative seed in Carbon's sphere accumulation", () =>
{
  const hidden = new EveChildInstanceContainer();
  hidden.display = false;
  const container = new EveChildContainer();
  Array.prototype.push.call(container.objects, hidden, Instance([ 10, 0, 0, 2 ]));
  const sphere = Float32Array.of(0, 0, 0, 0);
  assert.equal(container.GetBoundingSphere(sphere), true);
  assert.deepEqual(Array.from(sphere), [ 6.5, 0, 0, 5.5 ]);
});

test("child queries reuse the same temporary sphere and request normal bounds", () =>
{
  const container = new EveChildContainer();
  Array.prototype.push.call(container.objects, Instance([ 10, 0, 0, 2 ]), {
    GetBoundingSphere(out, query)
    {
      assert.deepEqual(Array.from(out), [ 10, 0, 0, 2 ], "do not reseed between children");
      assert.equal(query, 0, "EVE_BOUNDS_NORMAL, regardless of the caller's query");
      return true;
    }
  });
  const sphere = Float32Array.of(0, 0, 0, 0);
  assert.equal(container.GetBoundingSphere(sphere, 1), true);
  assert.deepEqual(Array.from(sphere), [ 10, 0, 0, 2 ]);
});
