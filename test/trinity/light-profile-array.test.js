import { prepareResourceFixture, resourceIdentityFixture } from "../support/resourceFixtures.js";
import "../support/frameLoop.js";
import { HostBitmap } from "../../npm/dist/resource/imageio/index.js";
import { PixelFormat } from "../../npm/dist/trinityal/consts/index.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Tr2LightManager, Tr2TextureArray, Tr2TextureArrayElement, TriFrustum } from "../../npm/dist/trinity/index.js";
import { CreateLightRecord } from "../../npm/dist/trinity/eve/lights/lightConversion.js";
import { Tr2LightProfileRes } from "../../npm/dist/trinity/resources/index.js";
import { CjsIESFormat } from "../../npm/dist/resource/formats/ies/index.js";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";

/**
 * The rank-1 light-profiles chain: bake -> resource -> shared array ->
 * packed slot. Carbon citations per behaviour live in the classes; these
 * tests pin the seam: the slice index is the texture-array element index
 * (Tr2LightProfileRes.cpp:63-66) with the +1 bias applied at pack time
 * (Tr2Light.cpp:137), slices are process-wide (Tr2LightManager.cpp:682-686,
 * a function-local static surviving manager teardown), and released slots
 * are reused first-fit (Tr2TextureArray.cpp:40-47).
 */

function bakedProfilePayload(peak = 500)
{
    const numbers = [ 1, 100, 1, 2, 1, 1, 1, 0.2, 0.3, 0.4, 1, 0, 60, 0, 180, 0, peak, 0 ];
    const bytes = new TextEncoder().encode(`IESNA:LM-63-1995\nTILT=NONE\n${numbers.join(" ")}\n`);
    return CjsIESFormat.read(bytes, { emit: "lightProfile" });
}

/** A baked profile as Carbon's bitmap: 1024x1 R16_FLOAT with a full chain. */
function profileBitmap(peak = 500)
{
    return Tr2LightProfileRes.bitmapFromBake(bakedProfilePayload(peak));
}

/** A loaded profile: Carbon registers it with the array only once prepared (Tr2LightProfileRes.cpp:95-99). */
function profileResource(payload = bakedProfilePayload())
{
    const resource = resourceIdentityFixture(new Tr2LightProfileRes(), "res:/lights/test.ies");
    resource.bitmap = Tr2LightProfileRes.bitmapFromBake(payload);
    resource._DoPrepare();
    return prepareResourceFixture(resource);
}

function lightWith(profile)
{
    const record = CreateLightRecord();
    record.flags = Tr2LightManager.FLAG_DEFAULT;
    record.color.set([ 1, 1, 1 ]);
    record.radius = 2;
    record.lightProfile = profile;
    return record;
}

/** A manager whose main view sees every light at full brightness: a frustum double extending the real class. */
function managerWithView()
{
    const manager = new Tr2LightManager();
    manager.SetViews([ new (class extends TriFrustum
    {
        IsSphereVisible__CenterRadius() { return true; }
        GetPixelSizeAccross__CenterRadius() { return 100; }
        GetPixelSizeAccrossEst__CenterRadius() { return 100; }
    })() ], null);
    return manager;
}

function packedProfileSlot(manager, lightIndex = 0)
{
    const data = manager._views[0].GetLightBufferData();
    const bits = new Uint32Array(data.buffer, data.byteOffset, data.length);
    return (bits[lightIndex * 12 + 7] >>> 16) >>> 4;
}

