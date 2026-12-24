// Source: trinity/trinityal/include/Tr2ShaderProgramAL.h
//
// The linked-program half of Carbon's shader pair. The rationale shared with
// its partner - why these exist at all, why bytecode here is WGSL text rather
// than DXBC, and why fields are public and Carbon-named - is recorded in the
// head comment of CjsWebgpuShaderAL.js, which several other files already cite.
import { meta } from "#schema";
import { Tr2ALMemoryType } from "#consts/graphics";
import { ALResult, Tr2RegisterMapAL } from "#trinityal";
import { ShaderType } from "#consts/render-context";
import { WEBGPU_STAGE_NAME } from "./CjsWebgpuShaderAL.js";
import { ForgetBindingResource } from "./core/bindingIndex.js";

/**
 * WebGPU's `GPUShaderStage` bit for each stage name the backend block uses.
 *
 * Spelled out rather than read from `globalThis.GPUShaderStage` because a
 * headless test has no such global and the values are spec constants.
 */
const STAGE_VISIBILITY = Object.freeze({ vertex: 1, fragment: 2, compute: 4 });

/**
 * WebGPU's per-stage binding limits, each with the layout entries that count
 * toward it (the WebGPU spec's "exceeds the binding slot limits").
 */
const PER_STAGE_LIMITS = Object.freeze([
  [ "maxSampledTexturesPerShaderStage", binding => Boolean(binding.texture) ],
  [ "maxSamplersPerShaderStage", binding => Boolean(binding.sampler) ],
  [ "maxStorageTexturesPerShaderStage", binding => Boolean(binding.storageTexture) ],
  [ "maxStorageBuffersPerShaderStage", binding => Boolean(binding.buffer) && (binding.buffer.type === "storage" || binding.buffer.type === "read-only-storage") ],
  [ "maxUniformBuffersPerShaderStage", binding => Boolean(binding.buffer) && (binding.buffer.type ?? "uniform") === "uniform" ]
]);

/** A monotonic program identity, for the pipeline cache. */
let nextProgramId = 1;

/**
 * The layout half of a binding, the part two stages must agree on.
 *
 * @param {object} binding A stage binding.
 * @returns {string} A comparable key.
 */
function LayoutKey(binding)
{
  return JSON.stringify([
    binding.resourceKind,
    binding.registerSpace,
    binding.registerIndex,
    binding.buffer ?? null,
    binding.texture ?? null,
    binding.storageTexture ?? null,
    binding.sampler ?? null
  ]);
}

/**
 * A `Tr2ShaderProgramAL` linking compiled stages.
 *
 * Carbon's program is what a PSO description names, and its stub records which
 * stages were supplied as a mask. WebGPU has no link step - a render pipeline
 * takes the vertex and fragment modules directly - so this holds the stages and
 * answers for them, which is the part the pipeline description needs.
 *
 * THE PIPELINE LAYOUT IS BUILT HERE, AT CREATE, FROM THE STAGES. That is
 * DX12's shape exactly: `Tr2ShaderProgramAL::Create` walks each stage's
 * signature and merges its registers into one root signature
 * (`dx12/Tr2ShaderProgramALDx12.cpp:220-252`), and Metal's merges each stage's
 * resource mask the same way (`Tr2ShaderProgramALMetal.mm:67`). WebGPU's root
 * signature is a `GPUPipelineLayout`, and its per-stage input is the binding
 * list each `CjsWebgpuShaderAL` decoded from the block on its signature.
 *
 * This is what lets a draw resolve a pipeline from BOUND STATE: a bound program
 * carries its own layout, so nothing downstream needs the effect package the
 * program was read from. Before this the program held modules and nothing else,
 * and the layout lived only in a package the abstraction layer had no route to.
 *
 * Register maps retain signature order before physical WebGPU bindings merge.
 *
 * Carbon: Tr2ShaderProgramAL (trinity/trinityal/include/Tr2ShaderProgramAL.h:33)
 */
export class CjsWebgpuShaderProgramAL
{
  /** m_shaders, in the order given. */
  _shaders = [];

  /**
   * The linked shader of each stage, by `ShaderType`, or null: Metal's per-stage `m_vertexFunction`,
   * `m_fragmentFunction` and `m_computeFunction` (Tr2ShaderProgramALMetal.h:44-46), filled at Create.
   */
  _shadersByType = new Array(ShaderType.SHADER_TYPE_COUNT).fill(null); // alloc: one slot per stage, refilled by Create

  /** The program's register map, built from its shaders; empty until created and after destruction. */
  _registerMap = new Tr2RegisterMapAL();

  /**
   * Returns the dense register map built from the linked shader signatures.
   *
   * @implemented
   * @returns {Tr2RegisterMapAL} The register map; empty until created and after destruction.
   */
  GetRegisterMap()
  {
    return this._registerMap;
  }

