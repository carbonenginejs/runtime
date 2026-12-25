// The IO hubs' readers, registered as CjsLibrary's default configuration registers them, for tests that use the
// geometry, audio and font classes without starting the library. A host does the same through its configuration.
import { GeometryIO } from "../../npm/dist/resource/geometryio/GeometryIO.js";
import { AudioIO } from "../../npm/dist/resource/audioio/AudioIO.js";
import { FontIO } from "../../npm/dist/resource/fontio/FontIO.js";
import { CjsGr2Format } from "../../npm/dist/resource/formats/gr2/index.js";
import { CjsCmfFormat } from "../../npm/dist/resource/formats/cmf/index.js";
import { CjsWemFormat } from "../../npm/dist/resource/formats/wem/index.js";
import { CjsOpenTypeFormat } from "../../npm/dist/resource/formats/opentype/index.js";

GeometryIO.registerGeometryHandler(CjsGr2Format);
GeometryIO.registerGeometryHandler(CjsCmfFormat);
AudioIO.registerAudioHandler(CjsWemFormat);
FontIO.registerFontHandler(CjsOpenTypeFormat);
