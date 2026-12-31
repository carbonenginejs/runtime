import assert from "node:assert/strict";
import test, { beforeEach, afterEach } from "node:test";
import { blue } from "../../../npm/dist/blue/index.js";
import { cjs } from "../../../npm/dist/core/CjsLibrary.js";
import { CjsLibraryBackendStub } from "../../../npm/dist/core/CjsLibraryBackendStub.js";
import { CjsAudMan } from "../../../npm/dist/audio/CjsAudMan.js";
import { AudGameObjResource } from "../../../npm/dist/audio/trinity/audio/AudGameObjResource.js";
import { CjsWwiseSoundEngineStub } from "../../../npm/dist/audio/CjsWwiseSoundEngineStub.js";
import { Tr2PostProcessRenderer, Tr2Renderer } from "../../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { CjsAvatarDollPublisher } from "../../../npm/dist/character/index.js";
import { TriGeometryRes, GrannyDeprecationLevel } from "../../../npm/dist/trinity/resources/index.js";
// Registers the backend-categorised settings (webgpuMaxBufferSize, webgl2LightAveraging).
import "../../../npm/dist/core/platform/Tr2PlatformInfo.js";
import { freshOS } from "../../support/freshOS.js";

// Core reference isolation is test setup; Library does not replace Blue's services.
let previous;
beforeEach(() =>
{
  previous = { os: blue.os };
  blue.os = freshOS();
});
afterEach(() => Object.assign(blue, previous));

/**
 * Gives the library's audio (a CjsAudMan) a stand-in Carbon enable surface: Enable, Disable and GetState
 * (AudManager's 0/1/2), with a record of each call, and an installed library unless told otherwise.
 */
function FakeAudio(t, audio, { library = {}, enable = () => true } = {})
{
  let state = 0;
  const calls = [];
  audio._library = library;
  t.mock.method(audio, "Enable", () => { calls.push("Enable"); const ok = enable(); state = ok ? 2 : 1; return ok; });
  t.mock.method(audio, "Disable", () => { calls.push("Disable"); state = 1; });
  t.mock.method(audio, "GetState", () => state);
  return calls;
}

/** A window's event listeners. Node's removeEventListener ignores a plain `true` for capture, which browsers take. */
class FakeWindow extends EventTarget
{
  removeEventListener(type, listener, capture)
  {
    super.removeEventListener(type, listener, { capture });
  }
}

/**
 * Fakes a browser realm: Web Audio present, the window's event listeners, and the page's sticky activation.
 * `Gesture(target)` is a user's click in a window, this one unless told otherwise; the whole page then counts as used.
 */
function FakeBrowser(t, { webAudio = true, activated = false } = {})
{
  const saved = { AudioContext: globalThis.AudioContext, navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator") };
  const page = new FakeWindow();
  const navigator = { userActivation: { hasBeenActive: activated } };
  globalThis.AudioContext = webAudio ? class {} : undefined;
  globalThis.addEventListener = page.addEventListener.bind(page);
  globalThis.removeEventListener = page.removeEventListener.bind(page);
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: navigator });
  t.after(() =>
  {
    cjs.settings.SetValue("audioEnabled", false);
    globalThis.AudioContext = saved.AudioContext;
    delete globalThis.addEventListener;
    delete globalThis.removeEventListener;
    if (saved.navigator) Object.defineProperty(globalThis, "navigator", saved.navigator);
    else delete globalThis.navigator;
  });
  return {
    Gesture(target = page)
    {
      navigator.userActivation.hasBeenActive = true;
      target.dispatchEvent(new Event("pointerdown"));
    }
  };
}

/** The smallest audio library InstallLibrary accepts. */
function AudioLibrary()
{
  return {
    schema: "carbonenginejs.audioLibrary",
    schemaVersion: 2,
    metadata: { Events: {}, SoundBanks: {}, WemFileIDs: {} },
    media: {},
    banks: {}
  };
}

/** Realizes the stub AL under another backend's name, as the browser would realize that backend. */
function RealizeAs(t, name)
{
  const create = CjsLibraryBackendStub.create;
  t.mock.method(CjsLibraryBackendStub, "create", (backend, options) =>
  {
    const realized = create(backend, options);
    if (name !== null) backend.name = name;
    return realized;
  });
}

test("newBloom is not a setting: the new bloom is off, as EVE's shaders support only the old one", async t =>
{
  const library = cjs;
  t.after(() => library.Shutdown());
  await library.Initialize();
  assert.equal(library.settings.FindSetting("newBloom"), null);
  assert.equal(Tr2PostProcessRenderer.newBloom, false);
});

test("audioEnabled is off by default and available with Web Audio; the library's audio always exists", async t =>
{
  FakeBrowser(t, { webAudio: false });
  const library = cjs;
  t.after(() => library.Shutdown());
  assert.equal(library.audio.constructor, CjsAudMan);
  assert.equal(Tr2Renderer.getSettings().GetValue("audioEnabled"), false);
  assert.deepEqual(library.GetSettingAvailability("audioEnabled"), { available: false, reason: "Web Audio is not supported in this browser" });
  globalThis.AudioContext = class {};
  assert.deepEqual(library.GetSettingAvailability("audioEnabled"), { available: true, reason: null });
});

// The native manager initializes the sound engine at Enable, after a user gesture can start an AudioContext, not at
// cjs.Initialize. The assertion is the one 9f34db1385 wrote for this case.
test("Initialize does not realize the sound engine", async t =>
{
  const previousEngine = AudGameObjResource.backend;
  t.after(() => { AudGameObjResource.backend = previousEngine; });
  AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
  const library = cjs;
  t.after(() => library.Shutdown());
  await library.Initialize();
  assert.equal(AudGameObjResource.backend._initialized, false, "Initialize does not realize the sound engine");
});

