// Source: trinity/trinity/Shader/Tr2EffectDescription.h
// Source: trinity/trinity/Shader/Tr2EffectDescription.cpp
import { assertCarbonRecord } from "../../format/carbonRecordGuard.js";

import { copyBytes } from "../../format/bytes.js";
import { Tr2SamplerSetup } from "../sampler/Tr2SamplerSetup.js";
import { Tr2EffectConstant } from "./Tr2EffectConstant.js";
import { Tr2EffectParameterAnnotation } from "./Tr2EffectParameterAnnotation.js";
import { Tr2EffectResource } from "./Tr2EffectResource.js";
import {
  programBytesKey,
  recordBytes,
  recordRawBits,
  toRecordBlob,
  toRecordFloat,
  toRecordText
} from "./carbonRecordFields.js";
import { compareUtf8 } from "../../format/compareUtf8.js";
import { requireShaderStageType } from "./shaderStage.js";

/**
 * The offset word a zero-size blob carries, or the null sentinel.
 *
 * @param {{size:number,offset:number}} ref Blob reference.
 * @returns {number} Offset word worth retaining.
 */
function unsetOffsetOf(ref)
{
  return ref.size === 0 ? ref.offset : 0xffffffff;
}

/** Complete device-free reflection for one shader stage input. */
export class Tr2EffectStageInput
{
  /** Stable name independent of minification; no registry is required. */
  static className = "Tr2EffectStageInput";

  /**
   * Portable stage index; Carbon otherwise implies this from the containing array.
   *
   * Adapted: The source format identifies stage inputs by array index; the index is retained
   * explicitly so a body re-emits as the file that produced it.
   * @adapted the stage index is kept explicitly, where Carbon implies it from the containing array.
   */
  stageType = -1;

  /** m_exists (bool) */
  exists = false;

  /** resources (Tr2EffectResourceMap) */
  resources = new Map();

  /** uavs (Tr2EffectResourceMap) */
  uavs = new Map();

  /** samplers (Tr2SamplerSetupMap) */
  samplers = new Map();

  /** m_shader (unsigned) */
  shader = 0xffffffff;

  /** constants (Tr2EffectConstantVector) */
  constants = [];

  /** m_constantValueSize (unsigned) */
  constantValueSize = 0;

  /** constantValues (char[SHADER_CONSTANTS_MAX]) */
  constantValues = new Uint8Array(0);

  /** signature (Tr2ShaderSignatureAL) */
  signature = null;

  /** annotation (Tr2EffectParameterAnnotationMap) */
  annotation = [];

  /**
   * Exact source program metadata and owned bytes, before backend realization.
   *
   * Adapted: Carbon interns the program inside Tr2EffectDescription::Read (cpp:587-666) and
   * keeps only the m_shader handle (Tr2EffectDescription.h:183). Ours interns at the Trinity
   * boundary, because the resource layer may not import Trinity, so the bytes are retained
   * until then; see Tr2EffectStateManager.registerShaderHandles.
   * @adapted the bytes are kept until Trinity interns them; Carbon interns in Read and keeps only `m_shader`.
   */
  sourceProgram = null;

  // Ported from CarbonEngine (MIT, (c) 2026 Fenris Creations) - https://github.com/carbonengine/trinity
  //   trinity/Shader/Tr2Effect.cpp:1826-1830 (the sizing loop) and :1848-1851 (the default size and its assertion)
  //
  // Carbon's comment at the site is the whole rule: "Figure out how large the
  // constant buffer has to be. This has to be done even if the constant isn't
  // set, as the shader may still sample it and expect to get some kind of
  // default (usually zero)." So EVERY constant participates, not only the ones
  // an effect binds a parameter to.
  //
  // THIS IS NOT `constantValueSize`, AND THE DIFFERENCE IS EASY TO MISS.
  // `constantValueSize` is the length of the authored DEFAULT blob, a PREFIX of
  // the buffer, which Carbon grows only to the end of an autoregister
  // sampler-index constant (Tr2EffectDescription.cpp:623-626). An effect that
  // authors defaults for only some of its constants makes them differ. Carbon
  // asserts `constantSize >= constantDefaultValueSize`; a blob longer than the
  // buffer breaks it, and the buffer is still `constantSize` bytes. Upstream
  // trinity 68e0730e7 rounds `constantSize` up to whole 16-byte registers
  // before either mirror is made, which leaves room for defaults that end at a
  // register's end.
  //
  // It lives here rather than in a consumer because it is arithmetic over this
  // object's own constants and gives every backend the same answer. A backend
  // then applies its own alignment on top - WebGPU's uniform binding alignment,
  // std140 for a WebGL2 block - and that padding is the backend's, not this.

