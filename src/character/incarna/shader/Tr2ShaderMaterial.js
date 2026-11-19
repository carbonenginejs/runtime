import { CjsGraph } from "../../../global/graph/CjsGraph.js";
// Incarna: retired from Carbon. Donor: trinity a198e5da~1, Shader/Tr2ShaderMaterial.h and _Blue.cpp. See ../README.md.
import { exposure as be } from "#be";
import { blue } from "#blue";
import { IRoot } from "#exposure/IRoot";
import { CjsSchema, meta, type } from "#schema";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { Tr2Effect } from "../../../trinity/shader/Tr2Effect.js";
import { ITriEffectResourceParameter } from "../../../trinity/shader/parameter/ITriEffectResourceParameter.js";
import { Tr2ShaderManager } from "./Tr2ShaderManager.js";

/** Each resource manager's shader library, once loaded. */
const loadedLibraries = new WeakMap();

/** Each resource manager's shader library load, while it runs and after. */
const libraryLoads = new WeakMap();

/**
 * The material an Incarna mesh area holds in place of a Tr2Effect: a high-level
 * shader name and its parameters.
 *
 * Carbon removed the class in trinity a198e5da (2017-06-30), and current
 * Carbon names it only in comments (`trinity/trinity/Tr2Blitter.cpp:77`). Its
 * persisted members and their flags are those of
 * `Shader/Tr2ShaderMaterial_Blue.cpp` at a198e5da~1. Carbon's class also mapped
 * IInitialize, to bind device shaders, and INotify; ours binds none, so it maps
 * neither. It maps itself and, as a JavaScript compatibility adaptation, Tr2Effect
 * so an area can hold it until conversion. This adds no effect methods or lifecycle interfaces.
 *
 * It is read, then converted: `CreateEffect` gives the Tr2Effect it becomes, and
 * the owner drops the material. Until then it sits in
 * `Tr2MeshArea.effect`, through that compatibility interface.
 *
 * @adapted converted to a Tr2Effect, not bound as a device resource
 */
@meta.define({
  name: "Tr2ShaderMaterial",
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "highLevelShaderName", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "parameters", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "defaultSituation", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ],
  chainTo: IRoot
})
export class Tr2ShaderMaterial extends IRoot
{

  /** `m_materialName`: the material's name. */
  @type.string
  name = "";

  /** `m_highLevelShaderName`: the shader library's shader this material uses, such as "IncarnaDetailed". */
  @type.string
  highLevelShaderName = "";

  /**
   * The shader's parameters, keyed by parameter name. The records store a
   * dictionary of the ordinary parameter classes (TriTextureParameter,
   * Tr2FloatParameter, Tr2Vector2/3/4Parameter), each carrying its own name.
   */
  @type.map("ITriEffectParameter")
  parameters = new Map();

  /**
   * Space-separated situation names, such as "TwoSided SHLighting FlatNormal".
   * Absent from most records.
   */
  @type.string
  defaultSituation = "";

  /** Incarna's shader library: a Tr2ShaderManager of every Tr2HighLevelShader. */
  static shaderLibraryPath = "res:/graphics/shaders/shaderdescriptions.black";

  /**
   * Always false: a material is drawn only as the Tr2Effect it becomes.
   *
   * @adapted the batch path asks an area's effect `IsGood()` before drawing it.
   *   Answering false makes an area that still holds this material, such as one
   *   read without initializing, skip cleanly instead of failing mid-render.
   * @returns {boolean} false.
   */
  IsGood()
  {
    return false;
  }

  /**
   * The Tr2Effect this material becomes. Textures go to its `resources` and
   * constants to its `parameters`, as Tr2Effect keeps them. The parameter
   * objects move rather than copy, so the material is spent; its owner drops
   * it. The effect's path follows once the shader library names the
   * shader's source (`_ResolveEffectPath`), and setting it initializes the
   * effect.
   *
   * No row is chosen from `defaultSituation`, so the effect draws a container's
   * first row, which is what current Carbon's `Tr2EffectRes` reads below
   * container version 5 (`trinity/trinity/Resources/Tr2EffectRes.cpp:232-234`).
   * That was not this class's path: Carbon's material chose its row from the
   * shader's permute tags against a situation
   * (`Tr2HighLevelShader::CreateDefinesFromSituation`, trinity a198e5da~1), and
   * that selection is not ported.
   *
   * @adapted row selection is not ported, so the effect draws the container's first row
   * @returns {Tr2Effect} The effect, its path still unset.
   */
  CreateEffect()
  {
    const effect = new Tr2Effect();
    effect.name = this.highLevelShaderName;
    for (const parameter of this.parameters.values())
    {
      if (!parameter) continue;
      if (CjsGraph.cast(parameter, ITriEffectResourceParameter)) effect.resources.push(parameter);
      else effect.parameters.push(parameter);
    }
    this.parameters.clear();
    this._ResolveEffectPath(effect);
    return effect;
  }

