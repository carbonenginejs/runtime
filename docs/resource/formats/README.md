# Format subpaths

Status: Evolving  
Scope: `@carbonenginejs/runtime/resource/formats`
Audience: Users and integrators  
Summary: Maps every owned format subpath and how to choose a writer.

Every format extends `CjsFormat` and exposes the same static surface: `id`,
dotted `extensions`, an `outputs` map, `requestResponseType` and
`worker`. `getSupport()` is synchronous structural advice and always reports
`verified: false`; `verifySupport()` runs the real `readAsync()` path for one
exact output. The `CjsFormat` JSDoc and the module comment on
`src/resource/formats/index.js` cover the rest, including why formats are
decorator-free.

Route by extension, then select a declared representation with `emit`. For
audio/video requests, `outputStreams` uses Carbon's `StreamType` flags from
`@carbonenginejs/runtime/consts/media`; output declarations use that same enum.
`hasVideo` and `hasAudio` are derived checks over the flags. Container output
flags describe stream kinds the representation can carry, while inspection
reports the tracks actually present. Ogg inspection exposes each track's
`streamType`, the primary track's `streamType`, and the combined `outputStreams`
mask. ResMan consumes stream routing flags before invoking format probes and
decoders. MIME types and codec names remain format-specific strings.

Granny geometry retains its complete index stream in `indexBuffer`, including
triangles outside material groups. Each group’s `faces` is a typed view of that
same storage, and `firstElement` preserves its authored triangle offset. CMF
conversion and GPU upload keep these offsets; they do not concatenate groups.
Use the format’s `ToJSON`/`toJSON` conversion when plain JSON arrays are needed.
This representation does not change CPU geometry residency or ray-query policy.

## Import rule

Concrete formats are never imported or registered by the package root. Each
format is an explicit tree-shakeable subpath, registered by the caller:

```js
import { blue, CjsBlueResFileSystemCallback } from "@carbonenginejs/runtime/blue";
import { CjsMp4Format } from "@carbonenginejs/runtime/resource/formats/mp4";

blue.paths.RegisterFileSystem(new CjsBlueResFileSystemCallback(path => readBytes(path)));
blue.resMan.Register({ formats: [ CjsMp4Format ] });

const resource = blue.resMan.GetResource("res:/video/intro.mp4");
const video = await blue.resMan.Ready(resource);
```

Formats return decoded data. Native resource families adopt it in their load
hooks and retain it in family-owned fields, such as `TriTextureRes.loadedBitmap`
or `TriGeometryRes` mesh data. Plain data and cached object builders belong to
the manager; use `blue.resMan.GetResourcePayload(resource)` to inspect plain data.

## Geometry reader instances

CjsLibrary configures GR2 through one format instance per named registration.
The formats.gr2 and formats.gr2raw entries name CjsGr2Format, their options,
and routes containing extension, optional ex, and the receiving Res class.
Geometry enables missing bounds; the raw Granny profile keeps its own options.
One manager entry contains the receiving class and format instance.
GetFormat(extension, ex) reads that entry on blue.resMan; resource classes keep
no reader table. Profiles are fixed after registration; supply a fresh
configuration and manager when changing reader policy.

TriGrannyRes.Load(path) uses the ordinary background load and main prepare
queues and returns a promise for a boolean. Direct TriGeometryRes.Initialize
also resolves the configured reader. Missing registrations fail before opening
the source. Direct construction no longer requires an unrelated bare format
registration to make .gr2 readable.

An instance's GetWorkerRequest supplies its module, export, and cloneable
decode options. Worker decoding and in-place decoding call ReadDataAsync;
both call FinishRead once on the main thread. GR2 uses its native shared
projection with typed source channels and indices, preserving shared buffers.
The internal path does not select a JSON output. Public static reads and their
standalone emit choices remain available.

A registered read always returns plain data; the resource builds its own
objects from it. Callback options that cannot be cloned keep the read in place,
and workers: false disables workers for that registration. Shared source-cache
bytes are not detached.

CMF and CMF-raw remain declared but unrouted. GSF is state-machine data;
gr2Json is an output, not an independently registered file reader. Other
geometry importers retain their standalone APIs. Texture, effect and object
registrations retain their existing configuration while their instance
migration is pending.

## Black resource names