test("the texture array gates dimensions, reuses released slots, and rounds capacity", () =>
{
    const array = new Tr2TextureArray();
    const good = profileBitmap();

    assert.equal(array.GetWidth(), 0, "width is 0 before the first element (cpp:101-104)");

    const a = array.AddElement(good);
    assert.equal(a.IsValid(), true);
    assert.equal(a.GetElementIndex(), 0);
    assert.equal(array.GetWidth(), 1024);
    assert.equal(array.GetMipCount(), 11);
    assert.equal(array.GetArraySize(), 16, "capacity rounds up to the increment");

    // The dimension gate rejects a wrong mip count SILENTLY - an invalid
    // handle, exactly how a bad light profile fails to register in Carbon.
    const oneMip = new HostBitmap();
    oneMip.Create(1024, 1, 1, PixelFormat.PIXEL_FORMAT_R16_FLOAT);
    const rejected = array.AddElement(oneMip);
    assert.equal(rejected.IsValid(), false);
    assert.equal(rejected.GetElementIndex(), 0, "Carbon quirk: invalid handles report index 0");

    const b = array.AddElement(profileBitmap(9));
    assert.equal(b.GetElementIndex(), 1);
    assert.equal(array.GetElementCount(), 2);

    // Element data is copied in (Carbon memcpy, cpp:53): mutating the
    // source after the add must not reach the stored slice.
    const firstByte = array.GetElement(0).GetRawData()[1];
    good.GetRawData()[1] = firstByte ^ 0xff;
    assert.equal(array.GetElement(0).GetRawData()[1], firstByte);

    // Release frees the slot; the next add reuses it first-fit.
    a.Release();
    // Carbon counts slots, released ones included: m_elements.size() (cpp:91-94).
    assert.equal(array.GetElementCount(), 2);
    assert.equal(array.GetElement(0), null);
    const c = array.AddElement(profileBitmap(7));
    assert.equal(c.GetElementIndex(), 0, "first-fit reuse of the released slot");
    assert.equal(a.IsValid(), false, "released handles stay invalid");
    a.Release(); // idempotent
    assert.equal(c.IsValid(), true, "repeating release cannot invalidate the replacement handle");
    assert.ok(array.GetElement(c.GetElementIndex()), "reused slot survives the old handle's repeated release");
    assert.equal(b.IsValid(), true, "a peer handle remains valid");
    assert.ok(array.GetElement(b.GetElementIndex()), "a peer slice remains present");
    assert.equal(a.GetArray(), null, "released handle no longer retains its array");

    let changes = 0;
    const listener = { Changed() { changes += 1; } };
    array.OnTextureChange().RegisterListener(listener, listener.Changed);
    array.AddElement(profileBitmap(3));
    assert.equal(changes, 1);
    array.OnTextureChange().UnregisterListener(listener);
    array.AddElement(profileBitmap(4));
    assert.equal(changes, 1, "unsubscribed listeners stay quiet");
});

test("a prepared profile resource holds its slice and packs its slice index biased", () =>
{
    const manager = managerWithView();
    const resource = profileResource();

    // Carbon's DoPrepare takes the slice (Tr2LightProfileRes.cpp:95-99); the pack only reads it.
    const index = resource.GetTextureIndex();
    assert.ok(index >= 0, "prepared, the profile holds a slice of the shared array");

    manager.AddLight(lightWith(resource));
    manager.ResolveLightData();
    assert.equal(packedProfileSlot(manager), index + 1, "packed slot is the slice index biased by one");

    // A second manager shares the same process-wide array: same resource,
    // same slice, no second registration.
    const other = managerWithView();
    other.AddLight(lightWith(resource));
    other.ResolveLightData();
    assert.equal(packedProfileSlot(other), index + 1, "slices are process-wide");
    assert.equal(resource.GetTextureIndex(), index);
});

test("a profile the array refused packs no profile, where Carbon samples slice 0 (Tr2Light.cpp:145; fixes Carbon known defect CE-408)", () =>
{
    const manager = managerWithView();
    const resource = resourceIdentityFixture(new Tr2LightProfileRes(), "res:/lights/refused.ies");
    resource._DoPrepare();
    prepareResourceFixture(resource);

    manager.AddLight(lightWith(resource));
    manager.ResolveLightData();

    assert.equal(resource.GetTextureIndex(), -1, "a refused element reads -1");
    assert.equal(packedProfileSlot(manager), 0, "no profile");
});

test("unloading a profile releases its slice for reuse", () =>
{
    const array = Tr2LightManager.getLightProfileArray();
    const before = array.GetElementCount();

    const resource = profileResource();
    const manager = managerWithView();
    manager.AddLight(lightWith(resource));
    manager.ResolveLightData();
    const index = resource.GetTextureIndex();
    assert.equal(array.GetElementCount(), before + 1);

    resource.Shutdown();
    assert.equal(resource.GetTextureIndex(), -1, "unload releases the slice; with no element the index reads -1 (CE-408 fix)");
    assert.equal(array.GetElementCount(), before + 1, "the released slot is still counted (cpp:91-94)");
    assert.equal(array.GetElement(index), null, "but it holds nothing");

    // The freed slot is reused first-fit by the next profile.
    const next = profileResource(bakedProfilePayload(50));
    manager.Clear();
    manager.AddLight(lightWith(next));
    manager.ResolveLightData();
    assert.equal(next.GetTextureIndex(), index, "released slice reused");
    next.Shutdown();
});

