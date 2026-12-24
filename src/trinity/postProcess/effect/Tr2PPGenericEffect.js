// Source: trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.h
// Source: trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { BeClasses } from "#exposure/registry";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { Tr2EffectConstant, Tr2EffectParameterAnnotation } from "#resource/shader";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2FloatParameter } from "../../shader/parameter/Tr2FloatParameter.js";
import { Tr2Vector2Parameter } from "../../shader/parameter/Tr2Vector2Parameter.js";
import { Tr2Vector3Parameter } from "../../shader/parameter/Tr2Vector3Parameter.js";
import { Tr2Vector4Parameter } from "../../shader/parameter/Tr2Vector4Parameter.js";
import { blueEnums, EnumRegistrationType } from "#enums/CjsBlueEnumRegistry";
import { Tr2PPEffect } from "./Tr2PPEffect.js";
import { Quality } from "../../generated/postProcess/enums.js";

/** Tr2PPGenericEffect::ExecutionSlot (Tr2PPGenericEffect.h:34-38): where in the post-process pipeline the effect runs. */
const ExecutionSlot = Object.freeze({
  BEFORE_UPSCALING: 0,
  AFTER_TONEMAP: 1
});

// BLUE_REGISTER_ENUM_EX( "Tr2PostProcessExecutionSlot", Tr2PPGenericEffect::ExecutionSlot, Tr2PostProcessExecutionSlotChooser,
// ENUM_REG_ENUM_OBJECT_ON_MODULE ) (Tr2PPGenericEffect_Blue.cpp:6-19).
blueEnums.Create("trinity.Tr2PPGenericEffect.ExecutionSlot", ExecutionSlot, {
  exposedName: "Tr2PostProcessExecutionSlot", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "BEFORE_UPSCALING", value: ExecutionSlot.BEFORE_UPSCALING, description: "Render effect before upscaling" },
    { name: "AFTER_TONEMAP", value: ExecutionSlot.AFTER_TONEMAP, description: "Render effect after tonemapping" }
  ]
});

/**
 * One blendable effect parameter and the shader's default for it (Tr2PPGenericEffect.h:46-54).
 * @template P, V
 * @typedef {object} BlendableParameter
 * @property {P} parameter The effect's parameter.
 * @property {V} defaultValue The shader's default, read from the stage's constant values.
 */

/**
 * Post-process slot wrapping an arbitrary authored Tr2Effect together with the quality level it needs before a frame
 * will run it, the execution slot in the pipeline it runs in, and its order among the generic effects of that slot.
 * The float, float2, float3 and float4 constants the shader annotates IsBlendable are collected so that effects of
 * several post-process volumes can be blended into one (Tr2AccumulatedGenericEffects).
 */