Black payload and JSON output preserve each field's exact file name and casing.
For example, `SSAO`, `N`, and `Primary` stay those names; they are not renamed to
`sSAO` or `n`, or folded into a `colors`/`materials` collection.

The registered classes' member declarations are the Black definition, for every
output: each field's codec comes from the declared Carbon type, so reading a
file needs the classes it holds to be registered (import their package). A
member declared `type.mat4.wrapped("TriMatrix")` (likewise
`vec3.wrapped("TriVector")`, `quat.wrapped("TriQuaternion")`,
`color.wrapped("TriColor")`) holds Carbon's embedded Blue math wrapper object
as its plain value: the wrapper's elements are read straight into it.

Runtime loading applies those exposed names through the registered class's
member declarations. A declaration may explicitly address a differently named
JavaScript member or an indexed storage slot. A wire field known to the decoder
but absent from the registered class is an error, rather than a silently skipped
value. Custom runtime adapters remain responsible for their own value handling.

## Writing Black objects

`BlackWriter` writes live registered objects directly to Carbon version 1
`.black` bytes. It is exported from `@carbonenginejs/runtime/blue/formats/black`
and `@carbonenginejs/runtime/blue`. It shares `IRootWriter`'s persisted-member
walk with the native YAML writer; it does not accept a values bag or require
Graph extraction. Objects loaded from Red and objects constructed by the
values reader use the same writer.

```js
import { BlackWriter } from "@carbonenginejs/runtime/blue/formats/black";
import { CjsByteWriter } from "@carbonenginejs/runtime/resource/format";

// Register the classes held by root before constructing or loading it.
const output = new CjsByteWriter();
const writer = new BlackWriter();
writer.WriteObjectToStream(root, {
    Write(bytes, size)
    {
        output.bytes(bytes.subarray(0, size));
        return size;
    }
});
const bytes = output.toBytes();
```

The sink is synchronous and receives byte chunks. File output through
`WriteObjectToFile` remains unported. Black objects are read through resMan's
`LoadObject`; this native writer is a separate class.

Members follow declared persisted order and omit factory defaults. Shared
object references retain their identity. `GetStrings()` and `GetWStrings()`
return copies of the most recent tables; `currentVersion` is `1`. Packed
records use their declared offsets and stride. JavaScript has no native
padding or pointer storage, so bytes outside declared fields are zeroed.
Re-emission need not match an original asset byte for byte: compare class,
value and reference topology after reading it.

Native limitations remain: string indices and table counts are 16-bit, false
sink-write results are not checked, and a reference to an object still being
read cannot be resolved by BlackReader. Emitting a root self-reference is
therefore not a supported round trip. This writer does not extend Black with
Graph-only value types or a new binary schema.


## BMP images

[The BMP format](bmp.md) provides Carbon-compatible uncompressed 24/32-bit reads,
BGRA/BGRX native saves, and normalized RGBA payload writing. It is registered by
the caller, like the other image formats.

## Choosing a writer

**Ask whether a format writes; do not probe for the method.** `inputs` is the
counterpart of `outputs`, and it is empty on every format that only reads:

```js
CjsPngFormat.canWrite();            // true
CjsGifFormat.canWrite();            // false - reads only
CjsJpegFormat.getInputCapability(); // { input: "rgba", lossy: true, ... }
```

`CjsJpegFormat`, `CjsPngFormat` and `CjsTgaFormat` accept the normalized RGBA
payload every image format decodes to (`{ width, height, data }`, honouring
`strideBytes` and `origin`), so any image reader pairs with any of these
writers:

```js
const rgba = await CjsPngFormat.readAsync(bytes, { emit: "rgba" });
const jpeg = CjsJpegFormat.write(rgba, { quality: 0.9 });
```

`write` is the one-shot static form; `Write` is the instance form.

| Writer | Lossless | Notes |
|---|---|---|
| `CjsJpegFormat.write` | no | `quality` 0..1 (default 0.9), `subsampling` `4:2:0` or `4:4:4`. No alpha. |
| `CjsPngFormat.write` | yes | Stored deflate blocks, so about the size of the raw pixels. |
| `CjsPngFormat.writeAsync` | yes | Compresses through `CompressionStream`. |
| `CjsTgaFormat.write` | yes | `compress` runs run-length encoding; works where `CompressionStream` does not. |

`lossy` is declared rather than inferred because a caller needs it before
choosing: JPEG is far smaller on photographs and renders, and destroys flat
colour, sharp edges and alpha. PNG and TGA are exact.

