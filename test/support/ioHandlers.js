// The IO hubs' readers, registered as CjsLibrary's default configuration registers them, for tests that use the
// geometry, audio and font classes without starting the library. A host does the same through its configuration.
import { GeometryIO } from "@carbonenginejs/resources/geometryio";
import { AudioIO } from "@carbonenginejs/resources/audioio";
import { FontIO } from "@carbonenginejs/resources/fontio";
import { CjsGr2Format } from "@carbonenginejs/resources/formats/gr2";
import { CjsCmfFormat } from "@carbonenginejs/resources/formats/cmf";
import { CjsWemFormat } from "@carbonenginejs/resources/formats/wem";
import { CjsOpenTypeFormat } from "@carbonenginejs/resources/formats/opentype";

GeometryIO.registerGeometryHandler(CjsGr2Format);
GeometryIO.registerGeometryHandler(CjsCmfFormat);
AudioIO.registerAudioHandler(CjsWemFormat);
FontIO.registerFontHandler(CjsOpenTypeFormat);
