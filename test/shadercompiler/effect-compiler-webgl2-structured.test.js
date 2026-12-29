import { test } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGL2 } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { CjsCarbonEffectReader } from "@carbonenginejs/resources/format";
import { readGlslBackendBlock } from "@carbonenginejs/resources/format";
import { Tr2BufferALWebgl2, DATA_TEXTURE_WIDTH } from "../../npm/dist/trinityal/webgl2/index.js";
import { ALResult, Tr2BufferDescriptionAL } from "../../npm/dist/trinityal/index.js";
import { Tr2CpuUsage, Tr2GpuUsage } from "../../npm/dist/trinityal/consts/index.js";
import { FakeRenderContext, FakeWebgl2 } from "../trinityal/webgl2/fakeWebgl2.js";

const SOURCE = `
struct Emitter
{
    float4 colour;
    float4 size;
};

StructuredBuffer<Emitter> Emitters : register( t3 );

struct VSOutput
{
    float4 position : SV_POSITION;
    float2 texCoord : TEXCOORD0;
};

VSOutput MainVS( float4 position : POSITION, float2 texCoord : TEXCOORD0 )
{
    VSOutput output;
    output.position = position;
    output.texCoord = texCoord;
    return output;
}

float4 MainPS( VSOutput input ) : SV_Target
{
    Emitter emitter = Emitters[(int)input.texCoord.x];
    return emitter.colour * emitter.size.x;
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 MainVS();
        PixelShader = compile ps_5_0 MainPS();
    }
}
`;

/** Compiles a source for WebGL2. */
function build(source)
{
    return CompileEffectFile("/fixture.fx", {
        read: path => path === "/fixture.fx" ? source : null,
        compilers: new Map([ [ Platform.PLATFORM_WEBGL2, session => new CjsFxEffectCompilerWebGL2(session) ] ]),
        defines: [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGL2)) ]
    });
}

/** Compiles the fixture for WebGL2 and reads its pixel stage back. */
function compile()
{
    const compiled = build(SOURCE);
    assert.ok(compiled.bytes, compiled.messages.join("\n"));
    const pass = new CjsCarbonEffectReader(new Uint8Array(compiled.bytes), { source: "/fixture.fx" }).readDescription(0).techniques[0].passes[0];
    return {
        pixel: new TextDecoder().decode(pass.stages.find(stage => stage.type === 1).shaderData.bytes),
        block: readGlslBackendBlock(pass.backendBlock.bytes)
    };
}

test("a pixel-stage structured buffer is the data texture the AL fills", () =>
{
    const { pixel, block } = compile();
    const binding = block.stages.pixel.bindings.find(item => item.kind === "structuredTexture");
    assert.deepEqual([ binding.registerIndex, binding.name, binding.strideBytes, binding.width ], [ 3, "sb3", 32, 2048 ]);
    assert.ok(pixel.includes("uniform highp usampler2D sb3;"));
});

test("each element row is one texel, addressed as the emitter and the AL address it", () =>
{
    const { pixel } = compile();
    assert.ok(pixel.includes("uintBitsToFloat(texelFetch(sb3, ivec2((index * 2 + 0) & 2047, (index * 2 + 0) >> 11), 0))"));
    assert.ok(pixel.includes("uintBitsToFloat(texelFetch(sb3, ivec2((index * 2 + 1) & 2047, (index * 2 + 1) >> 11), 0))"));
});

