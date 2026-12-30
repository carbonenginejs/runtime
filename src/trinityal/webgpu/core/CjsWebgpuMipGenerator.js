// Not Carbon: WebGPU has no mip generator. Carbon's backends call the API's
import { meta } from "#schema";
// own - D3D11 GenerateMips, Metal's blit encoder `generateMipmaps`
// (Tr2TextureALMetal.mm:795-805, MetalWorkQueue GenerateMipMaps) - and this is
// what the WebGPU AL does in their place: each level rendered from the one
// above with a linear sampler, which is the 2x2 box those filters apply.

const SHADER = /* wgsl */ `
struct Varyings
{
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs(@builtin(vertex_index) index: u32) -> Varyings
{
    // One triangle covering the target.
    let corner = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
    var out: Varyings;
    out.position = vec4<f32>(corner * 2.0 - 1.0, 0.0, 1.0);
    out.uv = vec2<f32>(corner.x, 1.0 - corner.y);
    return out;
}

@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;

@fragment
fn fs(in: Varyings) -> @location(0) vec4<f32>
{
    return textureSampleLevel(source, linearSampler, in.uv, 0.0);
}
`;

/** WebGPU's `GPUShaderStage.COMPUTE`, spelled out: a headless test has no such global. */
const COMPUTE_STAGE = 4;

/** DX12's mip-generation thread-group edge (`dx12/Utilities.h`, GenerateMipsResources::ThreadGroupSize). */
const UNORDERED_ACCESS_GROUP_SIZE = 8;

/**
 * DX12's unordered-access mip kernel (`Tr2TextureALDx12.cpp:231-450`) for
 * one storage format: each texel of a mip from the mip above.
 *
 * @param {string} format The `GPUTextureFormat` the mips are stored in.
 * @returns {string} The WGSL.
 */
function unorderedAccessShader(format)
{
  return /* wgsl */ `
@group(0) @binding(0) var source: texture_2d_array<f32>;
@group(0) @binding(1) var destination: texture_storage_2d_array<${format}, write>;

@compute @workgroup_size(${UNORDERED_ACCESS_GROUP_SIZE}, ${UNORDERED_ACCESS_GROUP_SIZE}, 1)
fn main(@builtin(global_invocation_id) id: vec3<u32>)
{
    let size = textureDimensions(destination);
    if (id.x >= size.x || id.y >= size.y)
    {
        return;
    }

    // DX12 samples the mip above at the output texel's centre, (id + 0.5) / outSize,
    // with a linear, clamped sampler (dx12/Utilities.cpp:1672-1686). 32-bit float
    // formats are not filterable in WebGPU, so the sample is taken by hand: the four
    // source texels around that point, clamped to the edge, mixed by the bilinear weights.
    let sourceSize = vec2<i32>(textureDimensions(source));
    let position = (vec2<f32>(id.xy) + 0.5) / vec2<f32>(size) * vec2<f32>(sourceSize) - 0.5;
    let corner = floor(position);
    let weight = position - corner;
    let base = vec2<i32>(corner);
    let last = sourceSize - vec2<i32>(1);
    let layer = i32(id.z);
    let c00 = textureLoad(source, clamp(base, vec2<i32>(0), last), layer, 0);
    let c10 = textureLoad(source, clamp(base + vec2<i32>(1, 0), vec2<i32>(0), last), layer, 0);
    let c01 = textureLoad(source, clamp(base + vec2<i32>(0, 1), vec2<i32>(0), last), layer, 0);
    let c11 = textureLoad(source, clamp(base + vec2<i32>(1, 1), vec2<i32>(0), last), layer, 0);
    textureStore(destination, id.xy, layer, mix(mix(c00, c10, weight.x), mix(c01, c11, weight.x), weight.y));
}
`;
}

/** Renders a texture's mip chain on a command encoder, one level from the one above. */
export class CjsWebgpuMipGenerator
{
  /** The WebGPU device the mips are rendered with. */
  _device = null;

  /** The blit shader module, made on first use. */
  _module = null;

  /** The linear sampler the blit reads the larger mip with, made on first use. */
  _sampler = null;

  /** Pipelines by render format. */
  _pipelines = new Map();

  /** DX12's unordered-access pipelines by storage format. */
  _unorderedAccessPipelines = new Map();

  /**
   * Per texture, each mip's pass descriptor, bind group and group counts on the
   * unordered-access path, made on first use: CACAO regenerates its mips every
   * frame, and its textures persist until a resize replaces them.
   *
   * @type {WeakMap<GPUTexture, Array<{descriptor: object, bindGroup: GPUBindGroup, groupsX: number, groupsY: number, layers: number}>>}
   */
  _unorderedAccessMips = new WeakMap();

