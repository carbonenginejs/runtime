import { CjsPngFormat } from "#resource/formats/png";
import { CjsGr2Format } from "#resource/formats/gr2";
import { CjsCmfFormat } from "#resource/formats/cmf";
import { CjsWemFormat } from "#resource/formats/wem";
import { CjsOpenTypeFormat } from "#resource/formats/opentype";
import { CjsVtaFormat } from "#resource/formats/vta";
import { TriTextureRes } from "../trinity/resources/texture/TriTextureRes.js";
import { Tr2ImageRes } from "../trinity/resources/texture/Tr2ImageRes.js";
import { Tr2AtlasTexture } from "../trinity/core/Tr2AtlasTexture.js";
import { TriGeometryRes } from "../trinity/resources/geometry/TriGeometryRes.js";
import { Tr2EffectRes } from "../trinity/shader/Tr2EffectRes.js";
import { SolidColorTextureConstructor } from "../trinity/resources/procedural/SolidColorTextureConstructor.js";
import { CjsTextureArrayConstructor } from "../trinity/resources/texture/CjsTextureArrayConstructor.js";
import { CjsTexturePackConstructor } from "../trinity/resources/texture/CjsTexturePackConstructor.js";
import { CjsMeshConstructor } from "../trinity/resources/geometry/CjsMeshConstructor.js";
import { Tr2LightProfileRes } from "../trinity/resources/Tr2LightProfileRes.js";
import { TriGrannyRes } from "../trinity/resources/geometry/granny/TriGrannyRes.js";
import { Tr2GrannyStateRes } from "../trinity/resources/geometry/granny/Tr2GrannyStateRes.js";
import { Tr2SHProbeRes } from "../character/trinity/interior/Tr2SHProbeRes.js";
import { Tr2ClothingRes } from "../character/trinity/resources/Tr2ClothingRes.js";
import { CjsCharacterClothConstructor } from "../character/cloth/CjsCharacterClothConstructor.js";
import { BCN_CALLBACK_MODULES } from "#resource/codecs/bcn";
import { IMAGE_DECODE_CALLBACK_MODULES } from "#resource/imageio/decode-callbacks";
import { EFFECT_TRANSLATE_CALLBACK_MODULES } from "#resource/shader/effect-translate-job";

// Carbon stores these declarations with each Res class. CjsLibrary consumes
// this data through its existing configuration path; importing it registers nothing.
const textureExtensions = [...TriTextureRes.extensions, ...TriTextureRes.additionalExtensions]
  .filter(extension => !Object.hasOwn(TriTextureRes.unroutedExtensions, extension));
const imageExtensions = [...Tr2ImageRes.extensions, ...Tr2ImageRes.additionalExtensions]
  .filter(extension => !Object.hasOwn(Tr2ImageRes.unroutedExtensions, extension));
const atlasExtensions = Tr2AtlasTexture.extensions
  .filter(extension => !Object.hasOwn(Tr2AtlasTexture.unroutedExtensions, extension));
const shaderExtensions = [...Tr2EffectRes.extensions, ...Tr2EffectRes.additionalExtensions]
  .map(extension => extension.toLowerCase());
/**
 * The resource routes Carbon registers only in a Granny build (`#if WITH_GRANNY`, TriGeometryRes_Blue.cpp:18-20 and
 * TriGrannyRes.cpp:121-123; gsfraw under GSTATE_ENABLED, Tr2GrannyStateRes_Blue.cpp:5-18, Granny State being
 * Granny's). CjsLibrary registers them only when `geometryHandlers` holds a gr2 reader.
 */
export const GRANNY_EXTENSIONS = [ "gr2", "gr2raw", "gsfraw" ];

/**
 * Explicit Trinity resource defaults. Importing this data installs nothing. This is the one runtime module that
 * names the readers that are not MIT (gr2, wem, opentype): CjsLibrary injects them into their IO hubs, and a host
 * leaves one out with a null entry, as a build without its library.
 * Loaders remain with their resource owners; the effect translator and
 * application paths are supplied by the host. No service, worker or GPU device
 * is constructed.
 */