The geometry writers `CjsCmfFormat`, `CjsFbxFormat` and `CjsGr2Format` take a
native CMF graph by default (FBX and GR2 are written through CMF), with a
`shared` input for a shared geometry root; `CjsStlFormat` takes the shared root
directly. See [geometry interchange](geometry-interchange.md).

## Format map

| Format | Class | Import |
|---|---|---|
| Resource index CSV | `CjsResFileIndexFormat` | `@carbonenginejs/runtime/resource/formats/resfileindex` |
| ResourceGroup JSON / YAML interchange | `CjsResourceGroupFormat` | `@carbonenginejs/runtime/resource/formats/resourcegroup` |
| Black (`.black`) | `CjsBlackFormat` | `@carbonenginejs/runtime/blue/formats/black` |
| Wwise soundbank (`.bnk`) | `CjsBnkFormat` | `@carbonenginejs/runtime/resource/formats/bnk` |
| [BMP images](bmp.md) (`.bmp`) | `CjsBmpFormat` | `@carbonenginejs/runtime/resource/formats/bmp` |
| CMF (`.cmf`) | `CjsCmfFormat` | `@carbonenginejs/runtime/resource/formats/cmf` |
| DDS (`.dds`) | `CjsDdsFormat` | `@carbonenginejs/runtime/resource/formats/dds` |
| DXBC (shader bytecode) | `CjsDxbcFormat` | `@carbonenginejs/runtime/resource/formats/dxbc` |
| Compiled effect (`.sm_hi`, `.sm_lo`, `.sm_depth`) | `CjsCarbonEffectFormat` | `@carbonenginejs/runtime/resource/formats/carbonEffect` |
| Carbon WebGL effect package | `CjsWebglFormat` | `@carbonenginejs/runtime/resource/formats/webgl` |
| Carbon WebGPU effect package (`.carbonwebgpu`) | `CjsWebgpuFormat` | `@carbonenginejs/runtime/resource/formats/webgpu` |
| FBX (`.fbx`) | `CjsFbxFormat` | `@carbonenginejs/runtime/resource/formats/fbx` |
| FLAC (`.flac`) | `CjsFlacFormat` | `@carbonenginejs/runtime/resource/formats/flac` |
| FSD (`.fsdbinary`; legacy 32-bit and modern 64-bit cFSD) | `CjsFsdFormat` | `@carbonenginejs/runtime/resource/formats/fsd` |
| GIF (`.gif`) | `CjsGifFormat` | `@carbonenginejs/runtime/resource/formats/gif` |
| glTF (`.gltf`/`.glb`) | `CjsGltfFormat` | `@carbonenginejs/runtime/resource/formats/gltf` |
| Granny GR2/GSF (`.gr2`/`.gsf`) | `CjsGr2Format` | `@carbonenginejs/runtime/resource/formats/gr2` |
| IES photometry (`.ies`, TILT=NONE) | `CjsIESFormat` | `@carbonenginejs/runtime/resource/formats/ies` |
| JPEG (`.jpg`/`.jpeg`) | `CjsJpegFormat` | `@carbonenginejs/runtime/resource/formats/jpeg` |
| JSON (`.json`) | `CjsJsonFormat` | `@carbonenginejs/runtime/resource/formats/json` |
| JSON Lines (`.jsonl`) | `CjsJsonlFormat` | `@carbonenginejs/runtime/resource/formats/jsonl` |
| MP3 (`.mp3`) | `CjsMp3Format` | `@carbonenginejs/runtime/resource/formats/mp3` |
| MP4 (`.mp4`) | `CjsMp4Format` | `@carbonenginejs/runtime/resource/formats/mp4` |
| OBJ (`.obj`) | `CjsObjFormat` | `@carbonenginejs/runtime/resource/formats/obj` |
| Ogg (`.ogg`) | `CjsOggFormat` | `@carbonenginejs/runtime/resource/formats/ogg` |
| OpenType and TrueType fonts (`.otf`, `.ttf`; CFF outlines and hints, metrics and cmap) | `CjsOpenTypeFormat` | `@carbonenginejs/runtime/resource/formats/opentype` |
| Python pickle (`.pickle`, protocol 0 data subset) | `CjsPickleFormat` | `@carbonenginejs/runtime/resource/formats/pickle` |
| PNG (`.png`) | `CjsPngFormat` | `@carbonenginejs/runtime/resource/formats/png` |
| [PSD merged images](psd.md) (`.psd`) | `CjsPsdFormat` | `@carbonenginejs/runtime/resource/formats/psd` |
| Schema-bound containers (layout in a sibling schema) | `CjsSchemaBoundFormat` | `@carbonenginejs/runtime/resource/formats/schemabound` |
| SH probe sets (`.shp`, interior cells) | `CjsShpFormat` | `@carbonenginejs/runtime/resource/formats/shp` |
| SQLite 3 (`.sqlite`/`.db`) | `CjsSqliteFormat` | `@carbonenginejs/runtime/resource/formats/sqlite` |
| Client static data (`.static`, identification) | `CjsStaticFormat` | `@carbonenginejs/runtime/resource/formats/static` |
| STL (`.stl`) | `CjsStlFormat` | `@carbonenginejs/runtime/resource/formats/stl` |
| TGA (`.tga`) | `CjsTgaFormat` | `@carbonenginejs/runtime/resource/formats/tga` |
| Volume texture animation (`.vta`) | `CjsVtaFormat` | `@carbonenginejs/runtime/resource/formats/vta` |
| WAV (`.wav`) | `CjsWavFormat` | `@carbonenginejs/runtime/resource/formats/wav` |
| WebM (`.webm`) | `CjsWebmFormat` | `@carbonenginejs/runtime/resource/formats/webm` |
| WebP (`.webp`) | `CjsWebpFormat` | `@carbonenginejs/runtime/resource/formats/webp` |
| Wwise media (`.wem`) | `CjsWemFormat` | `@carbonenginejs/runtime/resource/formats/wem` |
| YAML (`.yaml`/`.yml`) | `CjsYamlFormat` | `@carbonenginejs/runtime/resource/formats/yaml` |

