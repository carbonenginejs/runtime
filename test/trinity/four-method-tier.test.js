import { meta } from "../../npm/dist/blue/exposure/index.js";
import { ITriVectorFunction } from "../../npm/dist/blue/index.js";
import { HostBitmap } from "../../npm/dist/resource/imageio/index.js";
import { PixelFormat } from "../../npm/dist/trinityal/consts/index.js";
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BackAndForth,
  EveDistributionPlacementGeneratorVolume,
  EveLineSet,
  EveLocatorSets,
  EveSpaceObject2,
  FollowASpline,
  SplineTunnelGroup,
  Tr2SSAO,
  Tr2Vector2Parameter,
  TriStepFilterVisibilityResults,
  TriVectorSequencer
} from "../../npm/dist/trinity/index.js";
import { Tr2MainWindowState } from "../../npm/dist/input/index.js";
import { Tr2ImageRes } from "../../npm/dist/trinity/resources/texture/index.js";
import { EveSOFDataDecalIndexBuffer } from "../../npm/dist/sof/shared/index.js";

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

/**
 * The four-method-tier ports.
 */

test("Tr2Vector2Parameter component utilities ride the reroute and sRGB machinery (cpp:265-334)", () =>
{
  const parameter = new Tr2Vector2Parameter();
  parameter.SetX(0.25);
  parameter.SetY(0.75);
  assert.equal(parameter.GetX(), 0.25);
  assert.equal(parameter.GetY(), 0.75);

  // A reroute destination reads back through GetX/GetY and takes writes.
  const destination = new Float32Array(2);
  parameter.SetDestination(destination, 8);
  assert.deepEqual([ ...destination ], [ 0.25, 0.75 ], "SetDestination seeds the reroute");

  destination[0] = 0.5;
  assert.equal(parameter.GetX(), 0.5, "GetX refreshes from the reroute (cpp:265-273)");

  parameter.SetY(1);
  assert.equal(destination[1], 1, "SetY writes through the reroute (cpp:323-334)");
});