@be.define({
  name: "Tr2PPGenericEffect",
  // Tr2PPGenericEffect.h:16-17: the C++ base list, in Carbon's order.
  inherit: [ Tr2PPEffect ],
  // Tr2PPGenericEffect_Blue.cpp:27-40, in Carbon's order.
  interfaces: [ Tr2PPEffect ],
  members: [
    [ be.ATTR_CHOOSER, "quality", be.READWRITE | be.PERSIST | be.ENUM, "trinity.PostProcess.Quality" ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "executionSlot", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2PPGenericEffect.ExecutionSlot" ],
    [ be.ATTR, "order", be.READWRITE | be.PERSIST ]
  ],
  chainTo: Tr2PPEffect
})
export class Tr2PPGenericEffect extends Tr2PPEffect
{
  /**
   * m_quality (PostProcess::Quality) [READWRITE, PERSIST, ENUM]: the lowest post-process quality this effect runs at.
   * Carbon: Tr2PPGenericEffect.h:31-32; MAP_ATTRIBUTE_WITH_CHOOSER (Tr2PPGenericEffect_Blue.cpp:29-30); chooser
   * PostProcessQualityChooser (Tr2PPEffect_Blue.cpp:7).
   * @type {number}
   */
  @type.int32
  @type.enum("trinity.PostProcess.Quality")
  quality = Quality.LOW;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /**
   * m_executionSlot (ExecutionSlot) [READWRITE, PERSIST, ENUM]: the place in the post-process pipeline where this
   * effect runs. Carbon: Tr2PPGenericEffect.h:41-42; MAP_ATTRIBUTE_WITH_CHOOSER (Tr2PPGenericEffect_Blue.cpp:36).
   * @type {number}
   */
  @type.int32
  @type.enum("trinity.Tr2PPGenericEffect.ExecutionSlot")
  executionSlot = ExecutionSlot.BEFORE_UPSCALING;

  /**
   * m_order (int32_t) [READWRITE, PERSIST]: order of execution among the generic effects of one execution slot; lower
   * runs first. Carbon: Tr2PPGenericEffect.h:43-44; MAP_ATTRIBUTE (Tr2PPGenericEffect_Blue.cpp:37).
   * @type {number}
   */
  @type.int32
  order = 0;

  /**
   * The effect's IsBlendable float parameters, sorted by name. Carbon: Tr2PPGenericEffect.h:56.
   * @type {Array<BlendableParameter<Tr2FloatParameter, number>>}
   * @carbon
   */
  blendableFloatParameters = [];

  /**
   * The effect's IsBlendable float2 parameters, sorted by name. Carbon: Tr2PPGenericEffect.h:57.
   * @type {Array<BlendableParameter<Tr2Vector2Parameter, vec2>>}
   * @carbon
   */
  blendableVector2Parameters = [];

  /**
   * The effect's IsBlendable float3 parameters, sorted by name. Carbon: Tr2PPGenericEffect.h:58.
   * @type {Array<BlendableParameter<Tr2Vector3Parameter, vec3>>}
   * @carbon
   */
  blendableVector3Parameters = [];

  /**
   * The effect's IsBlendable float4 parameters, sorted by name. Carbon: Tr2PPGenericEffect.h:59.
   * @type {Array<BlendableParameter<Tr2Vector4Parameter, vec4>>}
   * @carbon
   */
  blendableVector4Parameters = [];

  /** m_lastHashValue (unsigned): the effect's hash when the parameters were last collected. @carbon */
  _lastHashValue = 0;

  /** m_nonBlendableHash (unsigned): the effect's GetNonBlendableHashValue at that time. @carbon */
  _nonBlendableHash = 0;

  /** m_lastShader (Tr2ShaderPtr): the shader the parameters were collected from. @carbon */
  _lastShader = null;

  /** m_requiresSourceTexture (bool): whether a stage binds the SourceTextureName texture. @carbon */
  _requiresSourceTexture = false;

  /**
   * Returns the wrapped effect, which may be null when none was authored.
   *
   * @returns {?Tr2Effect} The effect, or null.
   */
  GetEffect()
  {
    return this.effect;
  }

  /**
   * Collects the blendable parameters again when the effect's hash or shader changed: every float to float4
   * constant the shader annotates IsBlendable, each list sorted by parameter name, and whether a stage binds the
   * Blit texture.
   *
   * @adapted the lists sort by parameter name, where Carbon compares the interned name pointers, an order JavaScript cannot see.
   * @returns {void}
   * Carbon: Tr2PPGenericEffect::UpdateEffectParameters (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:143-194).
   * @carbon
   */
  UpdateEffectParameters()
  {
    if (!this.effect)
    {
      return;
    }
    const shader = this.effect.GetShaderStateInterface();
    if (!shader)
    {
      return;
    }
    const hash = this.effect.GetHashValue();
    if (hash === this._lastHashValue && this._lastShader === shader)
    {
      return;
    }

    this._lastHashValue = hash;
    this._lastShader = shader;
    this._nonBlendableHash = this.effect.GetNonBlendableHashValue();
    this.blendableFloatParameters.length = 0;
    this.blendableVector2Parameters.length = 0;
    this.blendableVector3Parameters.length = 0;
    this.blendableVector4Parameters.length = 0;
    this._requiresSourceTexture = false;

    const desc = shader.GetEffectDescription();
    const techniques = desc.techniques;
    for (let i = 0; i < techniques.length; i++)
    {
      const technique = techniques[i];
      const passes = technique.passes;
      for (let j = 0; j < passes.length; j++)
      {
        const pass = passes[j];
        const stageInputs = pass.stageInputs;
        for (let k = 0; k < stageInputs.length; k++)
        {
          const stage = stageInputs[k];
          const constants = stage.constants;
          for (let index = 0; index < constants.length; index++)
          {
            const constant = constants[index];
            if (!Tr2PPGenericEffect._isBlendableParameter(constant, shader))
            {
              continue;
            }
            this._AddBlendableParameter(constant, stage.constantValues);
          }
          if (!this._requiresSourceTexture)
          {
            for (const resource of stage.resources.values())
            {
              if (resource.name === Tr2PPGenericEffect.sourceTextureName)
              {
                this._requiresSourceTexture = true;
                break;
              }
            }
          }
        }
      }
    }

    const byName = (a, b) => (a.parameter.name < b.parameter.name ? -1 : a.parameter.name > b.parameter.name ? 1 : 0);
    this.blendableFloatParameters.sort(byName);
    this.blendableVector2Parameters.sort(byName);
    this.blendableVector3Parameters.sort(byName);
    this.blendableVector4Parameters.sort(byName);
  }

  /**
   * Whether the effect has a shader to draw with.
   *
   * @implemented
   * @returns {boolean}
   * Carbon: Tr2PPGenericEffect::IsValid (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:196-199).
   * @carbon
   */
  IsValid()
  {
    return this.effect !== null && this.effect.GetShaderStateInterface() !== null;
  }

  /**
   * Whether this effect and `other` can be blended into one draw: the same slot, quality and shader, and the same
   * values everywhere but the blendable parameters.
   *
   * @implemented
   * @param {Tr2PPGenericEffect} other
   * @returns {boolean}
   * Carbon: Tr2PPGenericEffect::CanBeMerged (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:201-212).
   * @carbon
   */
  CanBeMerged(other)
  {
    if (this.executionSlot !== other.executionSlot || this.quality !== other.quality)
    {
      return false;
    }
    if (this.effect.GetShaderStateInterface() !== other.effect.GetShaderStateInterface())
    {
      return false;
    }
    return this._nonBlendableHash === other._nonBlendableHash;
  }

  /**
   * Whether the effect reads the image it draws over, so the renderer draws it into a new target.
   *
   * @implemented
   * @returns {boolean}
   * Carbon: Tr2PPGenericEffect::RequiresSourceTexture (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:214-217).
   * @carbon
   */
  RequiresSourceTexture()
  {
    return this._requiresSourceTexture;
  }

  /**
   * Adds the parameter for one blendable constant, with the shader's default read from the stage's constant values,
   * creating the parameter on the effect when none was authored.
   *
   * @implemented
   * @param {Tr2EffectConstant} constant
   * @param {Uint8Array} defaultValues The stage's constant values.
   * @returns {void}
   * Carbon: Tr2PPGenericEffect::AddBlendableParameter (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:219-261).
   * @carbon
   */
  _AddBlendableParameter(constant, defaultValues)
  {
    const AddParameter = (blendableParameters, ParamType, defaultValue, setParameter) =>
    {
      let param = BeClasses.DynamicCast(this.effect.GetParameterByName(constant.name), ParamType);
      if (!param)
      {
        // Quirk (Tr2PPGenericEffect.cpp:219-242; Carbon known defect CE-382): SetParameter pads a float2 or float3
        // default to a Vector4 parameter (Tr2Effect.cpp:2172-2181), so the cast below fails for them: the constant
        // never blends and the Vector4 parameter stays on the effect.
        setParameter(constant.name, defaultValue);
        param = BeClasses.DynamicCast(this.effect.GetParameterByName(constant.name), ParamType);
        if (!param)
        {
          return;
        }
      }
      for (let i = 0; i < blendableParameters.length; i++)
      {
        const seen = blendableParameters[i];
        if (seen.parameter === param)
        {
          return;
        }
      }
      blendableParameters.push({ parameter: param, defaultValue });
    };

    switch (constant.dimension)
    {
      case 1:
        AddParameter(this.blendableFloatParameters, Tr2FloatParameter,
          Tr2Effect.readComponents([ 0 ], constant, defaultValues, 1)[0], (name, value) => this.effect.SetParameter(name, value));
        break;
      case 2:
        AddParameter(this.blendableVector2Parameters, Tr2Vector2Parameter,
          Tr2Effect.readComponents(vec2.create(), constant, defaultValues, 2), (name, value) => this.effect.SetParameter__Vector2(name, value)); // alloc: the stored default
        break;
      case 3:
        AddParameter(this.blendableVector3Parameters, Tr2Vector3Parameter,
          Tr2Effect.readComponents(vec3.create(), constant, defaultValues, 3), (name, value) => this.effect.SetParameter__Vector3(name, value)); // alloc: the stored default
        break;
      case 4:
        AddParameter(this.blendableVector4Parameters, Tr2Vector4Parameter,
          Tr2Effect.readComponents(vec4.create(), constant, defaultValues, 4), (name, value) => this.effect.SetParameter__Vector4(name, value)); // alloc: the stored default
        break;
      default:
        break;
    }
  }

  /**
   * Whether a constant can blend: a single float to float4 the shader annotates IsBlendable with a true bool.
   * Carbon: IsBlendableParameter (trinity/trinity/PostProcess/Effects/Tr2PPGenericEffect.cpp:120-135), in Carbon's
   * anonymous namespace.
   *
   * @implemented
   * @param {Tr2EffectConstant} constant
   * @param {Tr2Shader} shader
   * @returns {boolean}
   * @carbon
   */
  static _isBlendableParameter(constant, shader)
  {
    if (constant.type !== Tr2EffectConstant.Type.FLOAT || constant.elements > 1 || constant.dimension < 1 || constant.dimension > 4)
    {
      return false;
    }
    const annotations = shader.GetParameterAnnotations(constant.name);
    if (annotations !== null)
    {
      const found = annotations.find(annotation => annotation.name === Tr2PPGenericEffect.isBlendableAnnotationName);
      return found !== undefined && found.type === Tr2EffectParameterAnnotation.Type.BOOL && found.boolValue;
    }
    return false;
  }

  /**
   * The annotation that marks a constant blendable. Carbon: Tr2PPGenericEffect::IsBlendableAnnotationName (h:61).
   * @type {string}
   */
  static isBlendableAnnotationName = "IsBlendable";

  /**
   * The texture the renderer binds the source image to. Carbon: Tr2PPGenericEffect::SourceTextureName (h:62).
   * @type {string}
   */
  static sourceTextureName = "Blit";

  /**
   * The number of execution slots. Carbon: Tr2PPGenericEffect::ExecutionSlotCount (h:39).
   * @type {number}
   */
  static executionSlotCount = 2;

  static Quality = Quality;

  /**
   * Tr2PPGenericEffect::ExecutionSlot (Tr2PPGenericEffect.h:34-38).
   * @type {Object<string, number>}
   */
  static ExecutionSlot = ExecutionSlot;

}
