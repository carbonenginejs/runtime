import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2InteriorScene } from "../../../npm/dist/character/index.js";
import { Tr2VisibilityEvent, Tr2VisibilityResults } from "../../../npm/dist/trinity/index.js";
import { VisibilityQueryType } from "../../../npm/dist/character/generated/interior/enums.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";

/** The set's events, up to its count (Carbon's GetEvents hands out the set's own list). */
function Events(results)
{
  return results.GetEvents().slice(0, results.GetNumVisibilityEvents());
}

test("Incarna SetVisibilityResults retains the supplied set without clearing it", () =>
{
  const scene = new Tr2InteriorScene(), results = new Tr2VisibilityResults();
  const prior = new Tr2VisibilityEvent();
  results.AddVisibilityEvent(prior);
  scene.SetVisibilityResults(results);
  assert.equal(scene.visibilityResults, results);
  assert.deepEqual(Events(results), [ prior ]);
  scene.SetVisibilityResults(null);
  assert.equal(scene.visibilityResults, null);
  assert.deepEqual(Events(results), [ prior ]);
});

test("Incarna OnQueryEnd appends only primary-query end events", () =>
{
  const scene = new Tr2InteriorScene(), results = new Tr2VisibilityResults();
  scene.SetVisibilityResults(results);
  scene._visibilityQueryType = VisibilityQueryType.PRIMARY_QUERY;
  scene._OnQueryBegin();
  const prior = results.GetEvents()[0];
  scene._OnQueryEnd();
  assert.equal(results.GetNumVisibilityEvents(), 2);
  assert.equal(results.GetEvents()[0], prior);
  assert.equal(results.GetEvents()[1].eventType, Tr2VisibilityEvent.EventType.QUERY_END);
  scene._visibilityQueryType = VisibilityQueryType.PICKING_QUERY;
  scene._OnQueryEnd();
  assert.equal(results.GetNumVisibilityEvents(), 2);
  scene.SetVisibilityResults(null);
  assert.doesNotThrow(() => scene._OnQueryEnd());
  scene._visibilityQueryType = VisibilityQueryType.PRIMARY_QUERY;
  assert.throws(() => scene._OnQueryEnd(), TypeError);
});

test("the added end hook is not wired into the current visibility resolver", () =>
{
  const scene = new Tr2InteriorScene(), results = new Tr2VisibilityResults();
  scene.SetVisibilityResults(results);
  scene._ResolveVisibility(mat4.create(), mat4.create(), true);
  assert.deepEqual(Events(results).map(event => event.eventType), [ Tr2VisibilityEvent.EventType.QUERY_BEGIN ]);
});

test("the declaration-only Incarna visibility logger fails explicitly", () =>
{
  const scene = new Tr2InteriorScene();
  assert.throws(() => scene._LogNextVisibilityQuery(), /donor has no body/);
});
