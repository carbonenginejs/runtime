// A warm repeat walk allocates nothing: traverse with no options, traverse with one reused options bag, and select.
// The graph has what used to allocate per walk: a subclass in a slot typed as its chain parent, Map and Set
// collections, plain structs, a shared object and a cycle. The measurement runs in a child process with a young
// generation large enough that no collection runs inside the measured walks, and reads the heap before and after.
// A collection inside the window would hide allocation, so the child reports any and the test fails on one. A control
// walk whose visitor allocates must measure above the limit, so a broken measurement cannot pass.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PerformanceObserver } from "node:perf_hooks";
import { CjsGraph } from "../../src/global/graph/index.js";
import { meta, type } from "../../src/blue/schema/index.js";

const CHILD = "CJS_WALK_ALLOCATION_CHILD";

/** Walks per window, windows per walk, and the most bytes per visited object per walk that still counts as none. */
const WALKS = 200, WINDOWS = 5, LIMIT = 0.05;

if (process.env[CHILD]) await Measure();
else
{
  test("a warm repeat walk allocates nothing", t =>
  {
    // The child is a plain script, not a test runner's child: it reports on stdout only.
    const env = { ...process.env, [CHILD]: "1" };
    delete env.NODE_TEST_CONTEXT;
    const run = spawnSync(process.execPath, [ "--expose-gc", "--min-semi-space-size=64", "--max-semi-space-size=64", fileURLToPath(import.meta.url) ],
      { env, encoding: "utf8", timeout: 120000 });
    assert.equal(run.status, 0, run.stderr);
    const results = JSON.parse(run.stdout.trim().split("\n").pop());
    t.diagnostic(JSON.stringify(results));
    assert.ok(results.control.bytesPerObject > LIMIT, "the measurement sees a visitor that allocates");
    delete results.control;
    for (const [ name, result ] of Object.entries(results))
    {
      assert.equal(result.collections, 0, `${name}: no collection ran inside the measured walks`);
      assert.ok(result.bytesPerObject < LIMIT, `${name}: ${result.bytesPerObject} bytes per object per walk`);
    }
  });
}

/**
 * Builds the graph, warms each walk, then measures it. Prints one JSON line.
 * @returns {Promise<void>}
 */
async function Measure()
{
  class Leaf {}
  class Base { next = null; }
  class Node extends Base { leaves = new Map(); tags = new Set(); record = {}; shared = null; }
  class Root { nodes = []; }
  meta.define({ name: "AllocationLeaf" })(Leaf);
  meta.decorateField(Base, "next", type.object.ref("AllocationBase"));
  meta.define({
    name: "AllocationBase",
    members: [
      [ meta.ATTR, "next", meta.READWRITE | meta.PERSIST ]
    ]
  })(Base);
  meta.decorateField(Node, "leaves", type.map("AllocationLeaf"));
  meta.decorateField(Node, "tags", type.set("AllocationLeaf"));
  meta.decorateField(Node, "record", type.object.embed("AllocationLeaf"));
  meta.decorateField(Node, "shared", type.object.ref("AllocationLeaf"));
  meta.define({
    name: "AllocationNode",
    chainTo: Base,
    members: [
      [ meta.ATTR, "leaves", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "tags", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "record", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "shared", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);
  meta.decorateField(Root, "nodes", type.object.embed.array("AllocationBase"));
  meta.define({
    name: "AllocationRoot",
    members: [
      [ meta.ATTR, "nodes", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);

  const root = new Root(), shared = new Leaf();
  for (let i = 0; i < 500; i++)
  {
    const node = new Node();
    node.leaves.set(`a${i}`, new Leaf());
    node.leaves.set(`b${i}`, new Leaf());
    node.tags.add(new Leaf());
    node.shared = shared;
    root.nodes.push(node);
  }
  for (let i = 0; i < root.nodes.length; i++) root.nodes[i].next = root.nodes[(i + 1) % root.nodes.length];

  let visited = 0;
  const visit = () => { visited++; };
  let made = null;
  const allocate = () => { made = { visited }; };
  const options = { edges: [ "embed", "ref", "weak" ], acceptMember: member => member.name !== "unused" };
  const plan = CjsGraph.compileSelection({ matchClass: info => info.ctor === Leaf });
  const walks = {
    traverse: () => CjsGraph.traverse(root, visit),
    "traverse with options": () => CjsGraph.traverse(root, visit, options),
    select: () => CjsGraph.select(root, plan, visit),
    // The control: a visitor that makes one small object per visit, which the measurement must see.
    control: () => CjsGraph.traverse(root, allocate)
  };

  const collections = [];
  const observer = new PerformanceObserver(list => { for (const entry of list.getEntries()) collections.push(entry.startTime); });
  observer.observe({ entryTypes: [ "gc" ] });

  // Several windows per walk, keeping the least: the optimizing compiler may still allocate code in an early window,
  // once; an allocation the walk makes is in every window.
  const results = {};
  for (const [ name, walk ] of Object.entries(walks))
  {
    const objects = walk();
    for (let i = 0; i < 200; i++) walk();
    let least = null;
    for (let window = 0; window < WINDOWS; window++)
    {
      globalThis.gc();
      await new Promise(resolve => setImmediate(resolve));

      const start = performance.now();
      const before = process.memoryUsage().heapUsed;
      for (let i = 0; i < WALKS; i++) walk();
      const after = process.memoryUsage().heapUsed;
      const end = performance.now();
      await new Promise(resolve => setImmediate(resolve));

      const result = {
        objects,
        bytesPerObject: Math.max(0, after - before) / (WALKS * objects),
        collections: collections.filter(time => time >= start && time <= end).length
      };
      if (least === null || result.bytesPerObject < least.bytesPerObject) least = result;
    }
    results[name] = least;
  }
  observer.disconnect();
  if (visited === 0 || made === null) throw new Error("nothing was visited");
  console.log(JSON.stringify(results));
}