  /**
   * A process-unique identity, which is what the pipeline cache keys on.
   *
   * Metal hashes the function POINTERS into its pipeline key
   * (`MetalWorkQueue.mm:1610-1611`); an id is the same thing in a language
   * without addresses. Zero until Create.
   */
  _id = 0;

  /** The merged bindings, one entry per `(group, binding)` slot. */
  _bindings = [];

  /**
   * The device buffers of the stages' own constants (CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL), filled once; their
   * bindings name them as `deviceBuffer`.
   */
  _constantBuffers = [];

  /** The render context the program was created on, which releases its buffers; null until Create. */
  _renderContext = null;

  /** `GPUBindGroupLayout` per group, contiguous from group zero. */
  _bindGroupLayouts = [];

  /** The `GPUPipelineLayout`, this backend's root signature; null until Create. */
  _pipelineLayout = null;

  /** Metal's `m_iaInputs`: the vertex stage's pipeline inputs. */
  _inputs = [];

  /**
   * Links the shaders into a program.
   *
   * The stages arrive as `Tr2ShaderAL` values, as Metal's `::Tr2ShaderAL*`
   * array does, and each one's implementation is read as Metal reads
   * `shader->m_shader` (`Tr2ShaderProgramALMetal.mm:63-70`).
   *
   * @adapted
   * @param {object[]} values The `Tr2ShaderAL` stages to link.
   * @param {number} count How many of them to link.
   * @param {object} renderContext The context to link against.
   * @returns {number} An `ALResult` value.
   */
  Create(values, count, renderContext)
  {
    this.Destroy();

    if (!renderContext || !renderContext.IsValid()) return ALResult.E_INVALIDCALL;
    if (count === 0) return ALResult.E_INVALIDARG;

    const shaders = values.slice(0, count).map(value => value.TrinityALImpl_GetObject());

    // A program with an uncompiled stage would fail at pipeline creation with a
    // message about the pipeline, not the shader. Refuse where the cause is.
    //
    // Two shaders of the SAME stage are refused for the same reason, and every
    // Carbon backend does it: the stub and Metal by bitmask
    // (`Tr2ShaderProgramALStub.cpp:35-48`, `Tr2ShaderProgramALMetal.mm:40-53`),
    // DX11 per slot. Without it a duplicate linked silently and `GetModuleFor`
    // returned whichever `find` reached first - unpredictable, and invisible
    // until a pipeline drew with the wrong stage.
    let stages = 0;
    for (const shader of shaders)
    {
      if (!shader || !shader.IsValid()) return ALResult.E_INVALIDARG;

      const bit = 1 << shader.GetType();
      if ((stages & bit) !== 0) return ALResult.E_INVALIDARG;
      stages |= bit;
    }

    // MERGE BY SLOT, AS DX12 MERGES BY REGISTER. A binding two stages both
    // read appears in both stage lists; it becomes ONE layout entry visible to
    // both. Two stages claiming one slot with different layouts is a container
    // defect, refused here where the cause is rather than at pipeline creation.
    const merged = new Map();

    for (const shader of shaders)
    {
      const visibility = STAGE_VISIBILITY[WEBGPU_STAGE_NAME[shader.GetType()]] ?? 0;

      for (const binding of shader.GetBindings())
      {
        const slot = `${binding.group}:${binding.binding}`;
        const existing = merged.get(slot);

        if (existing)
        {
          if (existing.layoutKey !== LayoutKey(binding)) return ALResult.E_INVALIDARG;
          existing.visibility |= visibility;
          continue;
        }

        merged.set(slot, { ...binding, visibility, layoutKey: LayoutKey(binding) });
      }
    }

    const bindings = Array.from(merged.values())
      .sort((left, right) => left.group - right.group || left.binding - right.binding);
    const groupCount = bindings.length ? bindings[bindings.length - 1].group + 1 : 0;

    // THE DEVICE OBJECTS ARE MADE HERE, as DX12 serialises and creates its root
    // signature inside Create (`:262-289`). An absent group index gets an
    // empty layout: WebGPU pipeline layouts are positional.
    const webgpu = renderContext.GetWebgpu();
    if (!webgpu) return ALResult.E_INVALIDCALL;

    const device = webgpu.GetDevice();

    // A LAYOUT THE DEVICE CANNOT HOLD IS REFUSED HERE. WebGPU would make an
    // invalid bind group layout, and every command buffer holding a pipeline
    // built on it fails to submit: the whole frame, not the one draw.
    for (const stage of Object.values(STAGE_VISIBILITY))
    {
      for (const [ limit, counts ] of PER_STAGE_LIMITS)
      {
        const used = bindings.filter(binding => (binding.visibility & stage) !== 0 && counts(binding)).length;

        if (used > device.limits[limit]) return ALResult.E_INVALIDARG;
      }
    }

    const bindGroupLayouts = [];

    for (let group = 0; group < groupCount; group += 1)
    {
      bindGroupLayouts.push(device.createBindGroupLayout({
        label: `Tr2ShaderProgramAL.group${group}`,
        entries: bindings
          .filter(binding => binding.group === group)
          .map(binding => ({
            binding: binding.binding,
            visibility: binding.visibility,
            // A UNIFORM SLOT IS DYNAMIC, by the backend's decision and not the
            // container's. Constant buffers are bound out of a per-frame arena
            // at (page, offset), as Metal's are (`MetalWorkQueue.mm:2656-2659`,
            // `setVertexBufferOffset:`), and WebGPU spells a per-draw offset as
            // a dynamic offset on the layout. The container's `hasDynamicOffset`
            // is not consulted: it describes nothing the AL does not decide.
            ...(binding.buffer
              ? { buffer: binding.buffer.type === "uniform" ? { ...binding.buffer, hasDynamicOffset: true } : binding.buffer }
              : {}),
            ...(binding.texture ? { texture: binding.texture } : {}),
            ...(binding.storageTexture ? { storageTexture: binding.storageTexture } : {}),
            ...(binding.sampler ? { sampler: binding.sampler } : {})
          }))
      }));
    }

    for (const binding of bindings)
    {
      if (!binding.constants) continue;

      const handle = webgpu.CreateDeviceBuffer({
        label: "Tr2ShaderProgramAL.constants", size: binding.constants.byteLength, usage: webgpu.GetBufferUsage().STORAGE
      });
      webgpu.WriteDeviceBuffer(handle, binding.constants);
      this._constantBuffers.push(handle);
      binding.deviceBuffer = webgpu.GetDeviceBuffer(handle);
    }
    this._renderContext = renderContext;

    this._pipelineLayout = device.createPipelineLayout({
      label: "Tr2ShaderProgramAL.layout",
      bindGroupLayouts
    });
    this._bindGroupLayouts = bindGroupLayouts;
    this._bindings = bindings;
    this._shaders = shaders.slice();
    for (let i = 0; i < shaders.length; i++) this._shadersByType[shaders[i].GetType()] = shaders[i];
    this._registerMap = new Tr2RegisterMapAL({ shaders });
    const vertexShader = shaders.find(shader => shader.GetType() === ShaderType.VERTEX_SHADER);
    this._inputs = vertexShader ? vertexShader.GetInputs() : [];
    this._id = nextProgramId;
    nextProgramId += 1;

    return ALResult.S_OK;
  }