  /**
   * The byte size a constant buffer must have to hold every declared constant: Carbon's constantSize
   * (Tr2Effect.cpp:1830), rounded up to whole 16-byte registers as upstream trinity 68e0730e7 does.
   *
   * @returns {number} The largest constant end offset in bytes, rounded up to a multiple of 16; 0 without constants.
   */
  GetConstantBufferSize()
  {
    let size = 0;

    for (const constant of this.constants)
    {
      size = Math.max(size, constant.offset + constant.size);
    }

    return (size + 15) & ~15;
  }

  /**
   * Hydrate one canonical stage input from a decoded Carbon binary record.
   *
   * @param {object} record Decoded Carbon stage record.
   * @returns {Tr2EffectStageInput} Hydrated canonical stage input.
   */
  static fromCarbonBinary(record)
  {
    assertCarbonRecord(record, "stage");

    const input = this.fromCarbonBinaryInput(record, record.type);
    input.signature.pipelineInputCount = record.pipelineInputs.length;
    input.signature.pipelineInputs = record.pipelineInputs.map(entry => ({
      usage: entry.usage,
      registerIndex: entry.registerIndex,
      usageIndex: entry.usageIndex,
      usedMask: entry.usedMask,
      type: entry.type,
      dimension: entry.dimension
    }));
    input.signature.threadGroupSize = {
      x: record.threadGroupSize[0],
      y: record.threadGroupSize[1],
      z: record.threadGroupSize[2]
    };
    const bytes = copyBytes(recordBytes(record.shaderData));
    input.sourceProgram = {
      kind: "stage",
      bytes,
      // The bytes' identity key, worked out once here for the shader interning (Tr2EffectStateManager.registerShader).
      bytesKey: programBytesKey(bytes),
      shaderSize: record.shaderData.size,
      // Meaningful only at size zero, where the writer passes the word through
      // rather than interning. At any other size it is a live arena offset that
      // belongs to the container it was read from, so it is not retained.
      unsetOffset: unsetOffsetOf(record.shaderData)
    };
    return input;
  }