test("structured data textures count against the stage's 16 texture units", () =>
{
    const source = count =>
    {
        const indices = Array.from({ length: count }, (_, index) => index);
        return SOURCE
            .replace("StructuredBuffer<Emitter> Emitters : register( t3 );", indices.map(index => `StructuredBuffer<Emitter> Buffer${index} : register( t${index} );`).join("\n"))
            .replace("Emitter emitter = Emitters[(int)input.texCoord.x];", `Emitter emitter = Buffer0[0];${indices.slice(1).map(index => ` emitter.colour += Buffer${index}[0].colour;`).join("")}`);
    };
    assert.ok(build(source(16)).bytes, "sixteen fit");
    assert.throws(() => build(source(17)), /over WebGL2's 16/u);
});

// Structured buffers declared without a register, as Carbon's DynamicLighting.fxh declares LightIndexBuffer and
// LightBuffer: AutoAssignRegisters gives each a Metal SRV (`b`) register, and the pixel stage reads them through the
// same data texture as a `t` one. `Mixed` is no whole number of aligned texels, so it is read word by word.
const AUTO_SOURCE = `
struct Light
{
    float4 position;
    float4 color;
    float4 direction;
};

struct Mixed
{
    float3 normal;
    uint flags;
    int2 cell;
};

StructuredBuffer<uint> Indices <bool AutoRegister = true;>;
StructuredBuffer<Light> Lights <bool AutoRegister = true;>;
StructuredBuffer<Mixed> Mixeds <bool AutoRegister = true;>;

struct VSOutput
{
    float4 position : SV_POSITION;
    float2 texCoord : TEXCOORD0;
};

VSOutput MainVS( float4 position : POSITION, float2 texCoord : TEXCOORD0 )
{
    VSOutput output;
    output.position = position;
    output.texCoord = texCoord;
    return output;
}

float4 MainPS( VSOutput input ) : SV_Target
{
    uint node = Indices[(uint)input.texCoord.x];
    Light light = Lights[node];
    Mixed mixed = Mixeds[node];
    return light.color * light.position.x + float4(mixed.normal, mixed.flags + mixed.cell.y);
}

technique Main
{
    pass P0
    {
        VertexShader = compile vs_5_0 MainVS();
        PixelShader = compile ps_5_0 MainPS();
    }
}
`;

/** Compiles AUTO_SOURCE for WebGL2 and reads its pixel stage, its description textures and its block back. */
function compileAuto()
{
    const compiled = build(AUTO_SOURCE);
    assert.ok(compiled.bytes, compiled.messages.join("\n"));
    const pass = new CjsCarbonEffectReader(new Uint8Array(compiled.bytes), { source: "/fixture.fx" }).readDescription(0).techniques[0].passes[0];
    const stage = pass.stages.find(item => item.type === 1);
    return {
        pixel: new TextDecoder().decode(stage.shaderData.bytes),
        textures: stage.textures,
        block: readGlslBackendBlock(pass.backendBlock.bytes)
    };
}

test("a structured buffer declared without a register is a data texture at the register the stage data gives it", () =>
{
    const { pixel, textures, block } = compileAuto();
    const bindings = block.stages.pixel.bindings.filter(item => item.kind === "structuredTexture");
    // The AL binds `stage.resources[registerIndex]` (Tr2ResourceSetALWebgl2.js _PlaceUnits), which the effect fills
    // from the description's textures by register: each binding names its buffer by that register.
    const strides = { Indices: 4, Lights: 48, Mixeds: 24 };
    for (const [ name, strideBytes ] of Object.entries(strides))
    {
        const texture = textures.find(item => item.name.value === name);
        const binding = bindings.find(item => item.registerIndex === texture.registerIndex);
        assert.deepEqual(binding, { kind: "structuredTexture", registerIndex: texture.registerIndex, name: `sb${texture.registerIndex}`, strideBytes, format: "RGBA32UI", width: 2048 });
        assert.ok(pixel.includes(`uniform highp usampler2D sb${texture.registerIndex};`));
    }
    assert.equal(bindings.length, 3);
});

// The layout the fetches below must agree with is the AL's (runtime/src/trinityal/webgl2/Tr2BufferALWebgl2.js):
// a structured buffer (format UNKNOWN, no vertex or index usage, :236-238) is an RGBA32UI data texture, 16 bytes
// a texel (DataTextureLayout, :101-105); its bytes are copied in order, unpadded, into rows of
// DATA_TEXTURE_WIDTH = 2048 texels (_UploadShaderResource, :869-881). So word d of the buffer is channel d & 3 of
// texel d >> 2, at (texel & 2047, texel >> 11), and element i of a stride-S buffer starts at word i * S / 4.
test("a uint element is one word: channel d & 3 of texel d >> 2", () =>
{
    const { pixel, textures } = compileAuto();
    const sb = `sb${textures.find(item => item.name.value === "Indices").registerIndex}`;
    assert.ok(pixel.includes(`uint cjs_read_${sb}(int index)\n{\n    return texelFetch(${sb}, ivec2(((index * 1 + 0) >> 2) & 2047, (index * 1 + 0) >> 13), 0)[(index * 1 + 0) & 3];\n}`));
});

test("a struct of float4s reads a whole texel a member, as before", () =>
{
    const { pixel, textures } = compileAuto();
    const sb = `sb${textures.find(item => item.name.value === "Lights").registerIndex}`;
    assert.ok(pixel.includes(`    value.position = uintBitsToFloat(texelFetch(${sb}, ivec2((index * 3 + 0) & 2047, (index * 3 + 0) >> 11), 0));`));
    assert.ok(pixel.includes(`    value.color = uintBitsToFloat(texelFetch(${sb}, ivec2((index * 3 + 1) & 2047, (index * 3 + 1) >> 11), 0));`));
    assert.ok(pixel.includes(`    value.direction = uintBitsToFloat(texelFetch(${sb}, ivec2((index * 3 + 2) & 2047, (index * 3 + 2) >> 11), 0));`));
});

test("a struct that is not whole aligned texels reads each member word by word at its packed offset", () =>
{
    const { pixel, textures } = compileAuto();
    const sb = `sb${textures.find(item => item.name.value === "Mixeds").registerIndex}`;
    const word = d => `texelFetch(${sb}, ivec2(((index * 6 + ${d}) >> 2) & 2047, (index * 6 + ${d}) >> 13), 0)[(index * 6 + ${d}) & 3]`;
    assert.ok(pixel.includes(`    value.normal = uintBitsToFloat(uvec3(${word(0)}, ${word(1)}, ${word(2)}));`));
    assert.ok(pixel.includes(`    value.flags = ${word(3)};`));
    assert.ok(pixel.includes(`    value.cell = ivec2(uvec2(${word(4)}, ${word(5)}));`));
});

/** AUTO_SOURCE with two more buffers whose elements hold arrays: a float4 array, and a float array after a float2. */
const ARRAY_SOURCE = AUTO_SOURCE
    .replace("struct Mixed", "struct Kernel\n{\n    float4 taps[3];\n};\n\nstruct Weights\n{\n    float2 centre;\n    float side[2];\n};\n\nstruct Mixed")
    .replace("StructuredBuffer<Mixed> Mixeds <bool AutoRegister = true;>;", "StructuredBuffer<Mixed> Mixeds <bool AutoRegister = true;>;\nStructuredBuffer<Kernel> Kernels <bool AutoRegister = true;>;\nStructuredBuffer<Weights> Weightss <bool AutoRegister = true;>;")
    .replace("    return light.color", "    Kernel kernel = Kernels[0];\n    Weights weights = Weightss[node];\n    return kernel.taps[2] * weights.side[1] + light.color");

test("an array member reads each entry at its packed offset, a float4 entry a whole texel", () =>
{
    const compiled = build(ARRAY_SOURCE);
    assert.ok(compiled.bytes, compiled.messages.join("\n"));
    const pass = new CjsCarbonEffectReader(new Uint8Array(compiled.bytes), { source: "/fixture.fx" }).readDescription(0).techniques[0].passes[0];
    const stage = pass.stages.find(item => item.type === 1);
    const pixel = new TextDecoder().decode(stage.shaderData.bytes);
    const sb = name => `sb${stage.textures.find(item => item.name.value === name).registerIndex}`;

    assert.ok(pixel.includes("vec4[3] taps;"), "the struct keeps its array member");
    const kernels = sb("Kernels");
    for (let entry = 0; entry < 3; entry++)
        assert.ok(pixel.includes(`    value.taps[${entry}] = uintBitsToFloat(texelFetch(${kernels}, ivec2((index * 3 + ${entry}) & 2047, (index * 3 + ${entry}) >> 11), 0));`), `taps[${entry}]`);

    const weights = sb("Weightss");
    const word = d => `texelFetch(${weights}, ivec2(((index * 4 + ${d}) >> 2) & 2047, (index * 4 + ${d}) >> 13), 0)[(index * 4 + ${d}) & 3]`;
    assert.ok(pixel.includes(`    value.centre = uintBitsToFloat(uvec2(${word(0)}, ${word(1)}));`));
    assert.ok(pixel.includes(`    value.side[0] = uintBitsToFloat(${word(2)});`));
    assert.ok(pixel.includes(`    value.side[1] = uintBitsToFloat(${word(3)});`));
});

test("a vertex-stage element with a float4 array takes a block row an entry", () =>
{
    const source = SOURCE
        .replace("struct Emitter\n{\n    float4 colour;\n    float4 size;\n};", "struct Emitter\n{\n    float4 colour;\n    float4 taps[2];\n};")
        .replace("    output.position = position;", "    output.position = position * Emitters[0].taps[1];")
        .replace("    return emitter.colour * emitter.size.x;", "    return emitter.colour * emitter.taps[0].x;");
    const compiled = build(source);
    assert.ok(compiled.bytes, compiled.messages.join("\n"));
    const pass = new CjsCarbonEffectReader(new Uint8Array(compiled.bytes), { source: "/fixture.fx" }).readDescription(0).techniques[0].passes[0];
    const vertex = new TextDecoder().decode(pass.stages.find(item => item.type === 0).shaderData.bytes);
    const binding = readGlslBackendBlock(pass.backendBlock.bytes).stages.vertex.bindings.find(item => item.kind === "structuredUbo");
    assert.equal(binding.strideBytes, 48, "three rows an element");
    assert.ok(vertex.includes(`    value.colour = ${binding.name}.data[index * 3 + 0];`));
    assert.ok(vertex.includes(`    value.taps[0] = ${binding.name}.data[index * 3 + 1];`));
    assert.ok(vertex.includes(`    value.taps[1] = ${binding.name}.data[index * 3 + 2];`));
});

test("a structured buffer element that is not 32-bit scalars and vectors is refused", () =>
{
    const source = SOURCE.replace("float4 size;", "float4 size;\n    float4x4 transform;");
    assert.throws(() => build(source), /is not 32-bit scalars and vectors/u);
});

test("a structured buffer without a register is refused in the vertex stage", () =>
{
    const source = AUTO_SOURCE.replace("output.position = position;", "output.position = position * Lights[0].position.x;");
    assert.throws(() => build(source), /Lights has a register GLSL does not bind yet \(b\)/u);
});

/**
 * Where one generated reader finds element `element`'s values in an uploaded data texture: each
 * `value.<member> = ...;` line (or the one `return`), its fetches resolved to positions in the uploaded word array
 * by evaluating their address text as GLSL integer arithmetic, and its conversion.
 *
 * @param {string} pixel The stage.
 * @param {string} sb The data texture.
 * @param {number} element The element index.
 * @param {number} width The uploaded texture's width in texels.
 * @returns {{ member: string, positions: number[], as: string }[]} Each field's word positions, in component order.
 */
function fetchedPositions(pixel, sb, element, width)
{
    const start = pixel.indexOf(` cjs_read_${sb}(int index)`);
    const reader = pixel.slice(start, pixel.indexOf("\n}", start));
    const fetch = /texelFetch\((\w+), ivec2\((?:\(\(index \* (\d+) \+ (\d+)\) >> 2\) & 2047, \(index \* \2 \+ \3\) >> 13\), 0\)\[\(index \* \2 \+ \3\) & 3\]|\(index \* (\d+) \+ (\d+)\) & 2047, \(index \* \4 \+ \5\) >> 11\), 0\))/gu;
    const fields = [];
    for (const line of reader.split("\n"))
    {
        const assignment = /^ {4}(?:value\.(\w+) = |return (?!value;))(.*);$/u.exec(line);
        if (assignment === null)
        {
            continue;
        }
        const member = assignment[1] ?? "";
        const expression = assignment[2];
        const positions = [];
        for (const match of expression.matchAll(fetch))
        {
            assert.equal(match[1], sb);
            if (match[2] !== undefined)
            {
                const d = element * Number(match[2]) + Number(match[3]);
                positions.push(((d >> 13) * width + ((d >> 2) & 2047)) * 4 + (d & 3));
            }
            else
            {
                const t = element * Number(match[4]) + Number(match[5]);
                for (let channel = 0; channel < 4; ++channel)
                {
                    positions.push(((t >> 11) * width + (t & 2047)) * 4 + channel);
                }
            }
        }
        const as = expression.startsWith("uintBitsToFloat(") ? "float" : /^ivec\d\(/u.test(expression) ? "int" : "uint";
        fields.push({ member, positions, as });
    }
    return fields;
}

