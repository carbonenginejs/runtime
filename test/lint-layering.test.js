import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { validateLayering } from "../scripts/layering.js";

const BASE_LAYERS = {
    "global/interfaces": { mayImport: [] },
    "global/utils": { mayImport: [] },
    resource: { mayImport: [ "global/interfaces", "global/utils" ] },
    trinity: { mayImport: [ "global/interfaces", "global/utils", "resource" ] },
    "trinityal/webgpu": { mayImport: [ "global/interfaces", "global/utils", "resource", "trinity" ] },
    "trinityal/webgl": { mayImport: [ "global/interfaces", "global/utils", "resource", "trinity" ] },
    core: { mayImport: [ "global/interfaces", "global/utils", "resource", "trinity", "trinityal/webgpu", "trinityal/webgl" ] },
    tools: { mayImport: [ "global/interfaces", "global/utils", "resource", "trinity", "trinityal/webgpu", "trinityal/webgl", "core" ] }
};

const BASE_IMPORTS = {
    "#interfaces": "./src/global/interfaces/index.js",
    "#interfaces/*": "./src/global/interfaces/*.js",
    "#trinity": "./src/trinity/index.js",
    "#trinityal/webgpu/*": "./src/trinityal/webgpu/*.js",
    "#trinityal/webgl/*": "./src/trinityal/webgl/*.js",
    "#trinityal/*": "./src/trinityal/*/index.js"
};

async function put(root, path, contents = "")
{
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, contents, "utf8");
}