  /**
   * Sets the effect's path from the shader library: the material's
   * Tr2HighLevelShader names its source (`shaderPath`), and
   * `compiledEffectPath` gives the compiled container. The name alone is not
   * enough, since IncarnaSimple_Shadow's source is IncarnaDetailed_Shadow.fx.
   *
   * @adapted the library loads asynchronously. Once `loadShaderLibrary` has
   *   loaded it for the resource manager, the path is set before this returns, so
   *   `CreateEffect` gives an effect that has it; until then the path arrives
   *   after the effect exists. A library that fails to load, or a shader it
   *   lacks, leaves the effect without a path; it never draws, and the failure is
   *   logged.
   * @param {Tr2Effect} effect The effect from `CreateEffect`.
   * @returns {Promise<void>} Settles once the path is set or the failure logged.
   */
  async _ResolveEffectPath(effect)
  {
    const name = this.highLevelShaderName;
    let library = loadedLibraries.get(blue.resMan) ?? null;
    if (library === null)
    {
      try
      {
        library = await Tr2ShaderMaterial.loadShaderLibrary(blue.resMan);
      }
      catch (error)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Shader library ${Tr2ShaderMaterial.shaderLibraryPath} failed to load for ${name}: ${error?.message ?? error}`);
        return;
      }
    }
    const shader = library.shaderLibrary.find(candidate => candidate?.name === name);
    if (!shader)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", `Shader library has no high-level shader ${name}`);
      return;
    }
    effect.SetEffectPathName(Tr2ShaderMaterial.compiledEffectPath(shader.shaderPath));
  }

  /**
   * The compiled container for a high-level shader's source, in the shipped
   * dx11 tree: `res:/graphics/shaders/compiled/dx11/<file name>.fxt`, the file
   * name lowercased and the source's folder dropped. Holds for every one of
   * build 1142708's 75 shaders, including the visualizers, whose sources sit
   * in `graphics/shaders/visualizers/`. The dx11 container is named because a
   * translation made in memory keeps its source path.
   *
   * @implemented
   * @param {string} shaderPath A Tr2HighLevelShader's `shaderPath`.
   * @returns {string} The compiled container's path.
   */
  static compiledEffectPath(shaderPath)
  {
    const file = String(shaderPath).split("/").pop().replace(/\.fx$/iu, "").toLowerCase();
    return `res:/graphics/shaders/compiled/dx11/${file}.fxt`;
  }

  /**
   * Loads the shader library once per resource manager and keeps it, so every
   * material resolves its path from the same library. A material converted
   * after the load resolves its path at once (`_ResolveEffectPath`); a caller
   * that needs loaded statics to hold their effects' paths awaits this first.
   * A failed load is not kept, so a later call tries again.
   *
   * @implemented
   * @param {object} resourceManager The `BlueResMan` to load through.
   * @returns {Promise<Tr2ShaderManager>} The library.
   * @throws {TypeError} When the file is not a Tr2ShaderManager.
   */
  static loadShaderLibrary(resourceManager)
  {
    let load = libraryLoads.get(resourceManager);
    if (!load)
    {
      load = resourceManager.LoadObject(Tr2ShaderMaterial.shaderLibraryPath).then(object =>
      {
        const library = CjsGraph.cast(object, Tr2ShaderManager);
        if (!library) throw new TypeError(`Shader library ${Tr2ShaderMaterial.shaderLibraryPath} is not a Tr2ShaderManager`);
        loadedLibraries.set(resourceManager, library);
        return library;
      });
      load.catch(() => libraryLoads.delete(resourceManager));
      libraryLoads.set(resourceManager, load);
    }
    return load;
  }

}

CjsSchema.be.interface(Tr2Effect)(Tr2ShaderMaterial, { kind: "class" });