  /**
   * Per texture, each layer's and mip's render pass descriptor and bind group on the render path, made on first use,
   * as the unordered-access path keeps its records: a texture whose mips are regenerated every frame makes no views
   * or bind groups again.
   *
   * @type {WeakMap<GPUTexture, Array<{descriptor: object, bindGroup: GPUBindGroup}>>}
   */
  _renderMips = new WeakMap();

  /**
   * Per destination texture, the resample pass descriptor and bind group, and the source they read: a destination
   * resampled into every frame from the same source makes no views or bind groups again.
   *
   * @type {WeakMap<GPUTexture, {source: GPUTexture, descriptor: object, bindGroup: GPUBindGroup}>}
   */
  _resamples = new WeakMap();

  /**
   * @param {GPUDevice} device The device the textures belong to.
   */
  constructor(device)
  {
    this._device = device;
  }

  /**
   * Encodes every level below the top for every layer.
   *
   * @param {GPUCommandEncoder} commandEncoder Encoder outside any pass.
   * @param {GPUTexture} texture A 2D, array or cube texture with RENDER_ATTACHMENT and TEXTURE_BINDING usage.
   * @returns {void}
   */
  Encode(commandEncoder, texture)
  {
    const pipeline = this._Pipeline(texture.format);
    const mips = this._renderMips.get(texture) ?? this._RenderMips(texture, pipeline);

    for (let i = 0; i < mips.length; i += 1)
    {
      const pass = commandEncoder.beginRenderPass(mips[i].descriptor);

      pass.setPipeline(pipeline);
      pass.setBindGroup(0, mips[i].bindGroup);
      pass.draw(3);
      pass.end();
    }
  }