async function fixture(t, options = {})
{
    const root = await mkdtemp(join(tmpdir(), "cjs-runtime-layering-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    const layers = structuredClone(options.layers ?? BASE_LAYERS);
    const surfaces = options.surfaces ?? { "index.js": { mayImport: [] } };
    const manifest = {
        name: "@carbonenginejs/runtime-test",
        type: "module",
        exports: { ".": "./src/index.js", ...(options.exports ?? {}) },
        imports: { ...BASE_IMPORTS, ...(options.imports ?? {}) },
        dependencies: { ...(options.dependencies ?? {}) }
    };

    await put(root, "package.json", JSON.stringify(manifest));
    await put(root, "layers.json", JSON.stringify({
        surfaces,
        resources: options.resources ?? { package: "@carbonenginejs/resources", standalone: [ "formats", "imageio" ] },
        externalImports: options.externalImports ?? [],
        externalDynamicImports: options.externalDynamicImports ?? [],
        layers
    }));
    await put(root, "src/index.js");
    for (const layer of Object.keys(layers)) await put(root, `src/${layer}/index.js`);
    for (const [ path, source ] of Object.entries(options.files ?? {})) await put(root, `src/${path}`, source);
    return root;
}

test("the checked-in runtime graph is valid", async () =>
{
    const result = await validateLayering();
    assert.deepEqual(result.problems, []);
});

test("the resources library: standalone subpaths from any layer, its other entries only where mayImport lists it", async t =>
{
    const layers = structuredClone(BASE_LAYERS);
    layers.trinity.mayImport.push("resources");
    const root = await fixture(t, {
        layers,
        dependencies: { "@carbonenginejs/resources": "*" },
        externalImports: [ "@carbonenginejs/resources" ],
        imports: { "#resource": "@carbonenginejs/resources", "#resource/*": "@carbonenginejs/resources/*", "#imageio": "@carbonenginejs/resources/imageio" },
        files: {
            "global/utils/index.js": `
                import "#resource/formats/gr2";
                import "#imageio";
                import "#resource/shader";
                import "@carbonenginejs/resources";
            `,
            "trinity/index.js": `
                import "#resource/shader";
                import "#resource";
            `
        }
    });
    const problems = (await validateLayering({ root })).problems;

    assert.deepEqual(problems, [
        `src/global/utils/index.js: "global/utils" may not import "resources"`,
        `src/global/utils/index.js: "global/utils" may not import "resources"`
    ], "global/utils reaches the shader compiler and the root; formats and ImageIO pass; trinity lists resources");
});

test("nested backend layers use the longest configured prefix and alias", async t =>
{
    const root = await fixture(t, {
        files: {
            "trinityal/webgpu/helper.js": "export const helper = true;",
            "trinityal/webgpu/index.js": `
                import "../../trinity/index.js";
                export * from "#interfaces";
                export { helper } from "#trinityal/webgpu/helper";
                await import("#trinity");
            `
        }
    });

    assert.deepEqual((await validateLayering({ root })).problems, []);
});

test("sibling backends, core, and tools remain forbidden backend dependencies", async t =>
{
    const root = await fixture(t, {
        files: {
            "trinityal/webgpu/index.js": `
                import "#trinityal/webgl/index";
                export * from "../../core/index.js";
                import "../../tools/index.js";
            `
        }
    });
    const problems = (await validateLayering({ root })).problems.join("\n");

    assert.match(problems, /"trinityal\/webgpu" may not import "trinityal\/webgl"/u);
    assert.match(problems, /"trinityal\/webgpu" may not import "core"/u);
    assert.match(problems, /"trinityal\/webgpu" may not import "tools"/u);
});

test("relative imports must resolve exactly inside src", async t =>
{
    const root = await fixture(t, {
        files: {
            "trinity/index.js": `
                import "../missing.js";
                export * from "../../outside.js";
            `
        }
    });
    const problems = (await validateLayering({ root })).problems.join("\n");

    assert.match(problems, /does not resolve exactly/u);
    assert.match(problems, /escapes src/u);
});

test("all static module forms are scanned and nonliteral dynamic imports fail", async t =>
{
    const root = await fixture(t, {
        files: {
            "trinityal/webgpu/index.js": `
                import {
                    value
                } from "../../core/index.js";
                import "../../tools/index.js";
                export {
                    value as other
                } from "../../core/index.js";
                export * from "../../tools/index.js";
                const literal = import("../../core/index.js");
                const target = "../../core/index.js";
                const dynamic = import(target);
            `
        }
    });
    const problems = (await validateLayering({ root })).problems.join("\n");

    assert.match(problems, /may not import "core"/u);
    assert.match(problems, /may not import "tools"/u);
    assert.match(problems, /dynamic import must use a literal module specifier/u);
});

test("reviewed external dynamic import sites are exact-file allowlisted", async t =>
{
    const root = await fixture(t, {
        externalDynamicImports: [ "resource/worker.js" ],
        files: {
            "resource/worker.js": "export const load = target => import(target);",
            "resource/other.js": "export const load = target => import(target);"
        }
    });
    const problems = (await validateLayering({ root })).problems.join("\n");

    assert.doesNotMatch(problems, /resource\/worker\.js: dynamic import/u);
    assert.match(problems, /resource\/other\.js: dynamic import must use a literal module specifier/u);
});

test("every conditional import-map branch is enforced", async t =>
{
    const root = await fixture(t, {
        imports: {
            "#conditional": {
                browser: "./src/trinity/index.js",
                default: "./src/core/index.js"
            }
        },
        files: {
            "trinityal/webgpu/index.js": "import '#conditional';"
        }
    });
    const problems = (await validateLayering({ root })).problems.join("\n");

    assert.match(problems, /may not import "core"/u);
});

test("layer configuration rejects unknown edges, self edges, and cycles", async t =>
{
    const layers = structuredClone(BASE_LAYERS);
    layers.resource.mayImport.push("resource", "missing", "trinity");
    const root = await fixture(t, { layers });
    const problems = (await validateLayering({ root })).problems.join("\n");

    assert.match(problems, /imports itself/u);
    assert.match(problems, /unknown layer "missing"/u);
    assert.match(problems, /cycle:/u);
});

test("package maps reject pseudo-comment keys and dangling wildcard roots", async t =>
{
    const root = await fixture(t, {
        exports: {
            "//comment": [],
            "./missing/*": "./src/not-there/*.js"
        },
        imports: {
            "//comment": []
        }
    });
    const problems = (await validateLayering({ root })).problems.join("\n");

    assert.match(problems, /exports has invalid key "\/\/comment"/u);
    assert.match(problems, /imports has invalid key "\/\/comment"/u);
    assert.match(problems, /\.\/missing\/\*.*does not exist/u);
});

test("aggregate surfaces use an exhaustive layer allow-list", async t =>
{
    const root = await fixture(t, {
        surfaces: { "index.js": { mayImport: [ "core" ] } },
        files: {
            "index.js": `
                export * from "./core/index.js";
                await import("./tools/index.js");
            `
        }
    });
    const problems = (await validateLayering({ root })).problems.join("\n");

    assert.match(problems, /surface "index\.js" may not import "tools"/u);
    assert.doesNotMatch(problems, /may not import "core"/u);
});

test("browser runtime source rejects Node built-ins and unapproved packages", async t =>
{
    const root = await fixture(t, {
        dependencies: { "gl-matrix": "^3.4.4" },
        externalImports: [ "gl-matrix" ],
        files: {
            "global/utils/index.js": `
                import "gl-matrix";
                import "left-pad";
                import "node:fs";
            `
        }
    });
    const problems = (await validateLayering({ root })).problems.join("\n");

    assert.doesNotMatch(problems, /external package "gl-matrix"/u);
    assert.match(problems, /external package "left-pad" is not allowed/u);
    assert.match(problems, /may not import Node built-in "node:fs"/u);
});