  /**
   * Build one stage input from a Carbon v15 `StageData` block.
   *
   * A raytracing library's global and local inputs are the same block without a
   * stage wrapper — no stage type, no pipeline inputs, no thread group, no
   * program of their own — so this is the half both callers share and
   * `fromCarbonBinary` is the stage-only remainder layered on top.
   *
   * Carbon writes textures, samplers and UAVs in ascending register order because
   * they are `std::map`s, and they are re-keyed by register here rather than by
   * position, so the map is authoritative and the record's order is not load
   * bearing.
   *
   * @param {object} record Carbon stage-data record.
   * @param {number} [stageType] Stage index, or -1 for a library input.
   * @returns {Tr2EffectStageInput} Reflected stage input.
   */
  static fromCarbonBinaryInput(record, stageType = -1)
  {
    assertCarbonRecord(record, "stage-data");

    const constantValues = copyBytes(recordBytes(record.defaultValues));

    const input = new this();
    input.stageType = stageType;
    input.exists = true;
    input.constants = record.constants.map(
      entry => Tr2EffectConstant.fromCarbonBinary(entry)
    );
    input.resources = this.readCarbonBinaryResourceMap(record.textures);
    input.uavs = this.readCarbonBinaryResourceMap(record.uavs);
    input.samplers = this.readCarbonBinarySamplerMap(record.samplers);
    input.constantValueSize = constantValues.byteLength;
    input.constantValues = constantValues;
    input.constantValuesUnsetOffset = unsetOffsetOf(record.defaultValues);
    input.annotation = record.annotations.map(
      entry => Tr2EffectParameterAnnotation.fromCarbonBinary(entry)
    );
    input.signature = {
      pipelineInputCount: 0,
      pipelineInputs: [],
      registerCount: record.registers.length,
      // Carbon stores one field its reader calls `arrayCount` and its writer
      // calls `registerCount`. Both names are carried forward from the single
      // stored value, because the write direction refuses to emit a record whose
      // two names disagree.
      registers: record.registers.map(entry => ({
        registerType: entry.registerType,
        registerIndex: entry.registerIndex,
        arrayCount: entry.registerCount,
        registerCount: entry.registerCount,
        registerSpace: entry.registerSpace
      })),
      staticSamplerCount: record.staticSamplers.length,
      staticSamplers: record.staticSamplers.map(entry => ({
        registerIndex: entry.registerIndex,
        registerSpace: entry.registerSpace,
        descriptor: {
          // Carried so a consumer can answer "may this sampler be overridden?"
          // without inferring it. Carbon's compiler only makes a static sampler
          // out of a non-dynamic one -- `ConvertToStaticSampler` opens
          // `if( sampler.isDynamic ) { return false; }`
          // (shadercompiler/FXAnalyzer.cpp:1727-1731) -- so `false` is
          // guaranteed, not assumed, and there is no wire field to read.
          //
          // The flag is an authorisation, not decoration: dynamic means the
          // sampler may be overridden, non-dynamic means it must not be
          // touched. A reader that treats an absent flag as dynamic, which is
          // Carbon's default for the stage sampler that does carry one, would
          // offer an override on a sampler Carbon forbids overriding. Omitting
          // it therefore fails in the permissive direction.
          isDynamic: false,
          comparison: !!entry.comparison,
          minFilter: entry.minFilter,
          magFilter: entry.magFilter,
          mipFilter: entry.mipFilter,
          addressU: entry.addressU,
          addressV: entry.addressV,
          addressW: entry.addressW,
          mipLODBiasRaw: recordRawBits(entry.mipLODBias),
          maxAnisotropy: entry.maxAnisotropy,
          comparisonFunc: entry.comparisonFunc,
          // A static sampler's border colour is a one-byte enum, not four
          // floats. Sharing the dynamic sampler's mapping here would silently
          // reinterpret it.
          borderColor: entry.borderColor,
          minLODRaw: recordRawBits(entry.minLOD),
          maxLODRaw: recordRawBits(entry.maxLOD)
        }
      })),
      threadGroupSize: { x: 0, y: 0, z: 0 }
    };
    input.sourceProgram = null;
    return input;
  }

  /**
   * Emit this stage as a Carbon v15 stage record.
   *
   * @returns {object} Carbon stage record.
   */
  toCarbonBinary()
  {
    const signature = this.signature ?? {};
    const program = this.sourceProgram ?? {};
    const threadGroupSize = signature.threadGroupSize ?? {};
    return {
      type: this.stageType,
      shaderData: toRecordBlob(
        program.bytes,
        program.shaderSize,
        program.unsetOffset
      ),
      threadGroupSize: [
        threadGroupSize.x ?? 0,
        threadGroupSize.y ?? 0,
        threadGroupSize.z ?? 0
      ],
      pipelineInputs: (signature.pipelineInputs ?? []).map(entry => ({
        usage: entry.usage,
        registerIndex: entry.registerIndex,
        usageIndex: entry.usageIndex,
        usedMask: entry.usedMask,
        type: entry.type,
        dimension: entry.dimension
      })),
      ...this.toCarbonBinaryInput()
    };
  }