test("a saved 'on' starts audio at the first gesture, not before; 'off' stops it", async t =>
{
  const library = cjs;
  t.after(() => library.Shutdown());
  const page = FakeBrowser(t);
  const calls = FakeAudio(t, library.audio);
  library.settings.SetValue("audioEnabled", true);

  await library.audio.Initialize();
  assert.deepEqual(calls, [], "no gesture yet");
  page.Gesture();
  assert.deepEqual(calls, [ "Enable" ]);
  page.Gesture();
  assert.deepEqual(calls, [ "Enable" ], "a later gesture changes nothing");

  library.settings.SetValue("audioEnabled", false);
  assert.deepEqual(calls, [ "Enable", "Disable" ]);

  // Switched on later, after the page has had a gesture: the setting starts it.
  library.settings.SetValue("audioEnabled", true);
  assert.deepEqual(calls, [ "Enable", "Disable", "Enable" ]);
});

test("a library in a frame hears the first gesture in the top-level window, until it shuts down", async t =>
{
  const page = FakeBrowser(t);
  const top = new FakeWindow();
  const library = cjs;
  const calls = FakeAudio(t, library.audio);
  library.settings.SetValue("audioEnabled", true);

  await library.audio.Initialize(top);
  page.Gesture(top);
  assert.deepEqual(calls, [ "Enable" ]);

  await library.Shutdown();
  assert.deepEqual(calls, [ "Enable", "Disable" ]);
  library.audio._library = {};
  page.Gesture(top);
  page.Gesture();
  assert.deepEqual(calls, [ "Enable", "Disable" ], "neither window is listened to any more");
  library.audio._library = null;
});

test("audio waits for the application's library, and a failed enable is reported once until switched off", async t =>
{
  const library = cjs;
  t.after(() => library.Shutdown());
  const page = FakeBrowser(t, { activated: true });
  const calls = FakeAudio(t, library.audio, { library: null, enable: () => { throw new Error("no device"); } });
  await library.audio.Initialize();
  library.settings.SetValue("audioEnabled", true);
  assert.deepEqual(calls, [], "no library installed yet");
  library.audio.InstallLibrary(AudioLibrary());
  assert.deepEqual(calls, [ "Enable" ], "installing the library starts audio");
  assert.equal(library.audio.GetEnableFailure(), "no device");
  page.Gesture();
  assert.deepEqual(calls, [ "Enable" ], "a failed start is not retried");
  library.settings.SetValue("audioEnabled", false);
  assert.equal(library.audio.GetEnableFailure(), null);
});

test("the other backend's settings are unavailable once a backend is attached", async t =>
{
  const library = cjs;
  t.after(() => library.Shutdown());
  assert.equal(library.GetSettingAvailability("webgpuMaxBufferSize").available, true, "no backend yet");
  RealizeAs(t, "webgl2");
  await library.Initialize();
  assert.deepEqual(library.GetSettingAvailability("webgpuMaxBufferSize"), { available: false, reason: "WebGPU only" });
  assert.equal(library.GetSettingAvailability("webgl2LightAveraging").available, true);
  assert.equal(library.GetSettingAvailability("eveSpaceSceneDynamicLighting").available, true);
});

for (const [ backend, on ] of [ [ "webgpu", false ], [ null, false ], [ "webgl2", true ] ])
{
  test(`the avatar's sRGB copies are off by default, and ${on ? "on" : "stay off"} once a ${backend ?? "stub"} backend starts`, async t =>
  {
    // A class static: a WebGL2 attach earlier in this realm (the test above) left it on.
    const previous = CjsAvatarDollPublisher.characterPublishSrgb;
    t.after(() => { CjsAvatarDollPublisher.characterPublishSrgb = previous; });
    assert.equal(Tr2Renderer.getSettings().GetSettingInfo("characterPublishSrgb").default, false);
    CjsAvatarDollPublisher.characterPublishSrgb = false;
    const library = cjs;
    t.after(() => library.Shutdown());
    RealizeAs(t, backend);
    await library.Initialize();
    assert.equal(CjsAvatarDollPublisher.characterPublishSrgb, on);
    assert.equal(Tr2Renderer.getSettings().GetValue("characterPublishSrgb"), on);
    // The setting is WebGL2's: GPU-free and WebGPU backends leave it unavailable.
    assert.equal(library.GetSettingAvailability("characterPublishSrgb").available, backend === "webgl2");
  });
}

test("the library reports no Granny load unless a host sets grannyDeprecationLevel (TriGeometryRes.cpp:31-32)", async t =>
{
  const previous = TriGeometryRes.grannyDeprecationLevel;
  t.after(() => { TriGeometryRes.grannyDeprecationLevel = previous; });
  assert.equal(blue.settings.GetSettingInfo("grannyDeprecationLevel").default, GrannyDeprecationLevel.LOG_ERROR_AND_ASSERT, "Carbon's class default");
  // A class static: a library started earlier in this realm left it at the library's value.
  TriGeometryRes.grannyDeprecationLevel = GrannyDeprecationLevel.LOG_ERROR_AND_ASSERT;

  const library = cjs;
  t.after(() => library.Shutdown());
  RealizeAs(t, null);
  await library.Initialize();
  assert.equal(TriGeometryRes.grannyDeprecationLevel, GrannyDeprecationLevel.DO_NOTHING, "the library reads Granny by design");
  library.Shutdown();

  await library.Initialize({ grannyDeprecationLevel: GrannyDeprecationLevel.LOG_ERROR });
  assert.equal(TriGeometryRes.grannyDeprecationLevel, GrannyDeprecationLevel.LOG_ERROR, "a host's value wins");
});
