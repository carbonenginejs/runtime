// The browser worker bundles, built from the built runtime into
// npm/dist/workers/ by `npm run build:npm` and published as
// `@carbonenginejs/runtime/workers/*`: the resource worker and the callback
// manager's worker, which composition passes to CjsLibrary (resMan.workerLoader,
// callbackMan.workerModule). Neither holds a format or a callback: each imports
// the module URL it is sent. The format bundles and the callback modules are
// `@carbonenginejs/resources/workers/*`, which a page serves and names in
// `callbackModules`. Consumers copy the bundles rather than bundling the entries
// again, so there is one build of each.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { shared } from "./rollup.browser-shared.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
// npm/dist, or the staging directory build-npm-staged.js swaps in at the end.
const dist = `${process.env.CJS_NPM_OUT || "npm"}/dist`;
const destination = path.join(root, dist, "workers");

/** The worker bundles, by output file name, and the built module each is bundled from. */
export const WORKER_BUNDLES = Object.freeze({
    "resource.worker.bundle.js": `${dist}/blue/worker/CjsResManWorker.js`,
    "callback-man.worker.bundle.js": `${dist}/blue/worker/blueCallbackManWorkerEntry.js`
});

export default Object.entries(WORKER_BUNDLES).map(([ output, input ]) => ({
    onwarn: shared.onwarn,
    plugins: shared.plugins,
    input: path.join(root, input),
    output: { file: path.join(destination, output), format: "esm", inlineDynamicImports: true }
}));
