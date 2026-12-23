import test from "node:test";
import assert from "node:assert/strict";
import { AudGameObjResource, AudManager, AudUIPlayer } from "../../../npm/dist/audio/index.js";

/** A UI player under an enabled manager, whose PostEvent records the name it prepares, as the base's does. */
function Player(t, prefix = "")
{
  const previous = AudGameObjResource.manager;
  t.after(() => { AudGameObjResource.manager = previous; });
  AudGameObjResource.manager = null;
  const player = new AudUIPlayer();
  AudGameObjResource.manager = Object.assign(new AudManager(), { _state: "enabled" });
  player.eventPrefix = prefix;
  let nextID = 17;
  player.PostEvent = (name, bypassPrefix) =>
  {
    const playingID = nextID++;
    player._playingEvents.set(playingID, player.PrepareEvent(name, bypassPrefix));
    return playingID;
  };
  return player;
}

test("UI completion calls the callback with the prepared name of the event posted with it (AudUIPlayer.cpp:33-48, 113-133)", async t =>
{
  const player = Player(t);
  const completed = [];
  assert.equal(player.SendEventWithCallback("authored"), 0, "a callback is required");
  player.eventSenderCallback = name => completed.push(name);
  const playingID = player.SendEventWithCallback("authored");
  assert.equal(playingID, 17);
  player.EventFinishedCallback(playingID);
  await new Promise(resolve => queueMicrotask(resolve));
  assert.deepEqual(completed, [ "authored" ]);

  // Another event finishing does not call it.
  player._playingEvents.set(99, "other");
  player.EventFinishedCallback(99);
  await new Promise(resolve => queueMicrotask(resolve));
  assert.deepEqual(completed, [ "authored" ]);
});

test("a nonempty prefix is applied once, so the completion callback runs (fixes CE-325)", async t =>
{
  const player = Player(t, "p_");
  const completed = [];
  player.eventSenderCallback = name => completed.push(name);
  const playingID = player.SendEventWithCallback("event");
  assert.equal(player._callbackEventName, "p_event");
  assert.equal(player._playingEvents.get(playingID), "p_event");
  player.EventFinishedCallback(playingID);
  await new Promise(resolve => queueMicrotask(resolve));
  assert.deepEqual(completed, [ "p_event" ]);
});