  /**
   * Whether the program linked.
   *
   * @implemented
   * @returns {boolean} True while it holds shaders.
   */
  IsValid()
  {
    return this._shaders.length > 0;
  }

  /**
   * Ours: WebGPU programs need no link, so a valid program is ready.
   *
   * @returns {boolean} Whether the program is valid.
   */
  IsGood()
  {
    return this.IsValid();
  }

  /**
   * The identity a pipeline cache keys this program under.
   *
   * @returns {string|null} A stable string, or null before Create.
   */
  GetIdentity()
  {
    return this._id ? `program:${this._id}` : null;
  }

  /**
   * The merged bind-group declarations, sorted by group then binding.
   *
   * @returns {object[]} One entry per `(group, binding)` slot.
   */
  GetBindings()
  {
    return this._bindings;
  }

  /**
   * Metal's `GetInputs`: the vertex stage's pipeline inputs.
   *
   * @implemented
   * @returns {object[]} The vertex shader's inputs; empty without a vertex stage.
   */
  GetInputs()
  {
    return this._inputs;
  }

  /**
   * The colour locations the pixel stage writes, or null without a pixel
   * stage (a depth-only program has no fragment targets at all).
   *
   * @returns {number[]|null} The written locations.
   */
  GetFragmentOutputs()
  {
    const pixel = this._shaders.find(shader => shader.GetType() === ShaderType.PIXEL_SHADER);

    return pixel ? pixel.GetOutputs() : null;
  }

  /**
   * The colour locations whose UNORM override the pixel stage declares
   * (CjsWebgpuShaderAL.GetUnormTargetOverrides), empty without a pixel stage.
   *
   * @returns {number[]} The locations.
   */
  GetUnormTargetOverrides()
  {
    const pixel = this._shaders.find(shader => shader.GetType() === ShaderType.PIXEL_SHADER);

    return pixel ? pixel.GetUnormTargetOverrides() : [];
  }

  /**
   * Whether the pixel stage declares the coverage-discard override.
   *
   * @returns {boolean} False without a pixel stage.
   */
  HasCoverageDiscardOverride()
  {
    const pixel = this._shaders.find(shader => shader.GetType() === ShaderType.PIXEL_SHADER);

    return pixel ? pixel.HasCoverageDiscardOverride() : false;
  }