## Codecs

An encoding with no container of its own lives once under `resource/codecs`,
and every format that stores it calls the codec. A codec is importable the way
a format is, without the engine.

| Codec | Exports | Import |
|---|---|---|
| BC1-BC7 block compression and decompression | `compressBitmap`, `compressBitmapAsync`, `compressSurface`, `compressSurfaceAsync`, `compressionPixelFormat`, `getRawDataSize`, `selectCompression`, `decodeBlockSlice`, `canDecodeBlockSlice`, `bcDecompress` | `@carbonenginejs/runtime/resource/codecs/bcn` |

BC encoding ports libsquish 1.15 behind Carbon's `Tr2DxtCompressor` modes.
`decodeBlockSlice` follows BC; `bcDecompress` retains Carbon Metal's defects.
Async encoding queues `dds.compress` on `BeCallbackMan`, using workers or Update
mode. CjsLibrary registers `BCN_CALLBACK_MODULES`; the module is exported as
`@carbonenginejs/runtime/resource/codecs/bcn/compression-worker`.

Optional texture-load encoding defaults on. Supply `textureRole` through resource
load options; missing roles skip. `selectCompression` requires the selected
backend's exact format/usage proofs and enabled features. LOAD preferences stay
with reused caches; released/lost backend evidence cannot authorize encoding.
Failed jobs retain original bytes; cancellation publishes nothing. Authored
compressed assets keep their existing policy. Dynamic texture packs supply an
explicit pack role: R8/RG8 outputs may use BC4/BC5 after mip generation; wider
packs retain their uncompressed storage. The same evidence and lifetime gates apply.

Byte-level specifications that span several modules:
[Carbon effect container](carbon-effect-container.md),
[BitKnit2](bitknit2.md) and
[Carbon WebGPU WGSL set](webgpu/formats/carbon-webgpu.md). Donor licensing is
recorded in `format-notices/`.

The resource-index CSV, ResourceGroup YAML and their JSON persistence are specified in [resource-index formats](resource-index.md).

## Blue object formats

Black and Red belong to Blue. Their objects load through resMan's `LoadObject`,
whose `GetReaderForStream` reads a file with BlackReader when it has a Black
header and with YamlReader otherwise, as Carbon's resource manager does. These
readers do not import Trinity; callers supply the class registrations needed
for object hydration. `@carbonenginejs/runtime/blue/formats/black` exports
`BlackWriter`, and `CjsBlackFormat`, whose payload and JSON outputs read a Black
file's authored records as plain data. Red has no format of its own.
