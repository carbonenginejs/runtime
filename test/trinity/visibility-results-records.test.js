import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2VisibilityResults } from "../../npm/dist/trinity/core/context/Tr2VisibilityResults/Tr2VisibilityResults.js";
import { Tr2VisibilityEvent } from "../../npm/dist/trinity/core/context/Tr2VisibilityResults/Tr2VisibilityEvent.js";

test("Tr2VisibilityResults copies each event and keeps its records across Clear, as Carbon's vector does", () =>
{
  const results = new Tr2VisibilityResults();
  const event = new Tr2VisibilityEvent(), object = {};
  event.eventType = Tr2VisibilityEvent.EventType.INSTANCE_VISIBLE;
  event.userData = object;
  event.objectToWorldMatrix[12] = 5;
  results.AddVisibilityEvent(event);

  event.objectToWorldMatrix[12] = 9;
  const [ stored ] = results.GetEvents();
  assert.notEqual(stored, event, "the set holds a copy");
  assert.equal(stored.userData, object);
  assert.equal(stored.objectToWorldMatrix[12], 5, "a later change to the source does not reach it");

  results.Clear();
  assert.equal(results.GetNumVisibilityEvents(), 0);
  assert.equal(results.GetEvents()[0], stored, "Clear keeps the record in the list");
  const query = new Tr2VisibilityEvent();
  query.eventType = Tr2VisibilityEvent.EventType.QUERY_BEGIN;
  results.AddVisibilityEvent(query);
  const [ again ] = results.GetEvents();
  assert.equal(again, stored, "the record is kept and refilled");
  assert.equal(again.eventType, Tr2VisibilityEvent.EventType.QUERY_BEGIN);
  assert.equal(again.userData, null);
  assert.equal(again.objectToWorldMatrix[12], 0, "every member is copied");
});