export const DefaultConfiguration = {
  extensions: {
    ...Object.fromEntries(textureExtensions.map(extension => [extension, TriTextureRes])),
    ...Object.fromEntries(imageExtensions.map(extension => [extension, Tr2ImageRes])),
    ...Object.fromEntries(atlasExtensions.map(extension => [extension, Tr2AtlasTexture])),
    ...Object.fromEntries(shaderExtensions.map(extension => [extension, Tr2EffectRes])),

    // Carbon: TriGeometryRes_Blue.cpp:18-21 declares gr2 and cmf; TriGrannyRes.cpp:121-123 declares gr2raw and
    // cmfraw. Each reads the granny file itself. CMF stays unrouted until its worker path and raw-resource
    // query/animation parity land.
    gr2: TriGeometryRes,
    gr2raw: TriGrannyRes,

    // Carbon: Tr2LightProfileRes_Blue.cpp:25-26. Profile strips are never compressed; the resource's load reads IES
    // photometry itself.
    ddslp: Tr2LightProfileRes,
    ieslp: Tr2LightProfileRes,

    // Carbon: Tr2GrannyStateRes_Blue.cpp:18. A Granny State graph, requested on ex "raw" (Tr2GStateAnimation.cpp:206).
    gsfraw: Tr2GrannyStateRes,

    // Carbon: Tr2SHProbeRes_Blue.cpp:15 at trinity 848a0e725~1, BLUE_REGISTER_RESOURCE_EXTENSION(L"shp"). An Incarna
    // cell's SH probes; the resource's load calls the .shp reader itself.
    shp: Tr2SHProbeRes,

    // A garment's cloth document, a .json file requested with "cloth" as Carbon's actor requested its APEX asset
    // (Apex/Tr2ClothingActor.cpp:72; Tr2ClothingRes_Blue.cpp:16 registered apbcloth, at trinity dbc510a98~1). The
    // resource's load calls the cloth reader itself.
    jsoncloth: Tr2ClothingRes
  },

  objectLoaders: {},

  // The loading object registers resMan's GetReaderForStream for .black, .red and .yaml; a host adds its own
  // builders here.
  objectBuilders: {},

  resourceConstructors: {
    color: SolidColorTextureConstructor,
    texturearray: CjsTextureArrayConstructor,
    texturepack: CjsTexturePackConstructor,
    mesh: CjsMeshConstructor,
    // dynamic:/cloth/<mesh>/<source .gr2>: a garment's cloth data built in the browser.
    cloth: CjsCharacterClothConstructor
  },

  imageHandlers: {
    bmp: TriTextureRes.extensionFormats.bmp,
    png: CjsPngFormat,
    vta: CjsVtaFormat
  },

  // The IO hubs' readers, registered as imageio's are; a null entry registers nothing.
  geometryHandlers: {
    gr2: CjsGr2Format,
    cmf: CjsCmfFormat
  },
  audioHandlers: {
    wem: CjsWemFormat
  },
  fontHandlers: {
    opentype: CjsOpenTypeFormat
  },

  // BeCallbackMan's callback modules, by callback name; see
  // BlueCallbackMan.RegisterCallbackModule.
  callbackModules: { ...BCN_CALLBACK_MODULES, ...IMAGE_DECODE_CALLBACK_MODULES, ...EFFECT_TRANSLATE_CALLBACK_MODULES },

  // BeCallbackMan's worker entry: `workerModule` overrides the default one, for bundled builds. How it starts
  // (workers, thread count, main-thread slice) is its settings (BlueCallbackMan's `callbackMan*`).
  callbackMan: {},

  // Which effect tree shipped containers come from (`source`, e.g. "dx11"),
  // which backend they are prepared for (`target`, e.g. "webgpu"), the
  // translator between them, the shader model `/effect/` paths resolve to, and
  // whether translation is per permutation on demand or all at load. Committed
  // once, at startup: Tr2EffectRes.CommitBackend and SetEffectPathDefaults.
  effects: {},

  fileSources: {},
  paths: {},
  // Where writers write (CjsBlueResOutputs), as `paths` says where reads come from.
  outputs: {},
  // resMan's providers (`motherLode`, `source`, `mainThreadLoader`, `workerLoader`) and its `autoPurgePolicy`; its
  // budgets are settings (`resMan*`, registered on blue.resMan).
  resMan: {},
  backends: {}
};