  /**
   * One `GPUBindGroupLayout` per group, contiguous from zero.
   *
   * @returns {GPUBindGroupLayout[]} The layouts, indexed by group.
   */
  GetBindGroupLayouts()
  {
    return this._bindGroupLayouts;
  }

  /**
   * The `GPUPipelineLayout` a pipeline built from this program takes.
   *
   * @returns {GPUPipelineLayout|null} The layout, or null before Create.
   */
  GetPipelineLayout()
  {
    return this._pipelineLayout;
  }

  /**
   * The linked shaders, in the order they were given.
   *
   * @returns {CjsWebgpuShaderAL[]} The shaders.
   */
  GetShaders()
  {
    return this._shaders;
  }

  /**
   * The module for one stage, or null when the program has no such stage. The stage's shader was found at Create,
   * as Metal keeps one function per stage; its module is read now.
   *
   * @param {*} type The stage to find.
   * @returns {GPUShaderModule|null} Its module.
   */
  GetModuleFor(type)
  {
    const shader = this._shadersByType[type];

    return shader ? shader.GetModule() : null;
  }

  /**
   * Releases the linked shaders and the layout built from them.
   *
   * @implemented
   */
  Destroy()
  {
    for (const { deviceBuffer } of this._bindings) if (deviceBuffer) ForgetBindingResource(deviceBuffer);
    for (const handle of this._constantBuffers) this._renderContext.ReleaseLater(() => handle.Destroy());
    this._constantBuffers = [];
    this._renderContext = null;
    // Layout objects have no destroy(); dropping the references releases them.
    this._shaders = [];
    this._shadersByType.fill(null);
    this._registerMap = new Tr2RegisterMapAL();
    this._bindings = [];
    this._bindGroupLayouts = [];
    this._pipelineLayout = null;
    this._inputs = [];
    this._id = 0;
  }

  /**
   * Builds D3D12 indirect-command signatures.
   *
   * REFUSES, WHICH IS CARBON'S OWN NON-DX12 ANSWER rather than an omission.
   * The shared facade defines it for every other backend as `return E_FAIL`
   * (`src/Tr2ShaderProgramAL.cpp:34-42`), so the method is on the contract
   * everywhere and only its implementation is DX12's.
   *
   * It was recorded as an accepted divergence on the grounds that it is
   * "DX12-only". That was a misreading: leaving it out produces a TypeError at
   * the call site, which is the defect class this backend's surface work was
   * written to remove.
   *
   * @param {object} _bufferLayout A `Tr2IndirectBufferLayoutAL`.
   * @param {object} _renderContext The primary render context.
   * @returns {boolean} False.
   */
  CreateCommandSignatures(_bufferLayout, _renderContext)
  {
    return false;
  }

  /**
   * Which memory class this program occupies.
   *
   * @implemented
   * @returns {number} A `Tr2ALMemoryType` value.
   */
  GetMemoryClass()
  {
    return Tr2ALMemoryType.AL_MEMORY_MANAGED;
  }

  /**
   * Fills in a device-resource description.
   *
   * @adapted
   * @param {object} description The description to fill.
   * @returns {object} The description, filled.
   */
  Describe(description)
  {
    if (!description) return description;

    description.memoryClass = this.GetMemoryClass();

    return description;
  }

  /**
   * Names the program for a debugger, and every stage under it.
   *
   * WebGPU has no program object to label - there is no link step - so the name
   * reaches the modules, which is where it can actually appear in an error.
   *
   * @adapted
   * @param {string} name The name to attach.
   * @returns {number} An `ALResult` value.
   */
  SetName(name)
  {
    for (const shader of this._shaders) shader.SetName(name);

    return ALResult.S_OK;
  }
}

// DECLARED AS A CALL, NOT A DECORATOR, for the reason recorded in
// Tr2BitmapDimensions.js: the layer is imported straight from source by its
// tests and raw Node cannot parse decorator syntax.
//
// The donor is NAMED rather than left to be derived from this class's name.
// Carbon calls every backend's class the same thing and carries the backend in
// the FILE name, because only one backend compiles at a time; we ship them
// together, so the backend moves onto the class name. That divergence is the
// author's to declare, never a checker's to guess.
// Donor: metal/Tr2ShaderProgramALMetal.mm (the stage-bitmask refusals are Metal's and the stub's). Create is adapted: it also merges the stages' bindings into bind-group layouts and a pipeline layout (what dx12 does for its root signature) and creates no function objects. Describe writes memoryClass only and SetName does not store the name.
meta.define("CjsWebgpuShaderProgramAL")(CjsWebgpuShaderProgramAL);
