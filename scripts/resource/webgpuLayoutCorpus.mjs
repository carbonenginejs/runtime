// Checks that the bind-group layouts of every shipped effect the WebGPU translator builds survive the backend block:
// each dx11 .sm_depth under res:/graphics/effect.dx11/ is built for WebGPU in mode all, the bind groups of every
// layout of every translated body (counted once per shared pass unit) are written into a backend block and read
// back, as a package is read at run time, and every binding's descriptor (buffer, texture, sampler,
// storageTexture) must come back as the translator wrote it.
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

// tools-core now and then resets a connection (ECONNRESET, about one fetch in 540 over five runs), so a fetch that
// fails before its bytes arrive is tried again, up to three times, and each retry is named on stderr.
async function fetchBytes(name, url)
{
    for (let attempt = 1; ; attempt++)
    {
        let response;
        try
        {
            response = await fetch(url);
            if (response.ok) return new Uint8Array(await response.arrayBuffer());
        }
        catch (error)
        {
            if (attempt === 3) throw new Error(`${name}: ${error.message}`, { cause: error });
            console.error(`retrying ${name}: ${error.cause ? error.cause.code : error.message}`);
            continue;
        }
        throw new Error(`${name}: ${response.status}`);
    }
}

const listing = JSON.parse(new TextDecoder().decode(await fetchBytes("resfiles", `${base}/resfiles`)));
const paths = listing.filter((path) => /^res:\/graphics\/effect\.dx11\/.*\.sm_depth$/u.test(path)).sort();

const DESCRIPTORS = [ "buffer", "texture", "sampler", "storageTexture" ];
let built = 0, refused = 0, layouts = 0, bindings = 0;
const mismatches = [];
for (const path of paths)
{
    const bytes = await fetchBytes(path, `${base}/resources/${path.slice("res:/".length)}`);
    let effect;
    try
    {
        effect = CjsWebgpuFormat.buildEffect(bytes, { source: path, mode: "all" });
    }
    catch
    {
        refused++;
        continue;
    }
    built++;

    for (const unit of effect.backendBodySet.passUnits)
    {
        for (const layout of unit.layouts)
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
                            mismatches.push({ path, unit: unit.key, layout: layout.key, binding: written[index].binding, key, written: written[index][key], read: read[index][key] });
                        }
                    }
                }
            }
        }
    }
}

console.log(JSON.stringify({ effects: paths.length, built, refused, layouts, bindings, mismatches: mismatches.length }));
for (let index = 0; index < mismatches.length && index < 20; index++) console.log(JSON.stringify(mismatches[index]));
process.exitCode = mismatches.length === 0 ? 0 : 1;
