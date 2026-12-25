import { exposure as be } from "#be";
// Source: trinity/trinity/Shader/Tr2Effect.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { Tr2Material } from "./Tr2Material.js";
import { vec4 } from "#math/vec4";
import { Tr2ConstantEffectParameter } from "./parameter/Tr2ConstantEffectParameter.js";
import { Tr2FloatParameter } from "./parameter/Tr2FloatParameter.js";
import { Tr2GeometryBufferParameter } from "./parameter/Tr2GeometryBufferParameter.js";
import { Tr2Matrix4Parameter } from "./parameter/Tr2Matrix4Parameter.js";
import { ShaderStageType, Tr2EffectConstant } from "#resource/shader";
import { Tr2EffectRes } from "./Tr2EffectRes.js";
import { Tr2Shader } from "./Tr2Shader.js";
import { Tr2EffectParam } from "./material/Tr2EffectParam.js";
import { Tr2EffectPassParameters } from "./material/Tr2EffectPassParameters.js";
import { Tr2EffectTechniqueInputs } from "./material/Tr2EffectTechniqueInputs.js";
import { blue, BlueClasses, BlueList, DictReader, IInitialize, INotify, IListNotify } from "#blue";
import { ITriEffectParameter } from "./parameter/ITriEffectParameter.js";
import { ITriEffectTextureParameter } from "./parameter/ITriEffectTextureParameter.js";
import { BLUELISTEVENT } from "#consts/blue";
import { GetEffectPathDefaults, NormalizeResourcePath, ResolveEffectPath } from "#utils/effectPath";
import { Tr2EffectStateManager } from "./Tr2EffectStateManager.js";
import { Tr2ShaderOption } from "./reflection/Tr2ShaderOption.js";
import { Tr2SamplerOverride } from "./sampler/Tr2SamplerOverride.js";
import { FindSamplerByName } from "#resource/shader";
import { ITriEffectResourceParameter } from "./parameter/ITriEffectResourceParameter.js";
import { ITriReroutable } from "../core/ITriReroutable.js";
import { Tr2RuntimeGpuBuffer } from "../core/device/Tr2RuntimeGpuBuffer.js";
import { Tr2TextureReference } from "../core/Tr2TextureReference.js";
import { Tr2RuntimeTextureParameter } from "./parameter/Tr2RuntimeTextureParameter.js";
import { Tr2Vector2Parameter } from "./parameter/Tr2Vector2Parameter.js";
import { Tr2Vector3Parameter } from "./parameter/Tr2Vector3Parameter.js";
import { Tr2Vector4Parameter } from "./parameter/Tr2Vector4Parameter.js";
import { TriTextureParameter } from "./parameter/TriTextureParameter.js";
import { TriVariableParameter } from "./parameter/TriVariableParameter.js";
import { hashFnv1Floats, hashFnv1String } from "#utils/hash";
import { CjsTextureArrayBridge } from "./parameter/CjsTextureArrayBridge.js";
import { ResourceFlags } from "./parameter/ITr2EffectValue.js";
import { Tr2VariableStore } from "../core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../generated/trinityCore/enums.js";
import { dwordToFloat } from "#math/num";
import { blueEnums } from "#enums/CjsBlueEnumRegistry";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2EffectParameterAnnotationType } from "#consts/shader";
import { Tr2DeviceResource } from "../core/device/Tr2DeviceResource.js";
import { g_currentFrameCounter } from "../core/device/currentFrameCounter.js";
import { Tr2DeviceResourceState } from "../core/device/deviceResourceState.js";
import { IBlueAsyncResNotifyTarget } from "../../blue/interfaces/IBlueAsyncResNotifyTarget.js";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";
import * as CcpLog from "#logging";

/** Tr2Effect_Blue.cpp:93: a one-entry chooser whose description is the effect file-dialog filter. */
const EffectFileChooser = Object.freeze({
  SELECT_EFFECT: 0
});

// Source: trinity/trinity/Shader/Tr2Effect_Blue.cpp:93
blueEnums.Create("trinity.EffectFileChooser", EffectFileChooser, {
  chooser: [
    { name: "SELECT_EFFECT", value: EffectFileChooser.SELECT_EFFECT, description: "Effect source (.fx)|*.fx|All Files (*.*)|*.*" }
  ]
});



/** Whether a value is a texture rather than a number or vector. */

/** Padding scratch for the Vector2/Vector3 overloads; Tr2Vector4Parameter copies it. */
const VECTOR4_PAD = vec4.create();

/**
 * A parameter's shader name: a parameter answers GetParameterName, a constant struct carries a name field.
 * Carbon asks GetParameterName of an ITriEffectParameter (Tr2Effect.cpp:1559).
 */
function getNamedValue(value)
{
  const parameter = BeClasses.DynamicCast(value, ITriEffectParameter);
  if (parameter) return parameter.GetParameterName();
  return value.name;
}

/** First entry whose name matches, or null; Carbon compares GetParameterName() only (Tr2Effect.cpp:1552-1565). */
function findByName(values, name)
{
  return values.find(value => getNamedValue(value) === name) ?? null;
}

/**
 * Owns the mutable effect facade: shader path and options, authored parameters and resources, sampler overrides, variable-store resolution, and rebuild state.
 * Carbon: Tr2Effect (trinity/trinity/Shader/Tr2Effect.h:53-59)
 */
