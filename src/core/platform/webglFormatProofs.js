import { COMPRESSED, UncompressedLayout } from "../../trinityal/webgl2/textureLayout.js";
import { PixelFormatFromCanonical } from "../../trinityal/consts/formats.js";
import { CreateProofBatch, CompareProofBatch, PROOF_SIZE } from "./formatProofs.js";

const VERTEX = `#version 300 es
void main() {
    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Compiles one probe program and retains each GL object for unconditional cleanup. */
function Program(gl, fragment, objects)
{
    const program = gl.createProgram(); objects.programs.push(program);
    for (const [ type, source ] of [ [ gl.VERTEX_SHADER, VERTEX ], [ gl.FRAGMENT_SHADER, fragment ] ])
    {
        const shader = gl.createShader(type); objects.shaders.push(shader);
        gl.shaderSource(shader, source); gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
}

/** Consumes all pending WebGL error flags without discarding their diagnostics. */
function ReadErrors(gl)
{
    const errors = [];
    for (let error = gl.getError(); error !== gl.NO_ERROR; error = gl.getError())
    {
        errors.push(`0x${error.toString(16)}`);
    }
    return errors;
}

/**
 * Proves 2D usages into one RGBA8 atlas with exactly one readPixels call.
 *
 * Enables the extensions each claimed case needs and deletes every GL object it creates. A failing case records its
 * error and the rest continue; shared setup errors, a lost context or a failed readback throw.
 *
 * @param {WebGL2RenderingContext} gl The probe's own context.
 * @param {Object<string, Object<string, boolean>>} claims Claimed support by canonical format name and usage.
 * @param {object} [options={}] Proof options.
 * @param {Object<string, Object<string, number>>} [options.tolerances] Byte tolerances by format and usage.
 * @returns {{formatProofs: object, readbacks: number, enabledExtensions: string[]}} The usage records by format and
 *   usage, the number of readbacks (0 or 1), and the extensions enabled.
 */
export function ProveWebGLFormats(gl, claims, options = {})
{
    const batch = CreateProofBatch(claims, options.tolerances);
    const objects = { textures: [], framebuffers: [], shaders: [], programs: [] };
    const enabledExtensions = [];
    const enable = name =>
    {
        if (enabledExtensions.includes(name)) return;
        if (!gl.getExtension(name)) throw new Error(`Claimed extension unavailable: ${name}`);
        enabledExtensions.push(name);
    };
    const texture = () => { const value = gl.createTexture(); objects.textures.push(value); return value; };
    const framebuffer = tex =>
    {
        const value = gl.createFramebuffer(); objects.framebuffers.push(value);
        gl.bindFramebuffer(gl.FRAMEBUFFER, value);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Proof framebuffer incomplete");
        return value;
    };
    try
    {
        if (!batch.cases.length) return { formatProofs: batch.results, readbacks: 0, enabledExtensions };
        gl.disable(gl.DITHER); gl.disable(gl.BLEND);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
        const output = texture();
        gl.bindTexture(gl.TEXTURE_2D, output);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, PROOF_SIZE, batch.cases.length * PROOF_SIZE);
        const target = framebuffer(output);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        const sampleProgram = Program(gl, `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D source;
uniform int tileY;
uniform int mode;
uniform bool linearSample;
out vec4 color;
void main() {
    ivec2 p = ivec2(gl_FragCoord.xy) - ivec2(0, tileY);
    vec4 v = linearSample ? texture(source, (vec2(p) + 0.75) / 32.0) : texelFetch(source, p, 0);
    if (mode == 1) v.rgb = log2(1.0 + abs(v.rgb)) / 16.0;
    if (mode == 2) v.rgb = 0.5 + sign(v.rgb) * log2(1.0 + abs(v.rgb)) / 32.0;
    if (mode == 3) v.r = v.r * 0.5 + 0.5;
    if (mode == 4) v.rg = v.rg * 0.5 + 0.5;
    if (mode == 5) v.rgb = v.rgb * 0.125 + 0.5;
    color = v;
}`, objects);
        const renderProgram = Program(gl, `#version 300 es
