// Checks that the bind-group layouts of every shipped effect the WebGPU translator builds survive the backend block:
// each dx11 .sm_depth under res:/graphics/effect.dx11/ is built for WebGPU, every layout's bind groups are written
// into a backend block and read back, as a package is read at run time, and every binding's descriptor (buffer,
// texture, sampler, storageTexture) must come back as the translator wrote it.
//   node scripts/resource/webgpuLayoutCorpus.mjs [--host http://127.0.0.1:5510] [--build latest]
// Needs tools-core. Builds from this checkout's src. Prints counts and res: paths only, never game bytes; exits 1 on
// a mismatch.
import { CjsWebgpuFormat } from "../../src/resource/formats/webgpu/index.js";
import { readBackendBlock, writeBackendBlock } from "../../src/resource/format/carbonEffect/carbonEffectBackendBlock.js";

const options = { host: "http://127.0.0.1:5510", build: "latest" };
const args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 2)
{
    const name = args[index].replace(/^--/u, "");
    if (!(name in options) || args[index + 1] === undefined) throw new Error(`usage: [--host <url>] [--build <build>]`);
    options[name] = args[index + 1];
}
const base = `${options.host}/eve/${options.build}`;

const listing = await fetch(`${base}/resfiles`);
if (!listing.ok) throw new Error(`resfiles: ${listing.status}`);
const paths = (await listing.json()).filter((path) => /^res:\/graphics\/effect\.dx11\/.*\.sm_depth$/u.test(path)).sort();

const DESCRIPTORS = [ "buffer", "texture", "sampler", "storageTexture" ];
let built = 0, refused = 0, layouts = 0, bindings = 0;
const mismatches = [];
for (const path of paths)
{
    const response = await fetch(`${base}/resources/${path.slice("res:/".length)}`);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    let effect;
    try
    {
        effect = CjsWebgpuFormat.buildEffect(new Uint8Array(await response.arrayBuffer()), { source: path, mode: "all" });
    }
    catch
    {
        refused++;
        continue;
    }
    built++;

    for (const layout of effect.wgsl.layouts)
    {
        layouts++;
        const block = readBackendBlock(writeBackendBlock({ bindGroups: layout.bindGroups, transforms: layout.transforms ?? [] }), { layoutKey: layout.key });
        for (let group = 0; group < layout.bindGroups.length; group++)
        {
            const written = layout.bindGroups[group].bindings, read = block.bindGroups[group].bindings;
            for (let index = 0; index < written.length; index++)
            {
                bindings++;
                for (const key of DESCRIPTORS)
                {
                    if (JSON.stringify(written[index][key]) !== JSON.stringify(read[index][key]))
                    {
                        mismatches.push({ path, layout: layout.key, binding: written[index].binding, key, written: written[index][key], read: read[index][key] });
                    }
                }
            }
        }
    }
}

console.log(JSON.stringify({ effects: paths.length, built, refused, layouts, bindings, mismatches: mismatches.length }));
for (let index = 0; index < mismatches.length && index < 20; index++) console.log(JSON.stringify(mismatches[index]));
process.exitCode = mismatches.length === 0 ? 0 : 1;