test("the generated readers find each element's values where the WebGL2 AL uploads them", () =>
{
    // The real upload (Tr2BufferALWebgl2 GetShaderResourceTexture, _UploadShaderResource) on a recording context.
    // There is no GPU here: this checks the readers' address text against the uploaded words, not GLSL execution.
    assert.equal(DATA_TEXTURE_WIDTH, 2048);
    const { pixel, textures } = compileAuto();
    // Each buffer spans more than one 2048-texel row, so the row term of the address is exercised.
    const buffers = [
        { name: "Indices", stride: 4, count: 9000, fields: [ [ "", "uint", 1 ] ] },
        { name: "Lights", stride: 48, count: 2100, fields: [ [ "position", "float", 4 ], [ "color", "float", 4 ], [ "direction", "float", 4 ] ] },
        { name: "Mixeds", stride: 24, count: 3000, fields: [ [ "normal", "float", 3 ], [ "flags", "uint", 1 ], [ "cell", "int", 2 ] ] }
    ];
    for (const { name, stride, count, fields } of buffers)
    {
        // Each element written as HLSL lays it out: packed, in member order.
        const value = (element, field, component) => (field * 4 + component + 1) * 100003 + element;
        const bytes = new DataView(new ArrayBuffer(stride * count));
        for (let element = 0; element < count; ++element)
        {
            let offset = element * stride;
            for (let field = 0; field < fields.length; ++field)
            {
                const [ , as, components ] = fields[field];
                for (let component = 0; component < components; ++component, offset += 4)
                {
                    const v = value(element, field, component);
                    if (as === "float") bytes.setFloat32(offset, v + 0.5, true);
                    else if (as === "int") bytes.setInt32(offset, -v, true);
                    else bytes.setUint32(offset, v, true);
                }
            }
        }

        const { gl, calls } = FakeWebgl2();
        const buffer = new Tr2BufferALWebgl2();
        const desc = Tr2BufferDescriptionAL.create__Stride(stride, count, Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.WRITE);
        assert.equal(buffer.Create(desc, new Uint8Array(bytes.buffer), FakeRenderContext(gl)), ALResult.S_OK);
        buffer.GetShaderResourceTexture();
        const upload = calls.find(call => call[0] === "texImage2D");
        assert.equal(upload[4], gl.RGBA32UI);
        const width = upload[5];
        const texels = new DataView(upload[10].buffer, upload[10].byteOffset, upload[10].byteLength);

        const sb = `sb${textures.find(item => item.name.value === name).registerIndex}`;
        for (const element of [ 0, 1, 2047, 2048, count - 1 ])
        {
            const read = fetchedPositions(pixel, sb, element, width);
            assert.equal(read.length, fields.length, `${name}: one line a field`);
            for (let field = 0; field < fields.length; ++field)
            {
                const [ member, as, components ] = fields[field];
                assert.deepEqual([ read[field].member, read[field].as, read[field].positions.length ], [ member, as, components ], `${name}.${member}`);
                for (let component = 0; component < components; ++component)
                {
                    const v = value(element, field, component);
                    const at = read[field].positions[component] * 4;
                    const got = as === "float" ? texels.getFloat32(at, true) : as === "int" ? texels.getInt32(at, true) : texels.getUint32(at, true);
                    assert.equal(got, as === "float" ? Math.fround(v + 0.5) : as === "int" ? -v : v, `${name}[${element}].${member}[${component}]`);
                }
            }
        }
        buffer.Destroy();
    }
});