  /**
   * Makes a texture's records for the render path: for each layer, and each mip below the top, a bind group sampling
   * the mip above and a pass rendering into the mip.
   *
   * @param {GPUTexture} texture The texture.
   * @param {GPURenderPipeline} pipeline The pipeline for its format.
   * @returns {Array<object>} The records, layer by layer, each from mip 1.
   */
  _RenderMips(texture, pipeline)
  {
    const layers = texture.depthOrArrayLayers;
    const mips = [];

    for (let layer = 0; layer < layers; layer += 1)
    {
      const view = (level) => texture.createView({
        dimension: "2d",
        baseMipLevel: level,
        mipLevelCount: 1,
        baseArrayLayer: layer,
        arrayLayerCount: 1
      });
      for (let mip = 1; mip < texture.mipLevelCount; mip += 1)
      {
        mips.push({
          descriptor: {
            label: `Tr2TextureAL mip ${mip} layer ${layer}`,
            colorAttachments: [ { view: view(mip), loadOp: "clear", storeOp: "store", clearValue: [ 0, 0, 0, 0 ] } ]
          },
          bindGroup: this._device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: view(mip - 1) },
              { binding: 1, resource: this._sampler }
            ]
          })
        });
      }
    }
    this._renderMips.set(texture, mips);
    return mips;
  }

  /**
   * Encodes every level below the top on DX12's unordered-access path
   * (`Tr2TextureALDx12.cpp:231-450`): one compute pass per mip, over every
   * layer at once, reading the mip above and writing the mip through a storage
   * view. The texture is written in place, as DX12 does with a resource that
   * already has a UAV.
   *
   * @param {GPUCommandEncoder} commandEncoder Encoder outside any pass.
   * @param {GPUTexture} texture A 2D, array or cube texture with STORAGE_BINDING and TEXTURE_BINDING usage.
   * @returns {void}
   */
  EncodeUnorderedAccessPath(commandEncoder, texture)
  {
    const pipeline = this._UnorderedAccessPipeline(texture.format);
    const mips = this._unorderedAccessMips.get(texture) ?? this._UnorderedAccessMips(texture, pipeline);

    for (let i = 0; i < mips.length; i += 1)
    {
      const mip = mips[i];
      const pass = commandEncoder.beginComputePass(mip.descriptor);

      pass.setPipeline(pipeline);
      pass.setBindGroup(0, mip.bindGroup);
      pass.dispatchWorkgroups(mip.groupsX, mip.groupsY, mip.layers);
      pass.end();
    }
  }

  /**
   * Makes a texture's mip records for the unordered-access path: for each mip
   * below the top, a bind group reading the mip above and writing the mip
   * through 2d-array views of every layer, and the groups covering it.
   *
   * @param {GPUTexture} texture The texture.
   * @param {GPUComputePipeline} pipeline The pipeline for its format.
   * @returns {Array<object>} The records, one per mip from 1.
   */
  _UnorderedAccessMips(texture, pipeline)
  {
    const layers = texture.depthOrArrayLayers;
    const view = (level) => texture.createView({
      dimension: "2d-array",
      baseMipLevel: level,
      mipLevelCount: 1,
      baseArrayLayer: 0,
      arrayLayerCount: layers
    });
    const mips = [];

    for (let mip = 1; mip < texture.mipLevelCount; mip += 1)
    {
      mips.push({
        descriptor: { label: `Tr2TextureAL mip ${mip}` },
        bindGroup: this._device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: view(mip - 1) },
            { binding: 1, resource: view(mip) }
          ]
        }),
        groupsX: Math.ceil(Math.max(1, texture.width >> mip) / UNORDERED_ACCESS_GROUP_SIZE),
        groupsY: Math.ceil(Math.max(1, texture.height >> mip) / UNORDERED_ACCESS_GROUP_SIZE),
        layers
      });
    }
    this._unorderedAccessMips.set(texture, mips);
    return mips;
  }

  /**
   * DX12's unordered-access pipeline for one storage format, made on first use.
   * Its layout reads the source as unfilterable float, so a 32-bit float
   * texture needs no float32-filterable.
   *
   * @param {string} format The `GPUTextureFormat` the mips are stored in.
   * @returns {GPUComputePipeline} The cached pipeline for that format.
   */
  _UnorderedAccessPipeline(format)
  {
    let pipeline = this._unorderedAccessPipelines.get(format);

    if (pipeline) return pipeline;

    const label = `Tr2TextureAL mip generator ${format}`;
    const bindGroupLayout = this._device.createBindGroupLayout({
      label,
      entries: [
        { binding: 0, visibility: COMPUTE_STAGE, texture: { sampleType: "unfilterable-float", viewDimension: "2d-array" } },
        { binding: 1, visibility: COMPUTE_STAGE, storageTexture: { access: "write-only", format, viewDimension: "2d-array" } }
      ]
    });

    pipeline = this._device.createComputePipeline({
      label,
      layout: this._device.createPipelineLayout({ label, bindGroupLayouts: [ bindGroupLayout ] }),
      compute: { module: this._device.createShaderModule({ label, code: unorderedAccessShader(format) }), entryPoint: "main" }
    });
    this._unorderedAccessPipelines.set(format, pipeline);
    return pipeline;
  }

  /**
   * Resamples the top level of one 2D texture into another of any size: the blit pass the mips use, from the source to
   * the destination. At half size each destination texel's centre is the corner four source texels share, so one
   * linear sample is their exact average. Ours: the render-scale upscaling technique's dispatch
   * (CjsRenderScaleUpscalingContext.Dispatch).
   *
   * @param {GPUCommandEncoder} commandEncoder Encoder outside any pass.
   * @param {GPUTexture} source The texture read, with TEXTURE_BINDING usage and a filterable format.
   * @param {GPUTexture} destination The texture written, with RENDER_ATTACHMENT usage.
   * @returns {void}
   */
  EncodeResample(commandEncoder, source, destination)
  {
    const pipeline = this._Pipeline(destination.format);
    let record = this._resamples.get(destination);

    if (record === undefined || record.source !== source)
    {
      const level = texture => texture.createView({ dimension: "2d", baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer: 0, arrayLayerCount: 1 });
      record = {
        source,
        descriptor: { label: "Tr2TextureAL resample", colorAttachments: [ { view: level(destination), loadOp: "clear", storeOp: "store", clearValue: [ 0, 0, 0, 0 ] } ] },
        bindGroup: this._device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [ { binding: 0, resource: level(source) }, { binding: 1, resource: this._sampler } ] })
      };
      this._resamples.set(destination, record);
    }

    const pass = commandEncoder.beginRenderPass(record.descriptor);
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, record.bindGroup);
    pass.draw(3);
    pass.end();
  }

  /**
   * The downsample pipeline for one render format, made on first use.
   *
   * @param {string} format The `GPUTextureFormat` the pipeline renders to.
   * @returns {GPURenderPipeline} The cached pipeline for that format.
   */
  _Pipeline(format)
  {
    let pipeline = this._pipelines.get(format);

    if (pipeline) return pipeline;

    this._module ??= this._device.createShaderModule({ label: "Tr2TextureAL mip generator", code: SHADER });
    this._sampler ??= this._device.createSampler({ label: "Tr2TextureAL mip generator", minFilter: "linear", magFilter: "linear" });

    pipeline = this._device.createRenderPipeline({
      label: `Tr2TextureAL mip generator ${format}`,
      layout: "auto",
      vertex: { module: this._module, entryPoint: "vs" },
      fragment: { module: this._module, entryPoint: "fs", targets: [ { format } ] },
      primitive: { topology: "triangle-list" }
    });
    this._pipelines.set(format, pipeline);
    return pipeline;
  }
}


meta.define("CjsWebgpuMipGenerator")(CjsWebgpuMipGenerator);
