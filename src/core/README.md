# Core configuration

Status: Stable  
Scope: `@carbonenginejs/runtime/core`  
Audience: Runtime integrators  
Summary: Compose existing resource registrations and settings through CjsLibrary.

There is one library, the exported `cjs`; a second `CjsLibrary` throws. It holds each
domain's root: `cjs.blue` (the global `blue`), `cjs.trinity` (the global `trinity`),
`cjs.backend` (`CjsLibraryBackend`), `cjs.sof` (`CjsLibrarySOF`, the SOF's door),
`cjs.audio` (`CjsAudMan`), `cjs.graphics` (`CjsLibraryGraphics`, the main view's graphics settings) and
`cjs.character` (`CjsAvatarFactory`). Importing it and constructing it start nothing. A host decides
the options it passes to `cjs.Initialize`, when it calls it, and when it calls
`cjs.Tick()` from its own frame loop.

`DefaultConfiguration` is explicit JavaScript data containing classes and reader
functions. Keep the defaults as one literal object with every entry written out,
not generated maps, spreads or registration helper calls.

`Initialize({ library, ...settings })` splits the two. `library` is the startup orchestration: the configuration
sections (`paths`, `backends`, `fileSources`, ...) beside the backend inputs `canvas`, `alphaMode` and
`preference`. Each supplied section's entries overlay the defaults' (no deep merge), are validated, and are not
retained or read back. Every other key is a setting, as `blue.settings.SetValues` takes it: a category key holding
`{ <name>: value }`, or a setting name directly, since names are unique. `blue.settings.GetValues()` gives the same
shape back, values held for settings not yet registered included, so a saved configuration goes straight back in.
`AcquireBackend` takes the same options.

```js
await cjs.Initialize({
  library: { canvas, paths: { res: fileSystem } },
  resources: { resManCacheSize: 512 * 1024 * 1024 },
  shadowQuality: 2
});
```

It writes the settings into `blue.settings` first, so the backend is made under them, picks and realizes the backend
(`cjs.backend`, whose decision handler may patch the configuration), runs the registrations on
Blue's owners, commits the effect and texture-load policies, starts Blue, starts
Trinity on the backend's device, then the SOF, audio and character roots. After it,
settings change through `cjs.blue.settings` and file systems through
`cjs.blue.paths`; there is no configuration readback. `Shutdown` ends Trinity, the
backend and the audio; Blue's services stay alive.

The `graphics` settings (`antiAliasingQuality`, `shadowQuality`, `liveReflections`, ...) are the main view's.
Once its driver has a scene, the host calls `cjs.graphics.SetMainDriver(driver)`, and again when it gives the driver
another scene. From then on a change through `cjs.settings` reaches the view at once, except `shaderModel`, which the
library reads when it starts. Another scene's driver is configured on the driver itself.

`fileSources` is a library section, for example:

```js
await cjs.Initialize({ library: { fileSources: { res: [
  { root: "https://files.example/overrides/" },
  { root: "https://files.example/stored/", indices: ["https://indices.example/resfileindex.txt"] }
] } } });
```

Each entry registers one filesystem, in array order. Roots and index locations
are complete HTTP(S) URLs. A source without `indices` reads by logical path and
reports no files through `FileExists`. An indexed source reads each index in
order, with later entries replacing earlier entries for the same path, and reads
bytes at its root plus the stored name. Published index paths remain `res:/`;
the filesystem maps a configured protocol to that vocabulary. Index loading
finishes before Blue and the domain roots start. `AcquireBackend` validates the
same option but does not load indices or register filesystems.

The host supplies already-composed indices. Library does not rebuild overlays,
resource groups or appfileindex, and `fileSources` has no byte-storage option.
Existing host filesystems and their storage setup stay on `blue.paths`.
Startup failure propagates without rolling back earlier registrations.

The library's SOF door reads its catalogue lazily by default: its start reads
generic.black, and each DNA fetches only the records it needs, through resMan.
`Fetch` routes DNA to `cjs.sof` and everything else to resMan; `awaitResources`
waits through resMan's `Watch`. A host must pump Blue while awaiting resources;
Fetch does not create another loop.

Supported entry shapes are the existing owner inputs: `extensions` classes (a
resource class, which reads its own bytes, or `CjsLoadingObject` for an object
route), function-valued `objectLoaders`/`objectBuilders` (the loading object's
readers; a builder they return has `IBlueObjectBuilder`'s `CreateObjectWithYield`, a generator, as LoadObject builds
with it), and `resourceConstructors` classes (constructed
with the chosen manager) or prepared instances. `imageHandlers` contains codec
classes; `paths` contains prepared filesystem instances; `resMan` contains its
providers (`motherLode`, `source`, `mainThreadLoader`, `workerLoader`) and `autoPurgePolicy`, while its budgets are
settings (`resMan*`, category `resources`); `backends` contains per-backend request objects. `effects` names the effect tree shipped
containers come from (`source`), the backend they are prepared for (`target`),
the translator between them and the `permutations` mode; it
is applied once at startup through `Tr2EffectRes.CommitBackend` and
`SetEffectPathDefaults`, and changing it needs a new page, because a resource
holds one container per path. `callbackModules` maps callback names to the
module URLs `BeCallbackMan` imports them from (by default the BC encoder's and
the image decoder's), registered before it starts. `callbackMan` holds `workerModule`, a bundled worker entry in
place of the default, which applies once per page, when it first starts; how it starts (workers, thread count, the
main-thread slice) is its settings (`callbackMan*`). No provider factory or lifecycle is added.

Validation happens before anything is applied. Owners can still fail, including
after mutation: the original error propagates and nothing is rolled back.

An existing extension route captures its loader; existing resource handles keep
their captured route. Provider instances, including plain source/loader objects,
remain exact borrowed references.