@be.define({
  name: "Tr2Effect",
  // Tr2Effect.h:53-59: the C++ base list, in Carbon's order.
  inherit: [ Tr2Material, IInitialize, INotify, IListNotify, IBlueAsyncResNotifyTarget, Tr2DeviceResource ],
  interfaces: [ Tr2Material, INotify, IInitialize, IListNotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "effectFilePath", be.READWRITE | be.PERSIST | be.NOTIFY, "trinity.EffectFileChooser" ],
    [ be.ATTR, "actualEffectFilePath", be.READ ],
    [ be.ATTR, "effectResource", be.READ ],
    [ be.ATTR, "options", be.READ | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.ATTR, "constParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "resources", be.READ | be.PERSIST ],
    [ be.ATTR, "samplerOverrides", be.READ | be.PERSIST ],
    [ be.METHOD, "GetParameterAnnotations" ],
    [ be.METHOD, "PopulateParameters", be.WRAP ],
    [ be.METHOD, "PruneParameters", be.WRAP ],
    [ be.METHOD, "IsParameterUsedByTechnique", be.WRAP ],
    [ be.METHOD, "RebuildCachedData", be.WRAP, "RebuildCachedDataInternal" ],
    [ be.METHOD, "StartUpdate", be.WRAP ],
    [ be.METHOD, "EndUpdate", be.WRAP ]
  ]
})
export class Tr2Effect extends Tr2Material
{
  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2Effect.h:53-59).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /** Ours: the device frame (`GetCurrentFrameCounter`) IsGood last answered true in, or -1. */
  _isGoodFrame = -1;

  /** Ours: the effect resource IsGood answered true for in `_isGoodFrame`, or null. */
  _isGoodResource = null;

  /**
   * Subscribes the two native pointer lists (Tr2Effect.cpp:255-256).
   */
  constructor()
  {
    super();
    this.parameters.SetNotify(this);
    this.resources.SetNotify(this);
  }


  /**
   * m_effectFilePath (std::string) [READWRITE, PERSIST, NOTIFY]
   * Authored shader effect path used to resolve the effect resource.
   * @type {string}
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Shader/Tr2Effect_Blue.cpp:120); chooser EffectFileChooser (trinity/trinity/Shader/Tr2Effect_Blue.cpp:93).
   */
  @type.path("Tr2EffectRes")
  effectFilePath = "";

  /**
   * m_options (PTr2ShaderOptionStructureList) [READ, PERSIST]
   * Named shader options used to select the effect variation.
   * @type {Array<Tr2ShaderOption>}
   */


  @type.structList("Tr2ShaderOption")
  options = new BlueStructureList(Tr2ShaderOption);

  /**
   * m_name (std::string) [READWRITE, PERSIST]
   * Authored name identifying this effect instance.
   * @type {string}
   */
  @type.string
  name = "";

  /**
   * m_constParameters (PTr2ConstantEffectParameterStructureList) [READ, PERSIST]
   * Named constant values supplied directly to the effect.
   * @type {Array<Tr2ConstantEffectParameter>}
   */


  @type.structList("Tr2ConstantEffectParameter")
  constParameters = new BlueStructureList(Tr2ConstantEffectParameter);

  /**
   * m_parameters (PITriEffectParameterVector) [READ, PERSIST]
   * Constant and variable parameters supplying shader values.
   * @type {Array<import("./parameter/ITriEffectParameter.js").ITriEffectParameter>}
   */


  @type.list("ITriEffectParameter")
  parameters = new BlueList();

  /**
   * m_resources (PITriEffectResourceParameterVector) [READ, PERSIST]
   * Resource parameters supplying textures and buffers to shader slots.
   * @type {Array<ITriEffectResourceParameter>}
   */


  @type.list("ITriEffectResourceParameter")
  resources = new BlueList();

  /**
   * m_effectResource (Tr2EffectResPtr) [READ]
   * Loaded effect resource whose shader variations this instance uses.
   * @implemented
   * @type {Tr2EffectRes|null}
   */
  @type.object.ref("Tr2EffectRes")
  effectResource = null;

  /**
   * m_actualEffectFilePath (std::string) [READ]
   * Resolved shader path after applying the effect-path defaults.
   * @type {string}
   */
  @type.path("Tr2EffectRes")
  actualEffectFilePath = "";

  /**
   * m_samplerOverrides (PTr2SamplerOverrideStructureList) [READ, PERSIST]
   * Named sampler addressing, filtering and LOD overrides.
   * @type {Array<Tr2SamplerOverride>}
   */


  @type.structList("Tr2SamplerOverride")
  samplerOverrides = new BlueStructureList(Tr2SamplerOverride);

  /**
   * Cached parameter hash; 0xffffffff marks its invalidation during rebuild.
   * @type {number}
   * @carbon
   */
  parameterHash = 0xffffffff;

  /**
   * Whether this effect is enabled for display.
   * @type {boolean}
   * @carbon
   */
  display = true;

  /**
   * Carbon keeps m_variableStore null and falls back to the GLOBAL store at
   * call time, so a later global-store swap is seen by existing effects.
   * Read through GetVariableStore(); never capture the global eagerly.
   * @type {Tr2VariableStore|null}
   * @carbon
   */
  variableStore = null;

  /**
   * Only adapters minted by this effect are final-owned here. Caller providers remain borrowed.
   * @type {Map<ITriEffectResourceParameter, {provider: Tr2TextureReference|Tr2RuntimeGpuBuffer, kind: "texture"|"buffer"}>}
   */
  _ownedProviders = new Map();

  /**
   * Releases a provider minted for one parameter, preserving caller-owned providers.
   *
   * @param {ITriEffectResourceParameter} parameter The parameter whose minted provider is released.
   */
  _ReleaseOwnedProvider(parameter)
  {
    const owned = this._ownedProviders.get(parameter);
    if (!owned) return;
    this._ownedProviders.delete(parameter);
    if (owned.kind === "texture") owned.provider.SetTexture(null);
    else owned.provider.SetGpuBuffer(null);
  }

  /**
   * Reconciles adapters after resource-list or provider replacement.
   */
  _PruneOwnedProviders()
  {
    for (const [ parameter, owned ] of this._ownedProviders)
    {
      const provider = owned.kind === "texture" ? parameter.GetTextureProvider() : parameter.GetGpuBuffer();
      if (!this.resources.includes(parameter) || provider !== owned.provider) this._ReleaseOwnedProvider(parameter);
    }
  }

  /**
   * Releases every owned technique value before replacing the pass vector.
   * Carbon: trinity/trinity/Shader/Tr2Effect.cpp:801-806.
   * @adapted The cleared vector's values end through the desMan's FinalDelete; JavaScript runs no destructor.
   * @returns {void}
   */
  _ClearPassBindings()
  {
    const parametersForPasses = this.parametersForPasses;
    for (let i = 0; i < parametersForPasses.length; i++)
    {
      const technique = parametersForPasses[i];
      blue.desMan.FinalDelete(technique);
    }
    this.parametersForPasses = [];
  }


  /**
   * Whether authored changes are batched until EndUpdate rebuilds the effect.
   * @type {boolean}
   * @carbon
   */
  insideStartUpdate = false;

  /**
   * Carbon's two RebuildCachedData overloads (Tr2Effect.cpp:823-840). With a
   * resource it is the dependency callback from resMan: only this effect's own resource
   * rebuilds, and insideStartUpdate is cleared around it so a shader arriving
   * during a batched Start/EndUpdate still rebuilds immediately. Without one it
   * is the Blue method (MAP_METHOD_AND_WRAP to RebuildCachedDataInternal).
   *
   * @adapted JavaScript has no overloads: Carbon's two RebuildCachedData overloads share this method, split on the argument.
   * @adapted a notify that leaves this effect's shader unchanged rebuilds nothing: a permutation translated on demand (ours) notifies every owner of its resource.
   * @param {object} [resource] Resource that finished loading.
   * @carbon
   */
  RebuildCachedData(resource)
  {
    if (resource === undefined)
    {
      this.RebuildCachedDataInternal();
      return;
    }
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::RebuildCachedData");
    try
    {
      if (resource !== this.effectResource) return;
      // Ours: Tr2EffectRes._SettlePermutation notifies every owner when one permutation lands. An owner whose shader it
      // did not change keeps its passes. A load and a prepare drop the resource's shaders (_AdoptContainer, _DoPrepare),
      // and Initialize's ReleaseCachedData nulls this one, so a prepare, a reload and AddNotifyTarget still rebuild.
      if (this.shader !== null && resource.GetShader(this.options) === this.shader) return;
      const wasInsideStartUpdate = this.insideStartUpdate;
      this.insideStartUpdate = false;
      this.RebuildCachedDataInternal();
      this.insideStartUpdate = wasInsideStartUpdate;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Overrides the store this effect's TriVariableParameter values resolve
   * against; passing null restores the fallback to the global store.
   *
   * @implemented
   * @param {Tr2VariableStore|null} store The store; null restores the global store.
   * @carbon
   */
  SetVariableStore(store)
  {
    this.variableStore = store ?? null;
  }

  /**
   * An autoregistered name from whichever global store holds it.
   *
   * Carbon's autoregistration IS Tr2VariableStore::GetVariable: a miss
   * RESERVES the name with the INVALID type, and that reserved variable is the
   * shared slot the scene fills later - which is how EveSpaceSceneShadowMap
   * reaches an effect at all. Tr2ShadowMap registers into this same global
   * store, so a registration and a lookup now meet.
   *
   * @param {string} name Variable name.
   * @returns {object|null} The variable, reserved if it did not exist.
   */
  static _GlobalVariable(name)
  {
    return Tr2VariableStore.globalStore().GetVariable(name);
  }

  /**
   * The effect's store, falling back to the global store at call time.
   *
   * @implemented
   * @returns {Tr2VariableStore} The effect's store, or the global store.
   * @carbon
   */
  GetVariableStore()
  {
    return this.variableStore ?? Tr2VariableStore.globalStore();
  }

  /**
   * The authored constant-parameter list itself, not a copy - callers that
   * mutate it mutate the effect.
   *
   * @implemented
   * @returns {BlueStructureList} The constant-parameter list.
   * @carbon
   */
  GetConstParameters()
  {
    return this.constParameters;
  }

  /**
   * Content hash over the shader path, options, constant parameters, and
   * every parameter/resource - Carbon's effect dedup/batching key. Only
   * hashes authored content; values coming from a variable store are not
   * included. Not lightweight - do not call every frame.
   *
   * @adapted JavaScript has no name pointers or struct bytes to hash: the path, option and constant names and their values are hashed.
   * @returns {number} The hash, as an unsigned 32-bit integer.
   * @carbon
   */
  GetHashValue()
  {
    // Tr2Effect.cpp:1520-1547: the effect resource's path, when there is one.
    let hash = 0;
    if (this.effectResource !== null)
    {
      hash = hashFnv1String(this.effectResource.GetPath());
    }
    const options = this.options;
    for (let i = 0; i < options.length; i++)
    {
      const option = options[i];
      hash = hashFnv1String(option.name, hash);
      hash = hashFnv1String(option.value, hash);
    }
    const constParameters = this.constParameters;
    for (let i = 0; i < constParameters.length; i++)
    {
      const parameter = constParameters[i];
      hash = hashFnv1String(parameter.name, hash);
      hash = hashFnv1Floats(parameter.value, hash);
    }
    const parameters = this.parameters;
    for (let i = 0; i < parameters.length; i++)
    {
      const parameter = parameters[i];
      hash = parameter.GetHashValue(hash);
    }
    const resources = this.resources;
    for (let i = 0; i < resources.length; i++)
    {
      const resource = resources[i];
      hash = resource.GetHashValue(hash);
    }
    return hash >>> 0;
  }

  /**
   * GetHashValue without the parameters the shader annotates IsBlendable, so
   * two effects that differ only in blendable values hash the same; the
   * generic post effects merge on it (Tr2PPGenericEffect.cpp:201-212).
   *
   * @adapted hashes names and values, as GetHashValue does, where Carbon hashes the option bytes and name pointers.
   * @returns {number}
   * Carbon: Tr2Effect::GetNonBlendableHashValue (trinity/trinity/Shader/Tr2Effect.cpp:1549-1580).
   * @carbon
   */
  GetNonBlendableHashValue()
  {
    let hash = 0;
    if (this.effectResource !== null)
    {
      hash = hashFnv1String(this.effectResource.GetPath());
    }
    const options = this.options;
    for (let i = 0; i < options.length; i++)
    {
      const option = options[i];
      hash = hashFnv1String(option.name, hash);
      hash = hashFnv1String(option.value, hash);
    }
    const constParameters = this.constParameters;
    for (let i = 0; i < constParameters.length; i++)
    {
      const parameter = constParameters[i];
      hash = hashFnv1String(parameter.name, hash);
      hash = hashFnv1Floats(parameter.value, hash);
    }
    const parameters = this.parameters;
    for (let i = 0; i < parameters.length; i++)
    {
      const parameter = parameters[i];
      if (Tr2Effect.getBool(this.shader, parameter.GetParameterName(), "IsBlendable", false))
      {
        continue;
      }
      hash = parameter.GetHashValue(hash);
    }
    const resources = this.resources;
    for (let i = 0; i < resources.length; i++)
    {
      const resource = resources[i];
      hash = resource.GetHashValue(hash);
    }
    return hash >>> 0;
  }

  /**
   * A parameter's annotations, each name with its value: how Carbon's editor reads what a shader says about a
   * parameter. The parameter is its name or an `ITriEffectParameter`, whose `GetParameterName` names it. Null without
   * a shader, for anything else, or for a name the shader annotates nothing for.
   *
   * Carbon: PyGetParameterAnnotations (trinity/trinity/Shader/Tr2Effect_Blue.cpp:17-89), mapped as
   *   GetParameterAnnotations (:170-176)
   *
   * @adapted Carbon's glue body without the Python argument parsing; its dict is a plain object and each value is
   *   the annotation's typed one, as `ToPython` gives it (:61-87)
   * @param {string|ITriEffectParameter|null} parameter The parameter, or its name.
   * @returns {Object<string, boolean|number|string>|null} The annotations by name, or null.
   */
  GetParameterAnnotations(parameter)
  {
    const shader = this.GetShaderStateInterface();
    if (shader === null) return null;

    // A name, or an effect parameter's name (Tr2Effect_Blue.cpp:33-49); the query is silent, as the glue answers None.
    let parameterName;
    if (typeof parameter === "string") parameterName = parameter;
    else
    {
      const parameterObject = parameter === null ? null
        : BeClasses.QueryThisInterface(parameter, ITriEffectParameter, parameter.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (parameterObject === null) return null;
      parameterName = parameterObject.GetParameterName();
    }

    const annotations = shader.GetParameterAnnotations(parameterName);
    if (annotations === null) return null;

    // Each annotation's value by its type (:61-87); a later one of the same name replaces an earlier, as a dict does.
    const result = {};
    for (let i = 0; i < annotations.length; i++)
    {
      const annotation = annotations[i];
      switch (annotation.type)
      {
        case Tr2EffectParameterAnnotationType.BOOL: result[annotation.name] = annotation.boolValue; break;
        case Tr2EffectParameterAnnotationType.INT: result[annotation.name] = annotation.intValue; break;
        case Tr2EffectParameterAnnotationType.FLOAT: result[annotation.name] = annotation.floatValue; break;
        case Tr2EffectParameterAnnotationType.STRING: result[annotation.name] = annotation.stringValue; break;
      }
    }
    return result;
  }

  /**
   * Carbon method PopulateParameters (MAP_METHOD_AND_WRAP).
   *
   * @adapted not yet ported: the BindlessHandleType branch that turns a UINT constant into a texture or buffer
   *   resource. A stage with no constants list is read as an empty one. The lists are appended with push, whose event
   *   key is the new size, where Carbon calls Insert( -1 ).
   * @returns {boolean} False without a shader, otherwise true.
   */
  PopulateParameters()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::PopulateParameters");
    try
    {
      if (!this.shader)
      {
        // Tr2Effect.cpp:942-946.
        CcpLog.CCP_LOGERR("Tr2Effect::PopulateParameters: no effect resource loaded.");
        return false;
      }
      const stages = Tr2Effect.iterateShaderStages(this.shader);
      for (let i = 0; i < stages.length; i++)
      {
        const stage = stages[i];
        const constants = stage.constants ?? [];
        for (let j = 0; j < constants.length; j++)
        {
          const constant = constants[j];
          if (!Tr2Effect.getBool(this.shader, constant.name, "SasUiVisible", false) || this._hasParameterLike(constant.name))
          {
            continue;
          }
          const converted = Tr2Effect.convertEffectConstant(constant, stage.constantValues);
          if (converted)
          {
            this.parameters.push(converted);
          }
        }
        const stageResources = Tr2Effect.iterateResources(stage.resources);
        for (let j = 0; j < stageResources.length; j++)
        {
          const resource = stageResources[j];
          if (!Tr2Effect.getBool(this.shader, resource.name, "SasUiVisible", false) || this._hasParameterLike(resource.name))
          {
            continue;
          }
          this.resources.push(Tr2Effect.convertEffectResource(resource));
        }
        const stageUavs = Tr2Effect.iterateResources(stage.uavs);
        for (let j = 0; j < stageUavs.length; j++)
        {
          const resource = stageUavs[j];
          if (!Tr2Effect.getBool(this.shader, resource.name, "SasUiVisible", false) || this._hasParameterLike(resource.name))
          {
            continue;
          }
          this.resources.push(Tr2Effect.convertEffectResource(resource));
        }
      }
      this.RebuildCachedDataInternal();
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon method EndUpdate (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  EndUpdate()
  {
    if (this.insideStartUpdate)
    {
      this.insideStartUpdate = false;
      this.RebuildCachedDataInternal();
    }
  }

  /**
   * Carbon method PruneParameters (MAP_METHOD_AND_WRAP).
   *
   * @adapted no destructors: providers this effect made for removed slots are released explicitly after the prune.
   * @returns {boolean} False without a shader, otherwise true.
   */
  PruneParameters()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::PruneParameters");
    try
    {
      if (!this.shader)
      {
        // Tr2Effect.cpp:1078-1082.
        CcpLog.CCP_LOGERR("Tr2Effect::PruneParameters: no effect resource loaded.");
        return false;
      }
      for (let y = 0; y < this.parameters.length;)
      {
        // Tr2Effect.cpp:1088.
        if (this._isShaderParameterVisible(this.parameters[y].GetParameterName())) y++;
        else this.parameters.Remove(y);
      }
      // Tr2Effect.cpp:1123-1142: a const parameter stays only when it is SasUiVisible and the shader has a constant
      // of its name.
      for (let y = 0; y < this.constParameters.length;)
      {
        const pName = this.constParameters[y].name;
        if (Tr2Effect.getBool(this.shader, pName, "SasUiVisible", false) && this.shader.GetConstant(pName) !== null) y++;
        else this.constParameters.Remove(y);
      }
      for (let y = 0; y < this.resources.length;)
      {
        // Tr2Effect.cpp:1148.
        if (this._isShaderParameterVisible(this.resources[y].GetParameterName())) y++;
        else this.resources.Remove(y);
      }
      this._PruneOwnedProviders();
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon method IsParameterUsedByTechnique (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {string} parameterName The parameter's name.
   * @returns {boolean} Whether the shader reflects a constant of that name.
   */
  IsParameterUsedByTechnique(parameterName)
  {
    return this.shader === null ? false : !!this.shader.GetConstant(parameterName);
  }

  /**
   * Carbon `Tr2Effect::Render` (`Tr2Effect.cpp:1491-1512`): for each pass of
   * technique 0, applies the pass's state and this effect's material data,
   * then asks the callback to submit its geometry. Without a shader it draws
   * nothing. The callback is Carbon's `IRenderCallback`: anything with
   * `SubmitGeometry(renderContext)`, such as Tr2GpuParticleSystem.
   *
   * @implemented
   * @param {object} callback The geometry source, with `SubmitGeometry`.
   * @param {object} renderContext The context to draw on.
   * @returns {void}
   * @carbon
   */
  Render(callback, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::Render");
    try
    {
      if (!this.IsGood()) return;
      const shader = this.GetShaderStateInterface();

      if (!shader) return;

      const passCount = shader.GetPassCount(0);

      for (let passIndex = 0; passIndex < passCount; passIndex++)
      {
        shader.ApplyAllStateForPass(0, passIndex, renderContext);
        this.ApplyMaterialDataForPass(0, passIndex, renderContext);
        callback.SubmitGeometry(renderContext);
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon method StartUpdate (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  StartUpdate()
  {
    this.insideStartUpdate = true;
  }

  /**
   * Attaches every resource to this material, derives actualEffectFilePath from
   * the authored path and acquires the effect resource. It does not rebuild:
   * the resource does, at once when it is already prepared (AddNotifyTarget,
   * BlueAsyncRes.cpp:276-279) and otherwise when its prepare finishes
   * (BlueAsyncRes.cpp:167-170).
   * Carbon: Tr2Effect::Initialize (trinity/trinity/Shader/Tr2Effect.cpp:374-410).
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::Initialize");
    const resources = this.resources;
    for (let i = 0; i < resources.length; i++)
    {
      const resource = resources[i];
      // Tr2Effect.cpp:378-381 calls straight through the typed list. A cast
      // here would have no else branch, which makes it a hedge: an entry
      // lacking the hook would silently do nothing instead of saying so.
      resource.OnAddedToMaterial(this);
    }

    this._DetachEffectResource();
    this.actualEffectFilePath = this.effectFilePath ? Tr2Effect.convertEffectPath(this.effectFilePath) : "";
    this._AcquireEffectResource();
    TelemetryZone.end(zone);
    return true;
  }

  /**
   * Maps the resolved shader's stage constants and resources to material passes.
   * Carbon: RebuildCachedDataInternal (trinity/Shader/Tr2Effect.cpp:693-795, 1bcd480b).
   * @adapted Pass-owned sampler handles are populated on first apply because reflection is device-free.
   * @returns {void}
   */
  _BuildParametersForPasses()
  {
    this._ClearPassBindings();

    if (this.shader === null) return;

    const techniques = this.shader.GetEffect().techniques;
    for (let i = 0; i < techniques.length; i++)
    {
      const technique = techniques[i];
      const inputs = new Tr2EffectTechniqueInputs();

      const passes = technique.passes;
      for (let j = 0; j < passes.length; j++)
      {
        const pass = passes[j];
        const passParameters = new Tr2EffectPassParameters();

        const stageInputs = pass.stageInputs;

        for (let stageType = 0; stageType < stageInputs.length; stageType += 1)
        {
          const stage = stageInputs[stageType];

          if (!stage.exists) continue;

          // A stage Carbon's GDR path cannot express: anything but vertex,
          // pixel or compute (Tr2Effect.cpp:723-726).
          if (stageType !== ShaderStageType.VERTEX_SHADER
            && stageType !== ShaderStageType.PIXEL_SHADER
            && stageType !== ShaderStageType.COMPUTE_SHADER)
          {
            passParameters.compatibleWithGdr = false;
          }

          this._MapPassParameters(stage, passParameters.stageInput[stageType], passParameters);
          this._MapPassResources(stage.resources, passParameters.stageInput[stageType].textures, passParameters);
          this._MapPassResources(stage.uavs, passParameters.stageInput[stageType].uavs, passParameters);
        }

        if (!passParameters.compatibleWithGdr) this.compatibleWithGdr = false;

        inputs.passes.push(passParameters);
      }

      this.parametersForPasses.push(inputs);
    }

    this.RebuildSamplerOverrides();
  }

  /**
   * `RebuildSamplerOverrides` (Tr2Effect.cpp:614-655), run at the end of the rebuild (:794): each override that reaches
   * a pass stage's sampler by name takes that sampler, and the pass and the effect are then not compatible with
   * GPU-driven rendering.
   *
   * @adapted the device-free half: the overrides are matched and the GDR flags set here, so the first collection classifies the effect; the sampler states themselves are made for each applying context when the pass's static bindings are seeded (Tr2Material._SeedStaticBindings). A matched override counts as a change, as each takes a sampler of its own. The libraries' samplers, which only ray tracing reads (cpp:657-662), are not touched
   * @returns {void}
   * @carbon
   */
  RebuildSamplerOverrides()
  {
    const overrides = this.samplerOverrides;
    if (overrides.length === 0) return;

    const techniques = this.shader.GetEffect().techniques;
    for (let technique = 0; technique < techniques.length; technique++)
    {
      const passes = techniques[technique].passes;
      for (let passIx = 0; passIx < passes.length; passIx++)
      {
        const pp = this.parametersForPasses[technique].passes[passIx];
        const stageInputs = passes[passIx].stageInputs;
        for (let i = 0; i < stageInputs.length; i++)
        {
          const stage = stageInputs[i];
          if (!stage.exists) continue;

          for (let o = 0; o < overrides.length; o++)
          {
            if (FindSamplerByName(stage.samplers, overrides[o].name) === null) continue;
            pp.compatibleWithGdr = false;
            this.compatibleWithGdr = false;
          }
        }
      }
    }
  }

  /**
   * Maps one stage's authored constants onto byte offsets in its CPU mirror
   * (protected Carbon `MapPassParameters`, Tr2Effect.cpp:1752-2057).
   *
   * `registerIndex` and `registerCount` on a stored parameter are BYTE OFFSET
   * and BYTE SIZE, not a register index and count. Carbon's field names are
   * historical and mean something different here than they do for resources.
   *
   * Every constant contributes to the buffer size whether or not anything
   * binds it, because the shader may sample an unbound constant and expect a
   * default. `GetConstantBufferSize` already carries that rule.
   *
   * A stage whose values are entirely static takes a shared, deduplicated
   * mirror; one with variable parameters gets its own. That split is Carbon's
   * and it is why `Tr2MaterialStageInput` has both methods.
   *
   * Fix (Tr2Effect.cpp:1848-1851, :1884, :1934; Carbon known defect CE-458): Carbon copies every default byte after an
   * assert that release builds drop, so a default blob longer than constantSize overruns the buffer; the port copies
   * at most constantSize bytes. constantSize is rounded up to whole registers, as upstream trinity 68e0730e7 does.
   *
   * @adapted not yet ported: rerouting into the mirror, and the bindless fallback-texture and sampler constants. The
   *   descriptor, context and shader-type arguments are gone, and
   *   the stage description comes first. The size comes from the stage's GetConstantBufferSize, and Carbon's MAX_PARAMS
   *   assert and perObjectStart test are absent. The defaults copy stops at constantSize (the CE-458 fix
   *   above). _ResolveResourceValue and _BakeConstantParameters are our own.
   * @param {object} stage Reflected stage input.
   * @param {object} stageInput Material stage input to populate.
   * @param {PassParametersOwner} passParameters Owning pass parameters.
   * @returns {void}
   * @carbon
   */
  _MapPassParameters(stage, stageInput, passParameters)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::MapPassParameters");
    try
    {
      const constantSize = stage.GetConstantBufferSize();
      const constants = stage.constants;
      const constParameters = this.GetConstParameters();
      const bound = new Map();
      let hasVariableParams = false;

      for (let index = 0; index < constants.length; index += 1)
      {
        const constant = constants[index];
        const name = constant.name;

        // Authored constants are baked into the mirror rather than bound, so
        // they do not make the stage variable.
        if (constParameters.some(parameter => parameter.name === name)) continue;

        const value = this.FindParameterByName(name)
          ?? this._ResolveResourceValue(name, passParameters)
          ?? this.GetVariableStore().FindVariable(name)
          ?? (constant.isAutoregister ? Tr2Effect._GlobalVariable(name) : null)
          ?? null;

        if (value)
        {
          bound.set(index, value);
          hasVariableParams = true;
        }
      }

      const defaults = stage.constantValues;

      if (constantSize > 0 && !hasVariableParams)
      {
        // Fully static (Tr2Effect.cpp:1876-1919): Carbon takes a shared buffer keyed on the contents.
        const mirror = new Uint8Array(constantSize);

        mirror.set(defaults.subarray(0, Math.min(defaults.length, constantSize)));
        Tr2Effect._BakeConstantParameters(mirror, constants, constParameters);
        stageInput.GetSharedConstantBuffer(mirror, constantSize);
        return;
      }

      // Tr2Effect.cpp:1922-1946: the stage's own buffer, written in place.
      stageInput.AllocateConstants(constantSize);
      if (constantSize === 0) return;

      const mirror = stageInput.constantMirror;

      mirror.set(defaults.subarray(0, Math.min(defaults.length, constantSize)));
      Tr2Effect._BakeConstantParameters(mirror, constants, constParameters);

      for (const [ index, value ] of bound)
      {
        const constant = constants[index];
        const parameter = new Tr2EffectParam();

        parameter.sourceName = constant.name;
        parameter.sourceValue = value;
        parameter.registerIndex = constant.offset;
        parameter.registerCount = constant.size;

        // Carbon casts the found value (Tr2Effect.cpp:1960-1966): a store
        // variable is not an ITriEffectParameter and is neither rebuilt nor asked.
        const effectParameter = BeClasses.DynamicCast(value, ITriEffectParameter);
        let supportsDirtyNotification = false;

        if (effectParameter !== null)
        {
          effectParameter.RebuildEffectHandles(this.shader);
          supportsDirtyNotification = effectParameter.SupportsDirtyNotification();
        }

        if (supportsDirtyNotification)
        {
          stageInput.shaderParametersWithNotification.push(parameter);
        }
        else
        {
          stageInput.shaderParameters.push(parameter);
        }
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Maps a stage's texture or UAV registers onto authored values
   * (protected Carbon `MapPassResources`, Tr2Effect.cpp:1436-1489).
   *
   * Here `registerIndex` really is the register, and `registerCount` is
   * overloaded as a flag word carrying only the sRGB bit. Unresolved names
   * produce no entry, so this vector is sparse where the constant one is not.
   *
   * Binding from the effect's own resources or from an effect parameter clears
   * GDR compatibility, because a general draw cannot know those values.
   *
   * A name the effect leaves unbound is filled from the first variable of that name in its store's chain, as Carbon
   * fills it: a texture or buffer variable binds, and any variable binds an autoregistered name.
   *
   * @adapted entries are sorted by register, and a browser texture-array container is bridged.
   * @param {Map} resources Register-keyed reflected resources.
   * @param {Array} into Parameter vector to fill.
   * @param {object} passParameters Owning pass parameters.
   * @returns {void}
   * @carbon
   */
  _MapPassResources(resources, into, passParameters)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::MapPassResources");
    try
    {
      if (!resources || typeof resources.entries !== "function") return;

      // Carbon iterates a register-ordered map; ours is unordered, so sort to
      // keep the emitted order stable between runs.
      const entries = [ ...resources.entries() ].sort((left, right) => Number(left[0]) - Number(right[0]));

      for (let i = 0; i < entries.length; i++)
      {
        const entry = entries[i], register = entry[0], resource = entry[1];
        const name = resource.name;

        if (!name) continue;

        // A browser container merged several maps into this register; the
        // bridge binds the texture made from the named members (not Carbon, see
        // CjsTextureArrayBridge).
        let value = resource.arrayLayers
          ? new CjsTextureArrayBridge(this, resource.arrayLayers, resource.packed)
          : this.GetResourceByName(name) ?? null;

        if (value)
        {
          passParameters.compatibleWithGdr = false;
          // AddLoddable( p, name ) for a resource the shader maps (Tr2Effect.cpp:1449). A bridge's members are what
          // the shader samples (not Carbon, see CjsTextureArrayBridge), so each of them joins.
          if (resource.arrayLayers)
          {
            for (let k = 0; k < resource.arrayLayers.length; k++)
            {
              this.AddLoddable(this.GetResourceByName(resource.arrayLayers[k]), resource.arrayLayers[k]);
            }
          }
          else
          {
            this.AddLoddable(value, name);
          }
        }
        else
        {
          // Carbon's chain (Tr2Effect.cpp:1452-1475): a parameter of the name, then a variable of the name in the
          // effect's store or a store it parents to (Tr2VariableStore::FindVariable, Tr2VariableStore.cpp:293-306), then
          // an autoregistered name reserved in the effect's store. Each step that finds its name ends the search, bound
          // or not.
          const parameter = this.FindParameterByName(name);

          if (parameter)
          {
            // The only parameter that can point to a resource is a variable parameter whose variable holds a texture or
            // a buffer; RebuildCachedDataInternal has resolved its variable before the passes map.
            const variableParameter = BeClasses.DynamicCast(parameter, TriVariableParameter);
            const type = variableParameter && variableParameter.variable ? variableParameter.variable.GetType() : null;
            if (type === TriVariableContentType.TRIVARIABLE_TEXTURE_RES || type === TriVariableContentType.TRIVARIABLE_GPUBUFFER)
            {
              value = parameter;
              passParameters.compatibleWithGdr = false;
            }
          }
          else
          {
            const variable = this.GetVariableStore().FindVariable(name);
            if (variable)
            {
              const type = variable.GetType();
              if (type === TriVariableContentType.TRIVARIABLE_TEXTURE_RES || type === TriVariableContentType.TRIVARIABLE_GPUBUFFER || resource.isAutoregister)
              {
                value = variable;
              }
            }
            else if (resource.isAutoregister)
            {
              value = this.GetVariableStore().GetVariable(name);
            }
          }
        }

        if (!value) continue;

        const stored = new Tr2EffectParam();

        stored.sourceName = name;
        stored.sourceValue = value;
        stored.registerIndex = Number(register);
        stored.registerCount = resource.isSRGB ? ResourceFlags.RESOURCE_FLAG_SRGB : 0;
        into.push(stored);
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Resolves a named effect resource and records the pass's use of it through
   * the owner, as Carbon's MapPassParameters does (Tr2Effect.cpp:1804-1809).
   *
   * @param {string} name Constant name.
   * @param {PassParametersOwner} passParameters Owning pass parameters.
   * @returns {object|null} Resolved value.
   */
  _ResolveResourceValue(name, passParameters)
  {
    const resource = this.GetResourceByName(name);

    if (!resource) return null;
    this.AddLoddable(resource, name);
    passParameters.AddUsedResource(resource);

    return resource;
  }

  /**
   * Carbon AddLoddable (Tr2Effect.cpp:2059-2077): a texture parameter the shader maps joins the LOD list, once.
   *
   * @adapted texture LOD is not switched from the effect's annotations: ExtractLodingAnnotations (cpp:2066-2073), which
   *   calls EnableTextureLoding or DisableTextureLoding, is not ported, so each parameter's texture LOD stays off
   * @param {object|null} param The mapped value; only a texture parameter joins.
   * @param {string} _name The name it is mapped by, which ExtractLodingAnnotations reads.
   * @returns {void}
   * @carbon
   */
  AddLoddable(param, _name)
  {
    const loddable = BeClasses.DynamicCast(param, ITriEffectTextureParameter);
    if (loddable !== null && !this.lodTextureParameters.includes(loddable)) this.lodTextureParameters.push(loddable);
  }

  /**
   * Bakes authored constant-parameter values into a stage mirror.
   *
   * @param {Uint8Array} mirror Stage constant mirror.
   * @param {Array} constants Reflected constants.
   * @param {Array} constParameters Authored constant parameters.
   * @returns {void}
   */
  static _BakeConstantParameters(mirror, constants, constParameters)
  {
    for (let i = 0; i < constants.length; i++)
    {
      const constant = constants[i];
      const authored = constParameters.find(parameter => parameter.name === constant.name);

      if (!authored) continue;

      const values = authored.value ?? [];
      const floats = new Float32Array(mirror.buffer, mirror.byteOffset + constant.offset, Math.min(values.length, constant.size / 4));

      floats.set(values.slice(0, floats.length));
    }
  }

  /**
   * Carbon Tr2Effect.cpp:275-278 and :383-387, the one sequence at both sites:
   * release what the resource built, stop listening, let it go.
   *
   * @adapted the link is removed from the manager's expiring links rather than a
   *   native target list, and the WebGPU pass bindings go with the cached data.
   * @returns {void}
   */
  _DetachEffectResource()
  {
    if (this.effectResource) this.RemoveCachedData(this.effectResource);
  }

  /**
   * Carbon Tr2Effect.cpp:397-402: fetches the resolved path and, when the manager
   * answers, listens to it.
   *
   * @adapted the manager holds an expiring link instead of a native target list:
   *   JavaScript has no destructor to remove one.
   * @returns {void}
   */
  _AcquireEffectResource()
  {
    if (!this.actualEffectFilePath) return;

    // Carbon asks the manager for a Tr2EffectRes (BlueInterfaceIID<Tr2EffectRes>, cpp:397): anything else, or
    // nothing, leaves m_effectResource null.
    this.effectResource = BeClasses.DynamicCast(blue.resMan.GetResource(this.actualEffectFilePath), Tr2EffectRes);
    if (this.effectResource) this.effectResource.AddNotifyTarget(this);
  }

  /**
   * Re-runs Initialize after notified fields change, then rebuilds cached
   * shader data at once; always returns true.
   * Carbon: Tr2Effect::OnModified (trinity/trinity/Shader/Tr2Effect.cpp:868-878).
   *
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember()
  {
    this.Initialize();
    this.RebuildCachedDataInternal();
    return true;
  }

  /**
   * Keeps list membership consistent: a removed entry has its reroute
   * destination cleared and is detached from the material, an inserted one is
   * attached, and cached data is rebuilt either way.
   * Carbon declaration: Tr2Effect::OnListModified (trinity/trinity/Shader/Tr2Effect.h:136).
   *
   * @implemented
   * @param {number} event The BLUELISTEVENT value, with its flags.
   * @param {number} _key The index the event refers to; unused.
   * @param {number} _key2 The second index the event refers to; unused.
   * @param {*} value The item inserted or removed.
   * @carbon
   */
  OnListModified(event, _key, _key2, value)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::OnListModified");
    try
    {
      if (event & BLUELISTEVENT.BELIST_LOADING) return;
      const kind = event & BLUELISTEVENT.BELIST_EVENTMASK;
      // Tr2Effect.cpp:905-928 asks the value what it is rather than what it
      // answers to: ITriReroutable for the destination clear, then
      // ITriEffectResourceParameter for the material hooks.
      const resource = BeClasses.DynamicCast(value, ITriEffectResourceParameter);
      if (kind === BLUELISTEVENT.BELIST_REMOVED)
      {
        const reroutable = BeClasses.DynamicCast(value, ITriReroutable);
        if (reroutable) reroutable.SetDestination(null, 0);
        if (resource) resource.OnRemovedFromMaterial(this);
      }
      if (resource && kind === BLUELISTEVENT.BELIST_INSERTED)
      {
        resource.OnAddedToMaterial(this);
      }
      if (kind === BLUELISTEVENT.BELIST_REMOVED || kind === BLUELISTEVENT.BELIST_INSERTED
        || kind === BLUELISTEVENT.BELIST_SWAPPED || kind === BLUELISTEVENT.BELIST_MOVED)
      {
        this.RebuildCachedDataInternal();
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Re-resolves the shader for the current option set and re-binds every
   * parameter and resource to it, rebuilding the screen-size LOD texture list on
   * the way; a no-op while a StartUpdate batch is open. Resolves shader metadata
   * only - no GPU program is created.
   *
   * @adapted it also initializes each variable parameter against the effect's store before mapping the passes, so a parameter built in code, which no load initializes, is resolved; Carbon leaves that to each parameter's own Initialize (TriVariableParameter.cpp:45-56).
   */
  RebuildCachedDataInternal()
  {
    this._PruneOwnedProviders();
    if (this.insideStartUpdate)
    {
      return;
    }
    this.parameterHash = 0xffffffff;
    if (this.effectResource !== null)
    {
      const shader = this.effectResource.GetShader(this.options);
      this.shader = shader;
      // Carbon stamps registration handles while reading the description; the
      // resource layer cannot reach Trinity's tables, so the stamp happens here
      // on the first rebuild that resolves a shader, once per shader.
      if (shader !== null) Tr2EffectStateManager.registerShaderHandles(shader, this.actualEffectFilePath || this.effectFilePath);
    }
    this.lodTextureParameters = [];
    // Carbon initialises the flag here and every rule below only ever CLEARS
    // it (Tr2Effect.cpp:676). Keeping the assignment is right; what was missing
    // is everything that clears it.
    this.compatibleWithGdr = true;

    // Each variable parameter resolves its variable before the passes map, as Carbon's has done at its own
    // Initialize (TriVariableParameter.cpp:45-56), so MapPassResources sees the variable's type.
    const parameters = this.parameters;
    for (let i = 0; i < parameters.length; i++)
    {
      const parameter = parameters[i];
      const variableParameter = BeClasses.DynamicCast(parameter, TriVariableParameter);
      if (variableParameter) variableParameter.Initialize(this.GetVariableStore());
    }

    this._BuildParametersForPasses();
    for (let i = 0; i < parameters.length; i++)
    {
      const parameter = parameters[i];
      parameter.RebuildEffectHandles(this.shader);
    }
    const resources = this.resources;
    for (let i = 0; i < resources.length; i++)
    {
      resources[i].RebuildEffectHandles(this.shader);
    }
  }

  /**
   * Renews device residency, then the effect resource and this owner's notification link through IsGood.
   * Texture parameters are renewed separately by the draw check or the walk that reaches them.
   *
   * Ours: Carbon has no KeepAlive. It keeps things by reference counts and destructors and has no timed sweep.
   * JavaScript has no destructors, so residency is timed and use is the signal.
   *
   * @adapted JavaScript residency is timed: use renews device state and calls the effect resource's IsGood with this owner to renew the resource and its link.
   * @returns {void}
   */
  KeepAlive()
  {
    // Use registers the effect as a device resource; Carbon's constructor does (Tr2DeviceResource.cpp:10-13).
    Tr2DeviceResource.prototype.KeepAlive.call(this);
    if (this.effectResource) this.effectResource.IsGood(this);
  }

  /**
   * Whether this effect is good to draw: its effect resource is good and its shader resolved. Asking is the use
   * signal, so it renews the effect and what it directly needs first. Its textures are renewed and never decide
   * the answer: one that is not loaded falls back, and one that lapsed while drawn would show as black.
   *
   * Ours: Carbon has no Tr2Effect::IsGood. Its effect holds m_effectResource for its whole life, and a released
   * resource nulls `m_shader` through ReleaseCachedData (Tr2Effect.cpp:842-848). Here the resource can expire and
   * be let go. Initialize (Tr2Effect.cpp:378-401) is then the recovery, because the cached shader data went with
   * the resource; the effect answers false until the new resource is ready.
   *
   * It renews at most once a frame while it is good: the first ask in a frame that answers true renews, and every
   * later ask in that frame, one from each pass that draws the effect, answers true without renewing again, while the
   * effect keeps that resource and its shader: a released or replaced resource is asked again, so the answer is always
   * what the walk would give. A false answer is not kept, so a caller polling without frames sees the effect become
   * good. A pick or capture drawn
   * between two frames runs on the same frame counter, so it gets the frame's answer. Frames are the device's ticks,
   * so before the first every ask renews.
   *
   * @adapted No destructors, so residency is timed: IsGood is the use signal, renews the textures it draws with once a frame, and re-initializes an effect whose resource expired.
   * @returns {boolean} Whether the effect can be drawn now.
   */
  IsGood()
  {
    // Carbon's areas count the effect they share (Tr2MeshArea.h:77); ours has one owner, so the first area to end
    // ends it while another still draws with it. This goes when shared effects are counted.
    if (this.IsDestructed()) return false;

    // Frames are the device's ticks; before the first there are none, and every ask renews.
    const frame = g_currentFrameCounter;
    // The true answer stands while what decided it does: the same resource, its shader still built. A released or
    // replaced resource clears the shader (ReleaseCachedData), so the effect is asked again.
    if (frame !== -1 && this._isGoodFrame === frame && this._isGoodResource === this.effectResource && this.shader !== null) return true;

    this.KeepAlive();
    for (let index = 0; index < this.resources.length; index++) this.resources[index].KeepAlive();

    // An effect with no path has nothing to acquire and must not rebuild on every ask.
    if (!this.effectResource && this.effectFilePath) this.Initialize();

    let isGood = true;
    if (!this.effectResource || !this.effectResource.IsGood(this)) isGood = false;
    // Tr2Shader is decoded reflection with no load state of its own: it is ready once the resource hands it over.
    if (!this.shader) isGood = false;

    // A good answer holds for the rest of the frame; a false one is asked again.
    this._isGoodFrame = isGood ? frame : -1;
    this._isGoodResource = isGood ? this.effectResource : null;
    return isGood;
  }

  /**
   * Carbon: Tr2Effect::ReleaseResources (trinity/trinity/Shader/Tr2Effect.cpp:282-302): a full
   * release resets every pass stage's and library input's constant buffer; a partial one keeps them.
   * Destroy is the port of Carbon's `= Tr2ConstantBufferAL()` reset.
   * @implemented
   * @param {number} s TriStorageFlags.
   * @carbon
   */
  ReleaseResources(s)
  {
    if ((s & TriStorageFlags.TRISTORAGE_ALL) !== TriStorageFlags.TRISTORAGE_ALL) return;

    const parametersForPasses = this.parametersForPasses;
    for (let i = 0; i < parametersForPasses.length; i++)
    {
      const technique = parametersForPasses[i];
      const passes = technique.passes;
      for (let j = 0; j < passes.length; j++)
      {
        const pass = passes[j];
        const stageInput = pass.stageInput;
        for (let k = 0; k < stageInput.length; k++)
        {
          const stage = stageInput[k];
          stage.constantBuffer.Destroy();
        }
      }
      const libraries = technique.libraries;
      for (let j = 0; j < libraries.length; j++)
      {
        const library = libraries[j];
        library.globalInput.constantBuffer.Destroy();
        library.localInput.constantBuffer.Destroy();
      }
    }
  }

  /**
   * Carbon: Tr2Effect::OnPrepareResources (trinity/trinity/Shader/Tr2Effect.cpp:304-307).
   * @implemented
   * @returns {boolean} True; the next apply recreates released constant buffers.
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Drops the resolved shader and clears every parameter's and resource's effect
   * handles by rebuilding them against null. Called for a dependency
   * (Tr2Effect.cpp:842-855; notified through resMan), it
   * acts only for this effect's own resource.
   *
   * @param {object} [resource] Resource that released its payload.
   * @carbon
   */
  ReleaseCachedData(resource)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::ReleaseCachedData");
    try
    {
      if (resource !== undefined && resource !== this.effectResource) return;
      this.shader = null;
      const parameters = this.parameters;
      for (let i = 0; i < parameters.length; i++)
      {
        const parameter = parameters[i];
        parameter.RebuildEffectHandles(null);
      }
      const resources = this.resources;
      for (let i = 0; i < resources.length; i++)
      {
        const resource = resources[i];
        resource.RebuildEffectHandles(null);
      }
      this.lodTextureParameters = [];
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Lets go of an expired effect resource: what was built from it, then the reference.
   *
   * Carbon never expires a resource, so it has no such callback. resMan calls this when the link expires, so the link is already gone, and use reacquires from effectFilePath.
   *
   * @param {Tr2EffectRes} resource The expired resource.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.effectResource === resource)
    {
      this._ClearPassBindings();
      this.effectResource = null;
    }
    // The link goes with the data, so a holder releases a resource in one place (Destruct and expiry alike).
    if (resource) resource.RemoveNotifyTarget(this);
  }

  /**
   * Detaches material resources and releases this effect's cached shader handles.
   * Carbon: ~Tr2Effect (trinity/trinity/Shader/Tr2Effect.cpp:266-280).
   * @adapted Manager-owned links replace Carbon's per-resource notify targets.
   * @adapted No renderer effect registry exists here, so there is no UnregisterEffect call.
   * @adapted Explicitly releases minted provider adapters because JS has no member RAII.
   * @returns {void}
   */
  _Destructor()
  {
    const resources = this.resources;
    for (let i = 0; i < resources.length; i++)
    {
      const resource = resources[i];
      resource.OnRemovedFromMaterial(this);
    }
    for (const parameter of this._ownedProviders.keys()) this._ReleaseOwnedProvider(parameter);
    // Release handles while resources remain reachable; this also retires pass bindings. The resources go as a member.
    this.RemoveCachedData(this.effectResource);
  }

  /**
   * Carbon's SetEffectPathName (Tr2Effect.cpp:413-417): stores the authored
   * path and initializes, even when the path is unchanged. An unchanged path
   * keeps its acquired effect resource.
   *
   * @implemented
   * @param {string} path The authored effect path, or empty to clear it.
   * @carbon
   */
  SetEffectPathName(path)
  {
    this.effectFilePath = path ? String(path) : "";
    this.Initialize();
  }

  /**
   * The authored path, not the slash-normalized actualEffectFilePath that
   * Initialize derives from it.
   *
   * @returns {string} The authored effect path.
   * @carbon
   */
  GetEffectPathName()
  {
    return this.effectFilePath;
  }

  /**
   * The effect resource the shader is resolved from, or null before one has been
   * assigned.
   *
   * @returns {Tr2EffectRes|null} The effect resource, or null.
   * @carbon
   */
  GetEffectRes()
  {
    return this.effectResource;
  }

  /**
   * The authored effect name, which is independent of the effect file path.
   *
   * @returns {string} The effect's name.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Appends a resource parameter; the list's INSERTED event attaches it to this
   * material and rebuilds cached data (Tr2Effect.cpp:922-925). Does not check for a
   * duplicate name and always returns true.
   *
   * @param {ITriEffectResourceParameter} parameter The resource parameter; anything else throws a TypeError.
   * @returns {boolean} True.
   * @carbon
   */
  AddResource(parameter)
  {
    // Carbon's signature takes ITriEffectParameter* (h:84) but appends to a
    // list typed to resource parameters, so a non-resource parameter cannot
    // reach the list at all. Refuse it at the door rather than pushing first
    // and attaching after: a failed attach used to leave the parameter in the
    // list permanently unhooked, which is a half-state, not a failure.
    const resource = BeClasses.DynamicCast(parameter, ITriEffectResourceParameter);
    if (!resource)
    {
      throw new TypeError("Tr2Effect.AddResource requires an ITriEffectResourceParameter.");
    }
    this.resources.Append(parameter);
    return true;
  }

  /**
   * Creates and attaches a TriTextureParameter for the name, returning false
   * when a resource already uses that name.
   *
   * @param {string} name The resource's name.
   * @param {string} [resourcePath] The texture path.
   * @returns {boolean} False when a resource already uses the name, otherwise true.
   * @carbon
   */
  AddResourceTexture2D(name, resourcePath = "")
  {
    if (this.GetResourceByName(name))
    {
      return false;
    }
    const parameter = new TriTextureParameter();
    parameter.SetParameterName(name);
    parameter.SetResourcePath(resourcePath);
    return this.AddResource(parameter);
  }

  /**
   * Carbon's SetResourceTexture2D (Tr2Effect.cpp:2287-2298) - assigns the
   * texture path on the named resource when it is a TriTextureParameter,
   * otherwise adds one through AddResourceTexture2D, whose insertion rebuilds
   * the effect. A path change on an existing texture reloads that texture only.
   *
   * @adapted
   * @param {string} name The resource's name.
   * @param {string} [resourcePath] The texture path.
   * @returns {boolean} Whether a texture was added or its path changed.
   * @carbon
   */
  SetResourceTexture2D(name, resourcePath = "")
  {
    const resource = BeClasses.DynamicCast(this.GetResourceByName(name), TriTextureParameter);
    if (resource !== null)
    {
      const updated = resource.resourcePath !== resourcePath;
      resource.SetResourcePath(resourcePath);
      return updated;
    }
    return this.AddResourceTexture2D(name, resourcePath);
  }

  /**
   * Adds a sampler override for the named resource using Carbon's authoring
   * defaults for the fields not passed in (addressW 1, filter 3, mipFilter 2);
   * returns false when an override of that name already exists.
   *
   * @param {string} name The resource's name.
   * @param {number} [addressU] The U address mode.
   * @param {number} [addressV] The V address mode; the U mode by default.
   * @returns {boolean} False when an override of that name exists, otherwise true.
   * @carbon
   */
  AddSamplerOverride(name, addressU = 1, addressV = addressU)
  {
    if (this.HasSamplerOverride(name))
    {
      return false;
    }
    const override = new Tr2SamplerOverride();
    override.name = String(name);
    override.addressU = addressU;
    override.addressV = addressV;
    override.addressW = 1;
    override.filter = 3;
    override.mipFilter = 2;
    this.samplerOverrides.Append(override);
    this.RebuildCachedDataInternal();
    return true;
  }

  /**
   * Adds an authored constant parameter, cloning the value so the caller's
   * vector is not aliased; returns false when a constant of that name already
   * exists.
   *
   * @param {string} name The constant's name.
   * @param {vec4} [value] The value; copied.
   * @returns {boolean} False when a constant of that name exists, otherwise true.
   * @carbon
   */
  AddParameterVector4(name, value = vec4.create())
  {
    if (this.HasParameter(name))
    {
      return false;
    }
    const parameter = new Tr2ConstantEffectParameter();
    parameter.name = String(name);
    parameter.value = vec4.clone(value);
    this.constParameters.Append(parameter);
    this.RebuildCachedDataInternal();
    return true;
  }

  /**
   * Adds a constant parameter with the scalar splatted across all four
   * components, matching Carbon's float authoring.
   *
   * @param {string} name The constant's name.
   * @param {number} [value] The value, put in all four components.
   * @returns {boolean} False when a constant of that name exists, otherwise true.
   * @carbon
   */
  AddParameterFloat(name, value = 0)
  {
    return this.AddParameterVector4(name, vec4.fromValues(value, value, value, value));
  }

  /**
   * Adds a constant parameter from a colour vector; behaviourally identical to
   * AddParameterVector4.
   *
   * @param {string} name The constant's name.
   * @param {vec4} value The colour; copied.
   * @returns {boolean} False when a constant of that name exists, otherwise true.
   * @carbon
   */
  AddParameterColor(name, value)
  {
    return this.AddParameterVector4(name, value);
  }

  /**
   * Merges dynamic parameters by unique name. Values may be raw
   * (number/vector/matrix/res path string) or explicit `{ type, ... }`
   * descriptors; `null` removes. Texture values route to `resources`.
   *
   * Ours: a convenience over Carbon's per-parameter API. Carbon's
   * `SetParameter` overloads create or update ONE parameter by name
   * (Tr2Effect.h:93-102, e.g. Tr2Effect.cpp:2123-2139) and its `Add*`
   * methods only add, refusing an existing name (Tr2Effect.h:84-89). Carbon
   * has no map merge and no remove by name; the nearest is
   * `ClearAllParameters` / `ClearAllResources` (Tr2Effect.h:90-91).
   *
   * @adapted
   * @param {object|null} [values={}] Parameter names mapped to values, descriptors or null.
   * @returns {boolean} Whether any parameter or resource was added, updated or removed.
   */
  SetParameters(values = {})
  {
    // One rebuild for the whole batch, not one per list event.
    const insideStartUpdate = this.insideStartUpdate;
    this.insideStartUpdate = true;

    let updated = false;
    try
    {
      updated = this._SetParametersBatch(values);
    }
    finally
    {
      this.insideStartUpdate = insideStartUpdate;
    }

    if (updated)
    {
      this.RebuildCachedDataInternal();
    }
    return updated;
  }

  /**
   * The body of SetParameters, inside its update batch.
   *
   * @param {object|null} values Parameter names mapped to values, descriptors or null.
   * @returns {boolean} Whether any parameter or resource was added, updated or removed.
   */
  _SetParametersBatch(values)
  {
    let updated = false;
    const names = Object.keys(values ?? {});
    for (let i = 0; i < names.length; i++)
    {
      const name = names[i];
      const value = values[name];
      if (value === undefined) continue;
      if (value === null)
      {
        const removedParameter = this._removeNamed(this.parameters, name);
        const removedResource = this._removeNamed(this.resources, name);
        updated = removedParameter || removedResource || updated;
        continue;
      }
      updated = this._setNamedParameter(name, value) || updated;
    }
    return updated;
  }

  /**
   * Carbon's SetParameter( name, float ) (Tr2Effect.cpp): sets the named
   * Tr2FloatParameter, appending one when the name has none. Each of Carbon's
   * other overloads is its own method below (SetParameter__UInt32,
   * SetParameter__Vector2/3/4, SetParameter__Matrix, SetParameter__GpuBuffer,
   * SetParameter__TextureProvider, SetParameter__TextureAL, SetParameter__BufferAL),
   * because JavaScript has no static types to choose between them.
   *
   * @implemented
   * @param {string} name Parameter name.
   * @param {number} value Float value.
   * @returns {void}
   * @carbon
   */
  SetParameter(name, value)
  {
    this._SetValueParameter(name, Tr2FloatParameter, value);
  }

  /**
   * Carbon's SetParameter( name, uint32_t ): stores the integer's bits as the
   * float parameter's value (reinterpret_cast, Tr2Effect.cpp), which shaders
   * read back with asuint.
   *
   * @implemented
   * @param {string} name Parameter name.
   * @param {number} value Unsigned 32-bit integer.
   * @returns {void}
   * @carbon
   */
  SetParameter__UInt32(name, value)
  {
    this._SetValueParameter(name, Tr2FloatParameter, dwordToFloat(value));
  }

  /**
   * Carbon's SetParameter( name, const Vector2& ): pads to Vector4( x, y, 0, 0 )
   * and sets the Vector4 parameter (Tr2Effect.cpp). The constant slot receives
   * only as many components as it declares.
   *
   * @implemented
   * @param {string} name Parameter name.
   * @param {ArrayLike<number>} value Two components.
   * @returns {void}
   * @carbon
   */
  SetParameter__Vector2(name, value)
  {
    this.SetParameter__Vector4(name, vec4.set(VECTOR4_PAD, value[0], value[1], 0, 0));
  }

  /**
   * Carbon's SetParameter( name, const Vector3& ): pads to Vector4( value, 0 )
   * and sets the Vector4 parameter (Tr2Effect.cpp).
   *
   * @implemented
   * @param {string} name Parameter name.
   * @param {ArrayLike<number>} value Three components.
   * @returns {void}
   * @carbon
   */
  SetParameter__Vector3(name, value)
  {
    this.SetParameter__Vector4(name, vec4.set(VECTOR4_PAD, value[0], value[1], value[2], 0));
  }

  /**
   * Carbon's SetParameter( name, const Vector4& ): sets the named
   * Tr2Vector4Parameter, appending one when the name has none.
   *
   * @implemented
   * @param {string} name Parameter name.
   * @param {ArrayLike<number>} value Four components.
   * @returns {void}
   * @carbon
   */
  SetParameter__Vector4(name, value)
  {
    this._SetValueParameter(name, Tr2Vector4Parameter, value);
  }

  /**
   * Carbon's SetParameter( name, const Matrix& ): sets the named
   * Tr2Matrix4Parameter, appending one when the name has none.
   *
   * @implemented
   * @param {string} name Parameter name.
   * @param {ArrayLike<number>} value Sixteen components.
   * @returns {void}
   * @carbon
   */
  SetParameter__Matrix(name, value)
  {
    this._SetValueParameter(name, Tr2Matrix4Parameter, value);
  }

  /**
   * Carbon's SetParameter( name, ITr2GpuBuffer* ) (Tr2Effect.cpp): sets the
   * buffer on the named Tr2GeometryBufferParameter, adding one when the name
   * has none. Unlike the Tr2BufferAL overload, the buffer is held directly.
   *
   * @implemented
   * @param {string} name Parameter name.
   * @param {?Object} buffer GPU buffer provider, or null to clear.
   * @returns {void}
   * @carbon
   */
  SetParameter__GpuBuffer(name, buffer)
  {
    const parameterName = String(name ?? "");
    const parameter = BeClasses.DynamicCast(this.GetResourceByName(parameterName), Tr2GeometryBufferParameter);
    if (parameter)
    {
      parameter.SetGpuBuffer(buffer);
      return;
    }
    const created = new Tr2GeometryBufferParameter();
    created.name = parameterName;
    created.SetGpuBuffer(buffer);
    this.AddResource(created);
  }

  /**
   * Carbon's SetParameter( name, ITr2TextureProvider*, uavMipLevel = 0 ): a
   * named runtime texture slot fed by a live texture provider.
   *
   * @adapted JavaScript has no overloads: Carbon's SetParameter( name, ITr2TextureProvider*, uavMipLevel ) under its
   *   own name. Coerces name to a string, a null one to ""; the body is our own _SetTextureParameter, whose Create
   *   takes the mip level where Carbon calls SetUavMipLevel after Create.
   * @param {string} name Parameter name.
   * @param {?Object} texture Texture provider, or null to clear.
   * @param {number} [uavMipLevel=0] UAV mip level.
   * @returns {void}
   * @carbon
   */
  SetParameter__TextureProvider(name, texture, uavMipLevel = 0)
  {
    this._SetTextureParameter(String(name ?? ""), texture, uavMipLevel);
  }

  /**
   * Carbon's SetParameter( name, const Tr2TextureAL&, uavMipLevel = 0 )
   * (Tr2Effect.cpp:2221-2256): the slot holds a Tr2TextureReference, reused
   * while it exists, never the texture itself. Null is Carbon's empty
   * Tr2TextureAL{}, which TEMP_PARAM resets a slot with.
   *
   * @adapted JavaScript has no overloads: Carbon's SetParameter( name, const Tr2TextureAL&, uavMipLevel ) under its own
   *   name; null is the empty texture. Coerces name to a string, a null one to ""; the body is our own
   *   _SetTextureALParameter, which also records the reference it makes in _ownedProviders, as there are no destructors
   *   to release it.
   * @param {string} name Parameter name.
   * @param {?Tr2TextureAL} texture Texture, or null for an empty one.
   * @param {number} [uavMipLevel=0] UAV mip level.
   * @returns {void}
   * @carbon
   */
  SetParameter__TextureAL(name, texture, uavMipLevel = 0)
  {
    this._SetTextureALParameter(String(name ?? ""), texture, uavMipLevel);
  }

  /**
   * Carbon's SetParameter( name, const Tr2BufferAL& ) (Tr2Effect.cpp:2258-2285):
   * a named geometry buffer parameter holding a runtime GPU buffer. Null is
   * Carbon's empty Tr2BufferAL{}.
   *
   * @adapted JavaScript has no overloads: Carbon's SetParameter( name, const Tr2BufferAL& ) under its own name; null is
   *   the empty buffer. Coerces name to a string, a null one to ""; the body is our own _SetBufferParameter, which also
   *   records the runtime buffer it makes in _ownedProviders, as there are no destructors to release it.
   * @param {string} name Parameter name.
   * @param {?Tr2BufferAL} buffer Buffer, or null for an empty one.
   * @returns {void}
   * @carbon
   */
  SetParameter__BufferAL(name, buffer)
  {
    this._SetBufferParameter(String(name ?? ""), buffer);
  }

  /**
   * The value overloads' shared body: set the named parameter of this class,
   * or append one. A same-name parameter of a different class is left in
   * place and a new one appended, which is Carbon's behaviour (pinned by
   * `smart mesh uses the real effect Vector4 facade and preserves Carbon
   * wrong-type append`). Appending rebuilds the cached data, as Carbon's
   * BELIST_INSERTED does through OnListModified; a value change does not,
   * since an existing parameter writes through to its bound destination.
   *
   * @param {string} name The parameter's name.
   * @param {Function} Parameter The parameter class.
   * @param {*} value The value, passed to the parameter's SetValue.
   */
  _SetValueParameter(name, Parameter, value)
  {
    const parameterName = String(name ?? "");
    const existing = findByName(this.parameters, parameterName);
    if (BeClasses.DynamicCast(existing, Parameter) !== null)
    {
      existing.SetValue(value);
      return;
    }
    const parameter = new Parameter();
    parameter.name = parameterName;
    parameter.SetValue(value);
    this.parameters.Append(parameter);
  }

  /**
   * Carbon's buffer overload (`Tr2Effect.cpp:2258-2285`): a named geometry
   * buffer parameter holding a runtime GPU buffer, reused when the slot exists.
   *
   * @param {string} parameterName The parameter's name.
   * @param {object|null} buffer The GPU buffer, or null for an empty one.
   */
  _SetBufferParameter(parameterName, buffer)
  {
    // Carbon casts both (BlueCastPtr, cpp:2231, 2234).
    const parameter = BeClasses.DynamicCast(this.GetResourceByName(parameterName), Tr2GeometryBufferParameter);
    const held = parameter ? BeClasses.DynamicCast(parameter.GetGpuBuffer(), Tr2RuntimeGpuBuffer) : null;

    if (held)
    {
      held.SetGpuBuffer(buffer);
      return;
    }

    const runtimeBuffer = new Tr2RuntimeGpuBuffer();

    runtimeBuffer.SetGpuBuffer(buffer);

    if (parameter)
    {
      this._ReleaseOwnedProvider(parameter);
      parameter.SetGpuBuffer(runtimeBuffer);
      this._ownedProviders.set(parameter, { provider: runtimeBuffer, kind: "buffer" });
      return;
    }

    const created = new Tr2GeometryBufferParameter();

    created.name = parameterName;
    created.SetGpuBuffer(runtimeBuffer);
    this.AddResource(created);
    this._ownedProviders.set(created, { provider: runtimeBuffer, kind: "buffer" });
  }

  /**
   * Carbon's Tr2TextureAL overload (Tr2Effect.cpp:2221-2256). It never rebuilds the effect: a new slot rebuilds
   * through its insertion (OnListModified, cpp:918-926), and a new reference on an existing slot does not.
   *
   * @param {string} parameterName The parameter's name.
   * @param {object|null} texture The texture, or null for an empty one.
   * @param {number} uavMipLevel The mip level used when bound as an unordered-access view.
   */
  _SetTextureALParameter(parameterName, texture, uavMipLevel)
  {
    const parameter = BeClasses.DynamicCast(this.GetResourceByName(parameterName), Tr2RuntimeTextureParameter);

    if (parameter)
    {
      parameter.SetUavMipLevel(uavMipLevel);

      const held = BeClasses.DynamicCast(parameter.GetTextureProvider(), Tr2TextureReference);

      if (held)
      {
        const current = held.GetTexture();
        if (current === texture || (current && texture && current.Equals(texture))) return;
        held.SetTexture(texture);
        return;
      }
    }

    const reference = new Tr2TextureReference();

    reference.SetTexture(texture);

    if (parameter)
    {
      this._ReleaseOwnedProvider(parameter);
      parameter.SetTextureProvider(reference);
      this._ownedProviders.set(parameter, { provider: reference, kind: "texture" });
    }
    else
    {
      const created = new Tr2RuntimeTextureParameter();

      created.Create(parameterName, reference, uavMipLevel);
      this.AddResource(created);
      this._ownedProviders.set(created, { provider: reference, kind: "texture" });
    }
  }

  /**
   * Carbon's texture overload (Tr2Effect.cpp:2113-2131): a named slot fed by a live texture. An existing slot takes
   * the provider and mip level in place, with no rebuild; a new one, a null texture's included, is added, and its
   * insertion rebuilds the effect (OnListModified, cpp:918-926).
   *
   * @param {string} parameterName The parameter's name.
   * @param {object|null} texture The texture provider.
   * @param {number} uavMipLevel The mip level used when bound as an unordered-access view.
   */
  _SetTextureParameter(parameterName, texture, uavMipLevel)
  {
    const existing = BeClasses.DynamicCast(this.GetResourceByName(parameterName), Tr2RuntimeTextureParameter);

    if (existing)
    {
      existing.SetTextureProvider(texture);
      existing.SetUavMipLevel(uavMipLevel);
      return;
    }

    const parameter = new Tr2RuntimeTextureParameter();

    parameter.Create(parameterName, texture, uavMipLevel);
    this.AddResource(parameter);
  }

  /**
   * Creates a parameter from a raw value using the class-declared isValue
   * claims, or reads an explicit `{ type, ... }` descriptor with DictReader.
   * Explicit fields follow the native reader's persisted-member conversion
   * and Initialize contract, not a live graph edit. The surrounding name map
   * and type aliases are this effect author's convenience API.
   *
   * @param {string} name Fallback parameter name.
   * @param {*} value Raw value or a descriptor of a registered class.
   * @returns {ITriEffectParameter|null} The parameter, or null if no class claims the value.
   */
  static createParameterFromValue(name, value)
  {
    if (value && typeof value === "object" && !Array.isArray(value) && !ArrayBuffer.isView(value))
    {
      const ExplicitClass = Tr2Effect._resolveExplicitParameterClass(value);
      if (!ExplicitClass)
      {
        return null;
      }
      const { type, Type, _type, ...fields } = value;
      const parameter = new DictReader().CreateObject(fields, ExplicitClass);
      if (name && !getNamedValue(parameter))
      {
        parameter.name = String(name);
      }
      return parameter;
    }
    const parameterTypes = Tr2Effect.INFERRED_PARAMETER_TYPES;
    for (let i = 0; i < parameterTypes.length; i++)
    {
      const ParameterClass = parameterTypes[i];
      if (!ParameterClass.isValue(value))
      {
        continue;
      }
      const parameter = new ParameterClass();
      parameter.name = String(name ?? "");
      if (ParameterClass === TriTextureParameter)
      {
        parameter.SetResourcePath(value);
      }
      else
      {
        parameter.SetValue(value);
      }
      return parameter;
    }
    return null;
  }

  /**
   * Removes the named entry from one of the effect's collections; the REMOVED
   * event detaches a resource from the material. Returns whether anything was
   * removed.
   *
   * @param {BlueList} list The collection.
   * @param {string} name The entry's name.
   * @returns {boolean} Whether an entry was removed.
   */
  _removeNamed(list, name)
  {
    const existing = findByName(list, name);
    if (!existing)
    {
      return false;
    }
    list.splice(list.indexOf(existing), 1);
    this._PruneOwnedProviders();
    return true;
  }

  /**
   * Assigns a dynamic parameter by name, reusing the existing model when its
   * class claims the value and otherwise creating one and replacing the old
   * entry; string values route to the texture resource list instead. Throws
   * TypeError when no registered parameter class can represent the value.
   *
   * @param {string} name The parameter's name.
   * @param {*} value The value or descriptor; a string is a texture path.
   * @returns {boolean} Whether the parameter or texture changed.
   */
  _setNamedParameter(name, value)
  {
    if (typeof value === "string")
    {
      return this._setNamedTexture(name, value);
    }
    const existing = findByName(this.parameters, name);
    if (existing && existing.constructor.isValue && existing.constructor.isValue(value))
    {
      existing.SetValue(value);
      return true;
    }
    const created = Tr2Effect.createParameterFromValue(name, value);
    if (!created)
    {
      throw new TypeError(`Tr2Effect.SetParameters cannot infer a parameter type for "${name}".`);
    }
    if (BeClasses.DynamicCast(created, TriTextureParameter))
    {
      const existingResource = findByName(this.resources, name);
      if (existingResource)
      {
        this.resources.Replace(this.resources.indexOf(existingResource), created);
      }
      else
      {
        this.resources.Append(created);
      }
      this._PruneOwnedProviders();
      return true;
    }
    if (existing)
    {
      this.parameters.Replace(this.parameters.indexOf(existing), created);
    }
    else
    {
      this.parameters.Append(created);
    }
    return true;
  }

  /**
   * Points the named texture resource at a res path, creating and attaching a
   * TriTextureParameter when absent; returns false when the path is already that
   * value, and throws TypeError for non-string values.
   *
   * @param {string} name The resource's name.
   * @param {string} value The texture path.
   * @returns {boolean} Whether a texture was added or its path changed.
   */
  _setNamedTexture(name, value)
  {
    if (typeof value !== "string")
    {
      throw new TypeError(`Tr2Effect: the texture "${name}" needs a res path string.`);
    }
    // Tr2Effect.cpp:2257-2268 casts, and a resource that is not a texture
    // parameter falls through to AddResourceTexture2D, which refuses a name
    // already taken - so a non-texture resource of that name is a no-op.
    const texture = BeClasses.DynamicCast(this.GetResourceByName(name), TriTextureParameter);
    if (texture)
    {
      if (texture.resourcePath === value)
      {
        return false;
      }
      texture.SetResourcePath(value);
      return true;
    }
    return this.AddResourceTexture2D(name, value);
  }

  /**
   * Resolves a descriptor's `Type`/`type`/`_type` field to a parameter
   * constructor, directly or through the schema registry; returns null when no
   * type field is present and throws TypeError for an unregistered class name.
   *
   * @param {object} value The descriptor.
   * @returns {Function|null} The parameter class, or null when there is no type field.
   */
  static _resolveExplicitParameterClass(value)
  {
    const explicit = value.Type ?? value.type ?? value._type;
    if (!explicit)
    {
      return null;
    }
    if (typeof explicit === "function")
    {
      return explicit;
    }
    const Registered = getRegisteredConstructor(String(explicit));
    if (!Registered)
    {
      throw new TypeError(`Unknown effect parameter type "${explicit}".`);
    }
    return Registered;
  }

  /**
   * Ordered parameter constructors considered when inferring a parameter from a value.
   * @type {ReadonlyArray<Function>}
   */
  static INFERRED_PARAMETER_TYPES = Object.freeze([
    Tr2FloatParameter,
    Tr2Vector2Parameter,
    Tr2Vector3Parameter,
    Tr2Vector4Parameter,
    Tr2Matrix4Parameter,
    TriTextureParameter
  ]);

  /**
   * Empties both the constant and dynamic parameter lists inside one
   * StartUpdate/EndUpdate batch, so cached data rebuilds once at the end.
   *
   * @carbon
   */
  ClearAllParameters()
  {
    this.StartUpdate();
    this.constParameters.Clear();
    this.parameters.Clear();
    this.EndUpdate();
  }

  /**
   * Detaches every resource from this material and empties the resource list,
   * then rebuilds cached data.
   *
   * @carbon
   */
  ClearAllResources()
  {
    const resources = this.resources;
    for (let i = 0; i < resources.length; i++)
    {
      const resource = resources[i];
      // Tr2Effect.cpp:270-273 calls through the typed list, as above.
      resource.OnRemovedFromMaterial(this);
    }
    this.resources.Clear();
    this.RebuildCachedDataInternal();
  }

  /**
   * Sets a shader option, adding it when absent; cached data is rebuilt only
   * when the value actually changes, since options select the shader
   * permutation.
   *
   * @param {string} name The option's name.
   * @param {string} value The option's value.
   * @carbon
   */
  SetOption(name, value)
  {
    const existing = findByName(this.options, name);
    if (existing)
    {
      if (existing.value !== value)
      {
        existing.value = String(value);
        this.RebuildCachedDataInternal();
      }
      return;
    }
    const option = new Tr2ShaderOption();
    option.name = String(name);
    option.value = String(value);
    this.options.Append(option);
    this.RebuildCachedDataInternal();
  }

  /**
   * Drops the named option so the shader resolves with its default permutation
   * again.
   *
   * @param {string} name The option's name.
   * @carbon
   */
  ResetOption(name)
  {
    // Tr2Effect.cpp:570-581: the first option of the name goes, and only then is cached data rebuilt.
    for (let i = 0; i < this.options.length; ++i)
    {
      if (this.options[i].name === name)
      {
        this.options.Remove(i);
        this.RebuildCachedDataInternal();
        return;
      }
    }
  }

  /**
   * The option's value, or the empty string when the option is not set.
   *
   * @param {string} name The option's name.
   * @returns {string} The option's value, or "".
   * @carbon
   */
  GetOption(name)
  {
    const option = findByName(this.options, name);
    return option !== null ? option.value : "";
  }

  /**
   * Looks the name up in the dynamic parameters first, then the resources;
   * authored constant parameters are not searched.
   *
   * @param {string} name The parameter's name.
   * @returns {object|null} The dynamic parameter or resource, or null.
   * @carbon
   */
  GetParameterByName(name)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::GetParameterByName");
    try
    {
      return this.FindParameterByName(name) ?? this.GetResourceByName(name);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * The dynamic parameter with this shader name, or null; resources and constant
   * parameters are not consulted.
   *
   * @param {string} name The parameter's name.
   * @returns {object|null} The dynamic parameter, or null.
   * @carbon
   */
  FindParameterByName(name)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::FindParameterByName");
    try
    {
      return this.parameters.find(parameter => getNamedValue(parameter) === name) ?? null;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * The resource parameter with this shader name, or null.
   *
   * @param {string} name The resource's name.
   * @returns {object|null} The resource parameter, or null.
   * @carbon
   */
  GetResourceByName(name)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::GetResourceByName");
    try
    {
      return this.resources.find(parameter => getNamedValue(parameter) === name) ?? null;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Whether a sampler override is authored for this resource name.
   *
   * @param {string} name The resource's name.
   * @returns {boolean} Whether an override uses the name.
   * @carbon
   */
  HasSamplerOverride(name)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::HasSamplerOverride");
    try
    {
      return this.samplerOverrides.some(value => value.name === name);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Whether an authored constant parameter uses this name; dynamic parameters
   * and resources do not count.
   *
   * @param {string} name The constant's name.
   * @returns {boolean} Whether a constant parameter uses the name.
   * @carbon
   */
  HasParameter(name)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2Effect::HasParameter");
    try
    {
      return this.constParameters.some(value => value.name === name);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Whether any collection - parameters, resources or constant parameters -
   * already claims the name; the duplicate guard PopulateParameters uses.
   *
   * @param {string} name The name.
   * @returns {boolean} Whether any collection uses the name.
   */
  _hasParameterLike(name)
  {
    return !!(this.GetParameterByName(name) || this.HasParameter(name));
  }

  /**
   * Whether the resolved shader both marks the name SasUiVisible and exposes it
   * as a constant or as a stage resource (UAVs are not searched); the predicate
   * PruneParameters keeps parameters and resources on (Tr2Effect.cpp:1084-1121, :1144-1181).
   *
   * @param {string} name The parameter's name.
   * @returns {boolean} Whether the shader marks it SasUiVisible and reflects it.
   */
  _isShaderParameterVisible(name)
  {
    const shader = this.shader;
    if (!Tr2Effect.getBool(shader, name, "SasUiVisible", false)) return false;
    if (shader.GetConstant(name) !== null) return true;

    const techniques = shader.GetEffectDescription().techniques;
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
          for (const sampler of stage.resources.values()) if (sampler.name === name) return true;
        }
      }
    }
    return false;
  }

  /**
   * Resolves an authored effect path to the compiled path a backend loads.
   *
   * Carbon's `ConvertEffectPath` (Tr2Effect.cpp:309-370) does three things:
   * lowercases, substitutes `/effect/` for `/effect.<platform>/`, and replaces
   * the extension with the shader-model suffix. This did only the first half of
   * the first one - a backslash swap - so `actualEffectFilePath` still ended in
   * `.fx` and no extension route could ever match it.
   *
   * An authored path always resolves, before a backend is configured too: the
   * platform name is never absent, as in Carbon, where it is a compile-time
   * constant ("dx11" in the headless stub build, TrinityALForward.h:64-68).
   *
   * Adapted: when the committed backend's own tree differs from the installed
   * platform (`Tr2EffectRes.CommitBackend`), an authored `/effect/` path is
   * looked for there first, through `BePaths::FileExists`; a file found loads
   * as stored, and otherwise the path resolves to the platform's tree and is
   * translated. Carbon has one compiled tree per platform; a browser has the
   * shader compiler's library and stored overlays for its backend beside the
   * shipped containers it translates.
   *
   * @param {string} path Authored effect path.
   * @param {object} [options] Overrides for the installed configuration.
   * @returns {string} Compiled path; "" only for an empty path.
   */
  static convertEffectPath(path, options = {})
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "ConvertEffectPath");
    try
    {
      const authored = String(path ?? "");

      if (!authored) return "";

      const installed = GetEffectPathDefaults();
      const platformName = options.platformName || installed.platformName;
      const shaderModel = options.shaderModel ?? installed.shaderModel ?? "high";
      const normalized = NormalizeResourcePath(authored);
      const authoredEffect = normalized.endsWith(".fx") && normalized.includes("/effect/");

      const backend = Tr2EffectRes.GetBackend();
      if (authoredEffect && options.platformName === undefined && backend !== null && backend.target !== platformName)
      {
        const provided = ResolveEffectPath(normalized, { platformName: backend.target, shaderModel });
        if (blue.paths.FileExists(provided)) return provided;
      }

      return ResolveEffectPath(normalized, { platformName, shaderModel });
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Flattens a canonical shader's technique/pass tree into stage inputs.
   *
   * @param {Tr2Shader} shader The shader.
   * @returns {object[]} The stage inputs of every pass of every technique.
   */
  static iterateShaderStages(shader)
  {
    const stages = [];
    const desc = shader.GetEffectDescription();
    const techniques = desc.techniques;
    for (let i = 0; i < techniques.length; i++)
    {
      const technique = techniques[i];
      const passes = technique.passes;
      for (let j = 0; j < passes.length; j++)
      {
        const pass = passes[j];
        stages.push(...pass.stageInputs);
      }
    }
    return stages;
  }

  /**
   * Returns a canonical stage resource map's descriptions in iteration order.
   *
   * @param {Map} values The stage's resource map; anything else throws a TypeError.
   * @returns {object[]} The resource descriptions.
   */
  static iterateResources(values)
  {
    if (!(values instanceof Map))
    {
      throw new TypeError("Tr2Effect stage resources must be a Map.");
    }
    return [...values.values()];
  }

  /**
   * A parameter's boolean annotation: the first of the name, read only when it is a BOOL, else the default; also the
   * default without a shader, or for a parameter the shader annotates nothing for.
   *
   * Carbon: GetBool (trinity/trinity/Shader/Tr2Effect.cpp:1698-1703, and the map's :1668-1684)
   *
   * @param {Tr2Shader|null} shader The shader whose annotations are read.
   * @param {string} parameterName The parameter's name.
   * @param {string} annotationName The annotation's name.
   * @param {boolean} [defaultValue] The value when there is no BOOL annotation of the name.
   * @returns {boolean} The annotation's value, or the default.
   */
  static getBool(shader, parameterName, annotationName, defaultValue = false)
  {
    // TRINITY_STATS_ZONE (Tr2Effect.cpp:1670, :1700).
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "GetBool");
    try
    {
      const annotations = shader !== null && parameterName ? shader.GetParameterAnnotations(parameterName) : null;
      if (annotations === null || !annotationName) return defaultValue;
      for (let i = 0; i < annotations.length; i++)
      {
        const annotation = annotations[i];
        if (annotation.name !== annotationName) continue;
        return annotation.type === Tr2EffectParameterAnnotationType.BOOL ? annotation.boolValue : defaultValue;
      }
      return defaultValue;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Builds the parameter model matching a reflected shader constant - matrix,
   * vector or scalar - seeded with the shader-authored defaults; a 16-component
   * constant whose name contains `Reflection` becomes an EnvMapTransform
   * variable parameter instead. Returns null for non-FLOAT constants, which
   * Carbon does not surface as parameters, and for arrays.
   *
   * @param {object} constant The reflected constant.
   * @param {ArrayBufferView} constantValues The stage's constant default values.
   * @returns {ITriEffectParameter|null} The parameter, or null for a non-float or array constant.
   */
  static convertEffectConstant(constant, constantValues)
  {
    // Carbon only populates parameters for FLOAT constants; INT/UINT/BOOL
    // constants are skipped. String types accepted for pre-enum reflection data.
    const constantType = constant.type;
    if (constantType !== undefined && constantType !== null &&
      constantType !== Tr2EffectConstant.Type.FLOAT && constantType !== "FLOAT")
    {
      return null;
    }
    const name = constant.name ?? "";
    const dimension = Number(constant.dimension ?? 1);
    const elements = Number(constant.elements ?? 1);
    // CE-441, fixed upstream in trinity b239aafe0: arrays have no parameter type and keep the default values the
    // shader declares (Tr2Effect.cpp:132-136); Carbon at a0d47196 made a TriFloatArrayParameter.
    if (elements > 1)
    {
      return null;
    }
    if (dimension === 16 && name.includes("Reflection"))
    {
      const parameter = new TriVariableParameter();
      parameter.name = name;
      parameter.variableName = "EnvMapTransform";
      parameter.Initialize();
      return parameter;
    }
    if (dimension === 16)
    {
      const parameter = new Tr2Matrix4Parameter();
      parameter.name = name;
      Tr2Effect.readComponents(parameter.value, constant, constantValues, 16);
      return parameter;
    }
    if (dimension === 2)
    {
      const parameter = new Tr2Vector2Parameter();
      parameter.name = name;
      Tr2Effect.readComponents(parameter.value, constant, constantValues, 2);
      return parameter;
    }
    if (dimension === 3)
    {
      const parameter = new Tr2Vector3Parameter();
      parameter.name = name;
      Tr2Effect.readComponents(parameter.value, constant, constantValues, 3);
      return parameter;
    }
    if (dimension > 1)
    {
      const parameter = new Tr2Vector4Parameter();
      parameter.name = name;
      parameter.value = Tr2Effect.readVector4(constant, constantValues);
      return parameter;
    }
    const parameter = new Tr2FloatParameter();
    parameter.name = name;
    parameter.value = Tr2Effect.readScalar(constant, constantValues);
    return parameter;
  }

  /**
   * Builds a TriTextureParameter for texture resources and a
   * Tr2GeometryBufferParameter for everything else.
   *
   * @param {object} resource The reflected resource.
   * @returns {ITriEffectResourceParameter} The resource parameter.
   */
  static convertEffectResource(resource)
  {
    if (Tr2Effect.isTextureResource(resource))
    {
      const parameter = new TriTextureParameter();
      parameter.SetParameterName(resource.name ?? "");
      return parameter;
    }
    const parameter = new Tr2GeometryBufferParameter();
    parameter.name = resource.name ?? "";
    return parameter;
  }

  /**
   * Classifies a reflected resource as a texture: string types containing
   * TEXTURE but not BUFFER, or numeric types 1..5 (TEXTURE_1D through
   * TEXTURE_TYPELESS); buffer types start at 6.
   *
   * @param {object} resource The reflected resource.
   * @returns {boolean} Whether it is a texture.
   */
  static isTextureResource(resource)
  {
    const type = resource.type;
    if (typeof type === "string")
    {
      return type.includes("TEXTURE") && !type.includes("BUFFER");
    }
    // Tr2EffectResource texture types are TEXTURE_1D(1)..TEXTURE_TYPELESS(5);
    // Carbon routes TYPELESS to TriTextureParameter too. Buffers start at 6.
    return Number(type) >= 1 && Number(type) <= 5;
  }

  /**
   * Reads a constant's shader-authored default scalar, preferring an inline
   * value and otherwise a little-endian float32 at the constant's offset into
   * the stage's constantValues; 0 when neither is available.
   *
   * @param {object} constant The reflected constant.
   * @param {ArrayBufferView} values The stage's constant default values.
   * @returns {number} The default value, or 0.
   */
  static readScalar(constant, values)
  {
    if (typeof constant.value === "number")
    {
      return constant.value;
    }
    if (ArrayBuffer.isView(values))
    {
      const offset = Number(constant.offset ?? 0);
      if (offset >= 0 && offset + 4 <= values.byteLength)
      {
        return new DataView(values.buffer, values.byteOffset, values.byteLength).getFloat32(offset, true);
      }
    }
    return 0;
  }

  /**
   * Reads the shader-authored default components for a constant into the
   * parameter's value slot (Carbon reads them straight from constantValues
   * at the constant's offset). Missing data leaves the class default.
   *
   * @param {ArrayLike<number>} out Receives the components.
   * @param {object} constant The reflected constant.
   * @param {ArrayBufferView} values The stage's constant default values.
   * @param {number} count The number of components.
   * @returns {ArrayLike<number>} out.
   */
  static readComponents(out, constant, values, count)
  {
    if (constant.value && typeof constant.value.length === "number")
    {
      for (let i = 0; i < count; i++)
      {
        out[i] = Number(constant.value[i]) || 0;
      }
      return out;
    }
    if (ArrayBuffer.isView(values))
    {
      const view = new DataView(values.buffer, values.byteOffset, values.byteLength);
      const offset = Number(constant.offset ?? 0);
      if (offset >= 0 && offset + count * 4 <= values.byteLength)
      {
        for (let i = 0; i < count; i++)
        {
          out[i] = view.getFloat32(offset + i * 4, true);
        }
      }
    }
    return out;
  }

  /**
   * Reads the shader-authored default vec4 of a constant out of the stage's constantValues, or from the constant's inline value when it has one.
   *
   * @param {object} constant The reflected constant.
   * @param {ArrayBufferView} values The stage's constant default values.
   * @returns {vec4} a newly allocated vector; components outside the buffer stay 0
   */
  static readVector4(constant, values)
  {
    if (constant.value && typeof constant.value.length === "number")
    {
      return vec4.fromValues(constant.value[0] ?? 0, constant.value[1] ?? 0, constant.value[2] ?? 0, constant.value[3] ?? 0);
    }
    const out = vec4.create();
    if (ArrayBuffer.isView(values))
    {
      const view = new DataView(values.buffer, values.byteOffset, values.byteLength);
      const offset = Number(constant.offset ?? 0);
      for (let i = 0; i < 4; i++)
      {
        const componentOffset = offset + i * 4;
        if (componentOffset >= 0 && componentOffset + 4 <= values.byteLength)
        {
          out[i] = view.getFloat32(componentOffset, true);
        }
      }
    }
    return out;
  }


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }
}