  /**
   * Emit this input as a Carbon v15 `StageData` block.
   *
   * Carbon holds textures, samplers, UAVs and render states in `std::map`s and
   * writes them in key order, and it sorts annotation names by `strcmp` before
   * writing. Our maps are keyed but not ordered, so every collection is sorted
   * explicitly here rather than trusting insertion order — the reader is
   * indifferent, but the bytes are not, and a container that disagrees with
   * Carbon's ordering is not the file Carbon would have written.
   *
   * @returns {object} Carbon stage-data record.
   */
  toCarbonBinaryInput()
  {
    const byRegister = (left, right) => left.registerIndex - right.registerIndex;
    const signature = this.signature ?? {};
    return {
      registers: (signature.registers ?? []).map(entry => ({
        registerType: entry.registerType,
        registerIndex: entry.registerIndex,
        registerCount: entry.registerCount,
        registerSpace: entry.registerSpace
      })),
      staticSamplers: (signature.staticSamplers ?? []).map(entry =>
      {
        const descriptor = entry.descriptor ?? {};
        return {
          registerIndex: entry.registerIndex,
          registerSpace: entry.registerSpace,
          comparison: descriptor.comparison ? 1 : 0,
          minFilter: descriptor.minFilter,
          magFilter: descriptor.magFilter,
          mipFilter: descriptor.mipFilter,
          addressU: descriptor.addressU,
          addressV: descriptor.addressV,
          addressW: descriptor.addressW,
          mipLODBias: toRecordFloat(descriptor.mipLODBiasRaw),
          maxAnisotropy: descriptor.maxAnisotropy,
          comparisonFunc: descriptor.comparisonFunc,
          // One byte here, four floats on a dynamic sampler.
          borderColor: descriptor.borderColor,
          minLOD: toRecordFloat(descriptor.minLODRaw),
          maxLOD: toRecordFloat(descriptor.maxLODRaw)
        };
      }),
      constants: this.constants.map(constant => constant.toCarbonBinary()),
      defaultValues: toRecordBlob(
        this.constantValues,
        this.constantValueSize,
        this.constantValuesUnsetOffset
      ),
      textures: Array.from(this.resources, ([ register, resource ]) =>
        resource.toCarbonBinary(register)).sort(byRegister),
      samplers: Array.from(this.samplers, ([ register, sampler ]) =>
        sampler.toCarbonBinary(register)).sort(byRegister),
      uavs: Array.from(this.uavs, ([ register, uav ]) =>
        uav.toCarbonBinary(register, true)).sort(byRegister),
      annotations: this.annotation
        .map(entry => entry.toCarbonBinary())
        .sort((left, right) => compareUtf8(left.name.value, right.name.value))
    };
  }

  /**
   * Build one register-indexed resource map from Carbon texture or UAV records.
   * Throws when two records share a register index.
   *
   * @param {object[]} records Carbon texture or UAV records, each with a `registerIndex`.
   * @returns {Map<number, Tr2EffectResource>} Resources keyed by register index.
   */
  static readCarbonBinaryResourceMap(records)
  {
    const result = new Map();
    for (const record of records)
    {
      if (result.has(record.registerIndex))
      {
        throw new Error(
          `Carbon effect resource register ${record.registerIndex} is duplicated`
        );
      }
      result.set(
        record.registerIndex,
        Tr2EffectResource.fromCarbonBinary(record)
      );
    }
    return result;
  }

  /**
   * Build one register-indexed sampler map from Carbon sampler records.
   * Throws when two records share a register index.
   *
   * @param {object[]} records Carbon sampler records, each with a `registerIndex`.
   * @returns {Map<number, Tr2SamplerSetup>} Samplers keyed by register index.
   */
  static readCarbonBinarySamplerMap(records)
  {
    const result = new Map();
    for (const record of records)
    {
      if (result.has(record.registerIndex))
      {
        throw new Error(
          `Carbon effect sampler register ${record.registerIndex} is duplicated`
        );
      }
      result.set(
        record.registerIndex,
        Tr2SamplerSetup.fromCarbonBinary(record)
      );
    }
    return result;
  }

  /**
   * Create one explicit absent stage slot.
   *
   * @param {number} stageType Stage index.
   * @returns {Tr2EffectStageInput} Empty stage input.
   */
  static createEmpty(stageType)
  {
    const stage = new this();
    stage.stageType = requireShaderStageType(stageType);
    return stage;
  }

}