test("the element handle class is exported for AL-side consumers", () =>
{
    assert.equal(typeof Tr2TextureArrayElement, "function");
});

// Regression: EveChildMesh.GetLights calls SetBrightnessMultiplier on every
// light every submission pass, and that is a SetValues which names no field.
// Before the guard, the settle re-resolved the profile each time and nulled it
// whenever no resource manager was installed - once per light per frame.

test("a per-frame brightness write does not throw away a light's profile", async () =>
{
  const { Tr2Light } = await import("../../npm/dist/trinity/index.js");
  const { composeStubResMan } = await import("../support/stubResMan.js");

  // This used to install a NULL manager, so an unwanted re-resolve showed up
  // as the profile being cleared - which proved the guard held only while
  // resolving was impossible. A composed manager that answers is the stronger
  // claim: the profile survives because nothing re-resolved.
  const stub = composeStubResMan();
  try
  {
    const light = new Tr2Light();
    const profile = { name: "profile" };
    light.lightProfile = profile;

    light.SetBrightnessMultiplier(0.5);
    assert.equal(light.lightProfile, profile, "a brightness write cleared the profile");

    light.SetBrightnessMultiplier(0.25);
    light._OnNotifyMember();
    assert.equal(light.lightProfile, profile, "a bare settle cleared the profile");

    assert.deepEqual(stub.requests, [], "nothing should have been asked of the manager");

    // Positive control: a path that HAS moved is resolved, and the manager
    // answers, so the light takes what it was handed.
    light.lightProfilePath = "res:/light/moved.lp";
    light.OnModified("lightProfilePath");
    assert.equal(stub.requests.at(-1)?.path, "res:/light/moved.lp", "a moved path was not acted on");
    assert.notEqual(light.lightProfile, profile, "the moved path kept the old profile");
  }
  finally
  {
    stub.restore();
  }
});

// Carbon's Tr2Light::Initialize hands any non-empty path to GetResource (Tr2Light.cpp:173-181). For " "
// NormalizeResPath copies the path unchanged (BlueFileUtil.cpp:61-65), so the key is " " plus "lp"; Lookup misses
// (MotherLode.cpp:132-140), the path has no dot so its whole text is the extension, no factory is found, the miss
// is logged and null comes back (BlueResMan.cpp:248-274). The light keeps a null profile and the load completes.
// res:/dx9/model/hangar/shared/fx/firstshipboarding/firstshipboarding_climax_small_lightrig.black authors this.
test("a lightProfilePath of one space loads with a null profile, as Carbon's does", async () =>
{
  const { Tr2SpotLight } = await import("../../npm/dist/trinity/index.js");
  const { blue } = await import("../../npm/dist/blue/index.js");
  const { BlueResMan } = await import("../../npm/dist/blue/index.js");
  const CcpLog = await import("../../npm/dist/global/logging/ccpLog.js");
  const { Fixture } = await import("../support/blackFixture.js");

  const f = new Fixture();
  const bytes = f.Finish(f.Object(1, "Tr2SpotLight", [ [ "lightProfilePath", f.W(" ") ] ]));
  const previous = blue.resMan;
  const messages = [];
  const echo = (channel, type, userData, message) => messages.push(message);
  CcpLog.RegisterLogEcho(echo);
  try
  {
    const resMan = new BlueResMan({ source: { Read() { return bytes; } } });
    blue.resMan = resMan;

    const light = await resMan.LoadObject("res:/data/space_profile_light.black");
    assert.equal(BeClasses.DynamicCast(light, Tr2SpotLight), light, "the load did not complete");
    assert.equal(light.lightProfilePath, " ");
    assert.equal(light.lightProfile, null);
    assert.equal(messages.filter(message => message.startsWith("No factory found for extension ( , lp)")).length, 1);
  }
  finally
  {
    CcpLog.UnregisterLogEcho(echo);
    blue.resMan = previous;
  }
});
