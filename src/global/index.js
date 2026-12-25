/**
 * The global aggregate: browser-safe primitives shared by every runtime
 * domain (utilities, errors, Blue, constants, math, schema and model
 * families).
 *
 * What it imports and re-exports:
 * - `math/`, `logging/` and `statistics/` import nothing outside `global/`
 *   except focused browser-safe third-party primitives such as `gl-matrix`,
 *   and `utils/` re-exports the helpers resources owns (`#resource/format`);
 * - `data/` builds on Blue's exposure (`#schema`, `#exposure/*`), and
 *   `consts/` imports Blue's enum registry and `#resource/consts`;
 * - this aggregate also re-exports `blue/index.js`, Blue's path service and
 *   `CjsUnusedMethodError`.
 *
 * Rules for everything under `global/`:
 * - no import of another `@carbonenginejs/*` package;
 * - no Node built-ins or Node-only globals; a helper that needs a platform API
 *   (DecompressionStream and Response, TextEncoder and TextDecoder) throws an
 *   unsupported-environment error when it is missing, never a Node fallback;
 * - every public subpath stays importable on its own, and module evaluation
 *   does no environment-specific work.
 *
 * Code belongs here only when all of these hold: more than one runtime layer
 * needs it; it is useful without application, rendering, resource or domain
 * policy; it meets the rules above; its semantics are stable enough for broad
 * reuse; and owning it here removes duplicated behaviour rather than merely
 * shortening an import.
 *
 * The `is*` predicates return literal booleans; domain-specific checks stay
 * with their domain.
 */
export * as is from "#utils/is";
export * from "#utils/is";

export * as arrays from "#utils/arrays";
export * from "#utils/arrays";
export * as bytes from "#utils/bytes";
export * from "#utils/bytes";
export * as compression from "#utils/compression";
export * from "#utils/compression";
export * as json from "#utils/json";
export * from "#utils/json";
export * as lookup from "#utils/lookup";
export * from "#utils/lookup";
export * as object from "#utils/object";
export * from "#utils/object";
export * as path from "../blue/services/path.js";
export * from "../blue/services/path.js";
export * as text from "#utils/text";
export * from "#utils/text";
export * as validation from "#utils/validation";
export {
    assertPlainObject,
    assertNonEmptyString,
    assertSupportedVersion
} from "#utils/validation";
export * as errors from "#utils/errors";
export * from "#utils/errors";
export { CJS_UNUSED_METHOD, CjsUnusedMethodError } from "../blue/exposure/CjsUnusedMethodError.js";

export * from "../blue/index.js";

export * from "./data/index.js";

export * as constants from "./consts/index.js";
export * from "./consts/index.js";

export * as num from "#math/num";
export * as math from "#math";
export * from "#math/scalar";
export * as vec2 from "#math/vec2";
export * as vec3 from "#math/vec3";
export * as vec4 from "#math/vec4";
export * as quat from "#math/quat";
export * as color from "#math/color";
export * as mat3 from "#math/mat3";
export * as mat4 from "#math/mat4";

export * as box3 from "#math/box3";
export * as tri3 from "#math/tri3";
export * as lne3 from "#math/lne3";
export * as pln from "#math/pln";
export * as ray3 from "#math/ray3";
export * as sph3 from "#math/sph3";

export * as pool from "#math/pool";
export * as noise from "#math/noise";
export * as curve from "#math/curve";

export * as vertex from "#math/vertex";
export * as mesh from "#math/mesh";
export * as tangent from "#math/tangent";


/**
 * TypedArray
 * @typedef {Float64Array|Float32Array|Uint32Array|Uint16Array|Uint8Array|Uint8ClampedArray|Int32Array|Int16Array|Int8Array} TypedArray
 */
export * from "#utils/resfile";

export * as CcpLog from "#logging";
export * from "#logging";

export * from "./statistics/index.js";