precision highp float;
uniform bool floating;
out vec4 color;
void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec3 v = vec3(p.x % 8, p.y % 8, (p.x + p.y) % 8);
    color = vec4(floating ? (v - 4.0) / 2.0 : v / 7.0, 1.0);
}`, objects);
        for (const entry of batch.cases)
        {
            // Shared setup errors invalidate the batch, not the first format.
            const pending = ReadErrors(gl);
            if (pending.length) throw new Error(`WebGL proof ${entry.index === 0 ? "setup" : "between-case"} errors: ${pending.join(", ")}`);
            try
            {
                const format = PixelFormatFromCanonical[entry.format];
                const compressed = COMPRESSED.get(format);
                const layout = compressed ? null : UncompressedLayout(gl, format, false);
                if (compressed) enable(compressed.extension);
                if (entry.usage === "filter" && entry.format.endsWith("32float")) enable("OES_texture_float_linear");
                if (entry.usage === "render" && entry.format.endsWith("float"))
                {
                    const available = gl.getSupportedExtensions();
                    enable(available.includes("EXT_color_buffer_float") ? "EXT_color_buffer_float" : "EXT_color_buffer_half_float");
                }
                const source = texture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, source);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, entry.usage === "filter" ? gl.LINEAR : gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, entry.usage === "filter" ? gl.LINEAR : gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                if (compressed) gl.compressedTexImage2D(gl.TEXTURE_2D, 0, compressed.internalFormat, 32, 32, 0, entry.fixture.data);
                else
                {
                    let data = entry.fixture.data;
                    if (layout.bgra)
                    {
                        data = data.slice();
                        for (let i = 0; i < data.length; i += 4) [ data[i], data[i + 2] ] = [ data[i + 2], data[i] ];
                    }
                    gl.texImage2D(gl.TEXTURE_2D, 0, layout.internalFormat, 32, 32, 0, layout.format, layout.type, entry.usage === "render" ? null : data);
                }
                if (entry.usage === "render")
                {
                    framebuffer(source); gl.viewport(0, 0, 32, 32); gl.useProgram(renderProgram);
                    gl.uniform1i(gl.getUniformLocation(renderProgram, "floating"), entry.format.endsWith("float"));
                    gl.drawArrays(gl.TRIANGLES, 0, 3);
                }
                gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, entry.index * 32, 32, 32); gl.useProgram(sampleProgram);
                gl.uniform1i(gl.getUniformLocation(sampleProgram, "source"), 0);
                gl.uniform1i(gl.getUniformLocation(sampleProgram, "tileY"), entry.index * 32);
                gl.uniform1i(gl.getUniformLocation(sampleProgram, "linearSample"), entry.usage === "filter");
                const name = entry.format;
                const mode = name === "bc6h-rgb-ufloat" ? 1 : name === "bc6h-rgb-float" ? 2
                    : name === "bc4-r-snorm" ? 3 : name === "bc5-rg-snorm" ? 4 : name.endsWith("float") ? 5 : 0;
                gl.uniform1i(gl.getUniformLocation(sampleProgram, "mode"), mode);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
                const errors = ReadErrors(gl);
                if (errors.length) throw new Error(`WebGL proof errors: ${errors.join(", ")}`);
            }
            catch (error)
            {
                entry.error = String(error.message ?? error);
                const errors = ReadErrors(gl);
                if (errors.length) entry.error += `; WebGL errors: ${errors.join(", ")}`;
            }
            if (gl.isContextLost()) throw new Error("WebGL proof context lost; stop GPU qualification");
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        const pixels = new Uint8Array(batch.cases.length * 32 * 32 * 4); // alloc: the read-back pixels, once per proof
        gl.readPixels(0, 0, 32, batch.cases.length * 32, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (gl.getError() !== gl.NO_ERROR) throw new Error("WebGL proof readback failed");
        return { formatProofs: CompareProofBatch(batch, pixels), readbacks: 1, enabledExtensions };
    }
    finally
    {
        for (const value of objects.framebuffers) gl.deleteFramebuffer(value);
        for (const value of objects.textures) gl.deleteTexture(value);
        for (const value of objects.programs) gl.deleteProgram(value);
        for (const value of objects.shaders) gl.deleteShader(value);
    }
}