test("Tr2ImageRes memory accounting follows the load state (cpp:14-27)", () =>
{
  const image = new Tr2ImageRes();
  assert.equal(image.GetMemoryUsage(), 1024, "unloaded resources carry the 1024-byte placeholder");
  assert.equal(image.GetBitmap().IsValid(), false, "Carbon's m_bitmap exists but holds nothing yet");

  // Carbon's DoLoad reads the file straight into m_bitmap (cpp:39-52).
  const bitmap = new HostBitmap();
  bitmap.Create(2, 2, 1, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
  bitmap.GetRawData().set([
    255, 255, 255, 255, 10, 20, 30, 0,
    0, 0, 0, 255, 0, 0, 0, 128
  ]);
  image.bitmap = bitmap;
  image.width = bitmap.GetWidth();
  image.height = bitmap.GetHeight();

  assert.equal(image.GetBitmap(), bitmap, "Carbon's GetBitmap (cpp:110-113)");
  assert.equal(image.GetMemoryUsage(), 16, "the bitmap raw size once loaded");
  assert.equal(image.GetWidth(), 2);
  assert.equal(image.GetHeight(), 2);
  assert.deepEqual(image.GetPixelColor(0, 0), { b: 1, g: 1, r: 1, a: 1 });
  // Opaque means an alpha byte above 0x7f (cpp:69).
  assert.equal(image.IsPixelOpaque(0, 0), true);
  assert.equal(image.IsPixelOpaque(1, 0), false, "alpha 0");
  assert.equal(image.IsPixelOpaque(1, 1), true, "alpha 128 is just over half");
  assert.equal(typeof image.IsMemoryUsageKnown(), "boolean");
});

test("Tr2SSAO._Hash is Carbon's private instance uint32 bit-mix (h:115, cpp:535)", () =>
{
  const ssao = new Tr2SSAO();
  assert.equal(ssao._Hash(1), 1);
  assert.equal(ssao._Hash(0xFFFFFFFF), 131072, "wraps as C++ uint32, via imul");
  assert.equal(ssao._Hash(0), 0);
});

test("Tr2MainWindowState.ToString carries Carbon's name over the same description", () =>
{
  const state = new Tr2MainWindowState();
  assert.equal(state.ToString(), state.toString());
  assert.match(state.ToString(), /adapter/);
});

test("TriStepFilterVisibilityResults setters are the Carbon surface (cpp:98-112, h:49-56)", () =>
{
  const step = new TriStepFilterVisibilityResults();
  const input = {};
  const output = {};
  step.SetEventFilter(0x0F);
  step.SetFilterType(TriStepFilterVisibilityResults.FilterType.EXCLUDE_OBJECTS_IN_LIST);
  step.SetInputResults(input);
  step.SetOutputResults(output);
  assert.equal(step.eventFilter, 0x0F);
  assert.equal(step.filterType, TriStepFilterVisibilityResults.FilterType.EXCLUDE_OBJECTS_IN_LIST);
  assert.equal(step.inputResults, input);
  assert.equal(step.outputResults, output);
});

function fakeVolume(log, name)
{
  let next = 1;
  return {
    RegisterForChanges(callback) { log.push([ name, "register" ]); this.callback = callback; return next++; },
    UnregisterForChanges(id) { log.push([ name, "unregister", id ]); }
  };
}

test("EveDistributionPlacementGeneratorVolume swaps subscriptions in Carbon's order (cpp:21-93)", () =>
{
  const generator = new EveDistributionPlacementGeneratorVolume();
  const log = [];
  const first = fakeVolume(log, "first");
  const second = fakeVolume(log, "second");

  generator.SetVolume(first);
  assert.equal(generator.GetVolume(), first);
  assert.deepEqual(log, [ [ "first", "register" ] ], "nothing to unsubscribe on the first set");

  generator.SetVolume(second);
  assert.deepEqual(log.slice(1), [ [ "first", "unregister", 1 ], [ "second", "register" ] ],
    "old volume unsubscribed BEFORE the new one subscribes");

  // The stored callback is RequestRegeneration.
  generator.GetInitialPlacements = undefined;
  second.callback();
  assert.equal(generator.IsRequestingRegeneration(), true);

  generator.SetVolume(null);
  assert.deepEqual(log.at(-1), [ "second", "unregister", 1 ]);
});

test("EveSOFDataDecalIndexBuffer speaks the ICustomPersist contract (cpp:958-978)", () =>
{
  const record = new EveSOFDataDecalIndexBuffer();

  // ICustomPersist owners hand the reader and writer bytes (ICustomPersist.js), here a view of the index storage.
  const store = record.AllocateReadBuffer("indexBuffer", 16);
  assert.equal(store.length, 16);
  new Uint32Array(store.buffer, store.byteOffset, 4).set([ 7, 8, 9, 10 ]);
  assert.deepEqual([ ...record.indexBuffer ], [ 7, 8, 9, 10 ], "the bytes read fill the index storage");

  const written = record.GetWriteBufferAndSize("indexBuffer");
  assert.equal(written.byteLength, 16);
  assert.deepEqual([ ...new Uint32Array(written.buffer, written.byteOffset, 4) ], [ 7, 8, 9, 10 ]);

  // SetBufferAndSize IGNORES the pointer and only truncates (donor comment).
  record.SetBufferAndSize("indexBuffer", new Uint8Array(8).fill(99), 8);
  assert.deepEqual([ ...record.indexBuffer ], [ 7, 8 ], "truncated, incoming data ignored");

  record.ReleaseWriteBuffer();
  assert.deepEqual([ ...record.indexBuffer ], [ 7, 8 ], "release frees nothing");
});


/** A real EveSpaceObject2 whose "fx" locator set holds identity-rotation locators at these positions. */
function LocatorObject(positions, Base = EveSpaceObject2)
{
  const object = new Base();
  const set = new EveLocatorSets();
  set.SetName("fx");
  set.Append(positions.map(position => ({ position, direction: [ 0, 0, 0, 1 ], boneIndex: 0 })));
  object.locatorSets.push(set);
  return object;
}

test("BackAndForth locator readers null-guard their owner (cpp:356-372)", () =>
{
  const behavior = new BackAndForth();
  behavior.locatorSetName = "fx";
  const outPosition = new Float32Array(3);
  const outDirection = new Float32Array(3);

  behavior.GetParentLocatorPosition(0, outPosition, outDirection);
  assert.deepEqual(Array.from(outPosition), [ 0, 0, 0 ], "no parent leaves the out-vectors untouched");

  // GetLocatorPosition / GetLocatorDirection on the owner, in world space (cpp:360-361).
  behavior.parent = LocatorObject([ [ 10, 0, 0 ], [ 11, 0, 0 ], [ 12, 0, 0 ], [ 13, 0, 0 ] ]);
  behavior.GetParentLocatorPosition(2, outPosition, outDirection);
  assert.deepEqual(Array.from(outPosition), [ 12, 0, 0 ]);
  assert.deepEqual(Array.from(outDirection), [ 0, 1, 0 ], "an identity locator points up");

  behavior.target = behavior.parent;
  behavior.GetTargetLocatorPosition(3, outPosition, outDirection);
  assert.equal(outPosition[0], 13, "the target twin uses the same body");
});

test("FollowASpline registry: list events wire the callback; the registry flattens (cpp:37-67, 319-335)", () =>
{
  const spline = new FollowASpline();
  const tunnels = [ { id: 1 }, { id: 2 } ];
  const group = new SplineTunnelGroup();
  spline.splineTunnels.push(group);

  // Carbon BlueCastPtr<SplineTunnelGroup> (cpp:44-58): a value that only looks like a group is not wired.
  const lookalike = { SetSystemTunnelFunctionReferenceAndColor() { throw new Error("must not fire"); } };
  spline.OnListModified(0x08, 0, 0, lookalike, spline.splineTunnels);

  // BELIST_INSERTED (0x08) on the watched list wires the callback.
  spline.OnListModified(0x08, 0, 0, group, spline.splineTunnels);
  assert.equal(group._debugColor, 0xFF5555AA);
  assert.equal(typeof group._changeSystemTunnelRegistry, "function");

  // A different list is ignored.
  const other = new SplineTunnelGroup();
  spline.OnListModified(0x08, 0, 0, other, []);
  assert.equal(other._changeSystemTunnelRegistry, null);

  group.tunnels = tunnels;
  spline.shouldReassignTunnelIDs = false;
  group._changeSystemTunnelRegistry();
  assert.equal(spline.shouldReassignTunnelIDs, true, "the callback IS UpdateTunnelRegistry");
  assert.deepEqual(spline.privateTunnels, tunnels);
});

class SequencerFunction extends ITriVectorFunction { static className = "SequencerFunction";}
 meta.define({ name: "SequencerFunction", interfaces: [ ITriVectorFunction ] })(SequencerFunction);

function constantCurve(x, y, z)
{
  return Object.assign(new SequencerFunction(), { GetValueAt(_time, out) { out[0] = x; out[1] = y; out[2] = z; return out; } });
}

test("TriVectorSequencer combiners follow Carbon's dispatch, including the else-averages arm (cpp:70-176)", () =>
{
  const sequencer = new TriVectorSequencer();
  assert.equal(sequencer.functions.Append(constantCurve(2, 3, 4)), true);
  assert.equal(sequencer.functions.Append(constantCurve(5, 6, 7)), true);
  const out = new Float32Array(3);

  sequencer.operator = TriVectorSequencer.TRIOPERATOR.TRIOP_MULTIPLY;
  assert.deepEqual([ ...sequencer.GetValueAt(0, out) ], [ 10, 18, 28 ], "seeds ones, multiplies component-wise");

  sequencer.operator = TriVectorSequencer.TRIOPERATOR.TRIOP_ADD;
  assert.deepEqual([ ...sequencer.GetValueAt(0, out) ], [ 7, 9, 11 ]);

  sequencer.operator = TriVectorSequencer.TRIOPERATOR.TRIOP_AVERAGE;
  assert.deepEqual([ ...sequencer.GetValueAt(0, out) ], [ 3.5, 4.5, 5.5 ], "per-sample multiplier");

  // Carbon's dispatch: any operator that is not MULTIPLY or ADD takes the
  // average arm - the donor's else, not an add default.
  sequencer.operator = 99;
  assert.deepEqual([ ...sequencer.GetValueAt(0, out) ], [ 3.5, 4.5, 5.5 ]);

  // Empty list: the infinite multiplier is never used; zeros come back.
  sequencer.functions.Clear();
  assert.deepEqual([ ...sequencer.GetValueAtAverage(0, out) ], [ 0, 0, 0 ]);
  assert.deepEqual([ ...sequencer.GetValueAtAverage__Ticks(0, out) ], [ 0, 0, 0 ]);
});

test("EveLineSet.Initialize seeds Carbon's 100-line capacity watermark (cpp:35-42)", () =>
{
  const lines = new EveLineSet();
  assert.equal(lines.Initialize(), true);
  assert.equal(lines.maxCurrentLineCount, 100);
});
