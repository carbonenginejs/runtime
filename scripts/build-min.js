// The per-file Rollup build remains the package's default. This second entry
// bundles that already-transformed ESM graph, including its dependency code. The
// organization's packages are peers and stay bare imports.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { minifyOptions } from "./minify-options.js";
import { rewriteModuleUrls, usesModuleUrl } from "./lib/bundle-module-urls.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// npm/dist, or the staging directory build-npm-staged.js swaps in at the end.
const dist = path.join(root, process.env.CJS_NPM_OUT || "npm", "dist");
const outfile = path.join(dist, "carbonenginejs.min.js");
await build({
    ...minifyOptions,
    absWorkingDir: root,
    entryPoints: [path.join(dist, "index.js")],
    outfile,
    bundle: true,
    external: ["node:*", "@carbonenginejs/*"],
    plugins: [{
        name: "module-urls-relative-to-bundle",
        setup(build)
        {
            // Worker entries, callback modules and format worker declarations
            // name files through their module's URL; bundled, that URL is the
            // bundle's. scripts/lib/bundle-module-urls.js rebuilds each module's
            // own URL, which names the per-file tree shipped beside the bundle.
            build.onLoad({ filter: /\.js$/ }, async ({ path: file }) =>
            {
                const inDist = path.relative(dist, file);
                if (inDist.startsWith("..") || path.isAbsolute(inDist)) return undefined;
                const code = await fs.readFile(file, "utf8");
                if (!usesModuleUrl(code)) return undefined;
                const inputSourceMap = JSON.parse(await fs.readFile(`${file}.map`, "utf8"));
                const result = await rewriteModuleUrls(code, file, dist, inputSourceMap);
                return { contents: result.code, loader: "js", resolveDir: path.dirname(file) };
            });
        }
    }]
});
const bytes = await fs.readFile(outfile);
console.log(`carbonenginejs.min.js: ${bytes.length} bytes raw; ${gzipSync(bytes).length} bytes gzip`);
