// Module URLs inside the single-file bundle (build-min.js).
//
// A module names files beside it through its own URL: a default worker entry
// (`new URL("./CjsResManWorker.js", import.meta.url)`), a callback module
// (`new URL("../compressionWorker.js", import.meta.url)`, or the module itself,
// `new URL(import.meta.url)`), and a format's worker declaration
// (`module: import.meta.url`). Bundled, every one of them would read the
// bundle's URL instead, which names nothing the worker can load. The per-file
// tree ships beside the bundle in dist, so each module's own URL is rebuilt
// from the bundle's: `import.meta.url` becomes
// `new URL("./<its path in dist>", import.meta.url).href`, and every URL the
// module derives from it resolves exactly as it did per file.
//
// Every `import.meta.url` is rewritten, not a hand list of files: a list
// missed three default worker URLs and four format declarations.
import path from "node:path";
import { transformAsync } from "@babel/core";

/**
 * Whether a module's code mentions `import.meta.url`, so the bundle must
 * rewrite it. A mention in a comment only costs a parse.
 *
 * @param {string} code Module source.
 * @returns {boolean}
 */
export function usesModuleUrl(code)
{
    return code.includes("import.meta.url");
}

/**
 * Rewrites each `import.meta.url` in a module to the module's own URL,
 * rebuilt from the URL of the bundle that holds it.
 *
 * @param {string} code Module source.
 * @param {string} file The module's path.
 * @param {string} root The directory the bundle sits in, which holds the per-file tree.
 * @param {object|null} [inputSourceMap=null] The module's source map.
 * @returns {Promise<{code: string, relative: string, count: number}>} The rewritten code, the
 *   module's path relative to the bundle, and how many `import.meta.url` were rewritten.
 */
export async function rewriteModuleUrls(code, file, root, inputSourceMap = null)
{
    const relative = "./" + path.relative(root, file).replaceAll("\\", "/");
    const rebuilt = new WeakSet();
    let count = 0;
    const result = await transformAsync(code, {
        filename: file, babelrc: false, configFile: false,
        inputSourceMap: inputSourceMap || undefined, sourceMaps: inputSourceMap ? "inline" : false,
        parserOpts: { plugins: [ [ "decorators", { version: "2023-11" } ] ] },
        plugins: [ ({ types: t }) => ({ visitor: {
            MemberExpression(p)
            {
                const { object, property, computed } = p.node;
                if (rebuilt.has(p.node) || computed || property.type !== "Identifier" || property.name !== "url"
                    || object.type !== "MetaProperty" || object.meta.name !== "import" || object.property.name !== "meta")
                {
                    return;
                }
                const bundleUrl = t.memberExpression(t.metaProperty(t.identifier("import"), t.identifier("meta")), t.identifier("url"));
                rebuilt.add(bundleUrl);
                p.replaceWith(t.memberExpression(t.newExpression(t.identifier("URL"), [ t.stringLiteral(relative), bundleUrl ]), t.identifier("href")));
                ++count;
            }
        } }) ]
    });
    return { code: result.code, relative, count };
}
