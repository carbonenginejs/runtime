// Source: trinity/trinityal/include/upscaling/Tr2UpscalingAL.h
// Source: trinity/trinityal/src/upscaling/Tr2UpscalingAL.cpp
import { meta } from "#schema";
import { DispatchRequirements, INVALID_UPSCALING_CONTEXT_ID } from "../consts/upscaling.js";
import { UpscalingContextParamsEqual } from "./upscalingAL.js";

/** Carbon's function-static CONTEXT_ID (src/upscaling/Tr2UpscalingAL.cpp:290): the next context's id. */
let nextContextId = 0;

/**
 * One upscaling context: the render and display sizes, the upscaling amount and the jitter of one view, and the
 * dispatch that turns a render-size image into a display-size one. A technique makes its contexts.
 *
 * Carbon: Tr2UpscalingContextAL (trinity/trinityal/include/upscaling/Tr2UpscalingAL.h:166-210)
 */
export class Tr2UpscalingContextAL
{
  /** m_setting (Tr2UpscalingAL::Setting) */
  _setting = 0;

  /** m_frameGeneration (bool) */
  _frameGeneration = false;

  /** m_displayWidth (uint32_t) */
  _displayWidth = 0;

  /** m_displayHeight (uint32_t) */
  _displayHeight = 0;

  /** m_renderWidth (uint32_t) */
  _renderWidth = 0;

  /** m_renderHeight (uint32_t) */
  _renderHeight = 0;

  /** m_upscaling (float): the display size over the render size. */
  _upscaling = 0;

  /** m_jitterIndex (uint32_t) */
  _jitterIndex = 0;

  /** m_jitterX (float) */
  _jitterX = 0;

  /** m_jitterY (float) */
  _jitterY = 0;

  /** m_jitterXScale (float) */
  _jitterXScale = 2;

  /** m_jitterYScale (float) */
  _jitterYScale = -2;

  /** m_params (Tr2UpscalingAL::UpscalingContextParams) */
  _params = null;

  /** m_id (uint32_t) */
  _id = 0;

  /**
   * Carbon: Tr2UpscalingContextAL::Tr2UpscalingContextAL (src/upscaling/Tr2UpscalingAL.cpp:275-300).
   *
   * @param {number} setting A `UpscalingSetting`.
   * @param {boolean} frameGeneration Whether frame generation is asked for.
   * @param {object} params The context params: displayWidth, displayHeight, sourceFormat, depthFormat, allowFramegen,
   *   renderContext.
   */
  constructor(setting, frameGeneration, params)
  {
    this._setting = setting;
    this._displayWidth = params.displayWidth;
    this._displayHeight = params.displayHeight;
    this._params = params;

    this._id = nextContextId++;
    if (this._id === INVALID_UPSCALING_CONTEXT_ID)
    {
      // The invalid id is reserved; ids start again from 0.
      this._id = 0;
      nextContextId = 1;
    }

    this._frameGeneration = frameGeneration && params.allowFramegen;
  }

  /**
   * Carbon: Tr2UpscalingContextAL::Reuse (src/upscaling/Tr2UpscalingAL.cpp:306-309).
   *
   * @param {object} params The params a new context would be made for.
   * @returns {boolean} Whether this context serves them.
   */
  Reuse(params)
  {
    return UpscalingContextParamsEqual(this._params, params);
  }

  /**
   * Carbon: Tr2UpscalingContextAL::SetupForReuse (src/upscaling/Tr2UpscalingAL.cpp:311-313). Nothing in the base.
   *
   * @returns {void}
   */
  SetupForReuse()
  {
  }

  /**
   * Carbon: Tr2UpscalingContextAL::GetID (src/upscaling/Tr2UpscalingAL.cpp:316-319).
   *
   * @returns {number} The context's id.
   */
  GetID()
  {
    return this._id;
  }

  /**
   * Carbon: Tr2UpscalingContextAL::GetRenderDimensions (src/upscaling/Tr2UpscalingAL.cpp:321-325).
   *
   * @adapted Carbon's two out-parameters become a returned { width, height }.
   * @returns {{width: number, height: number}} The size the scene renders at.
   */
  GetRenderDimensions()
  {
    return { width: this._renderWidth, height: this._renderHeight };
  }

  /**
   * Carbon: Tr2UpscalingContextAL::GetDisplayDimensions (src/upscaling/Tr2UpscalingAL.cpp:327-331).
   *
   * @adapted Carbon's two out-parameters become a returned { width, height }.
   * @returns {{width: number, height: number}} The size the context outputs.
   */
  GetDisplayDimensions()
  {
    return { width: this._params.displayWidth, height: this._params.displayHeight };
  }

  /**
   * Carbon: Tr2UpscalingContextAL::GetJitter (src/upscaling/Tr2UpscalingAL.cpp:333-337).
   *
   * @adapted Carbon's two out-parameters become a returned { x, y }.
   * @returns {{x: number, y: number}} The jitter in clip units.
   */
  GetJitter()
  {
    return { x: this._jitterXScale * this._jitterX / this._renderWidth, y: this._jitterYScale * this._jitterY / this._renderHeight };
  }

  /**
   * Carbon: Tr2UpscalingContextAL::SetHudLessTexture (src/upscaling/Tr2UpscalingAL.cpp:339-341). Nothing in the base.
   *
   * @param {object|null} _texture The HUD-less texture.
   * @returns {void}
   */
  SetHudLessTexture(_texture)
  {
  }

  /**
   * Carbon: Tr2UpscalingContextAL::GetMipLevelBias (src/upscaling/Tr2UpscalingAL.cpp:343-351).
   *
   * @param {boolean} temporal Whether the technique is temporal.
   * @returns {number} The texture mip bias for the render size.
   */
  GetMipLevelBias(temporal)
  {
    let mipBias = Math.fround(Math.log2(Math.fround(1 / this._upscaling)));
    if (temporal)
    {
      mipBias -= 1;
    }
    return mipBias;
  }

  /**
   * Carbon: Tr2UpscalingContextAL::GetUpscalingAmount (src/upscaling/Tr2UpscalingAL.cpp:353-356).
   *
   * @returns {number} The display size over the render size.
   */
  GetUpscalingAmount()
  {
    return this._upscaling;
  }

  /**
   * Carbon: Tr2UpscalingContextAL::AreDispatchParametersValid (src/upscaling/Tr2UpscalingAL.cpp:358-394): the input and
   * output, and each texture the dispatch requirements name, are present.
   *
   * @adapted Carbon logs each missing parameter (CCP_LOGERR); this returns false without a message.
   * @param {object} dispatchParameters The dispatch parameters.
   * @returns {boolean} Whether they are complete.
   */
  AreDispatchParametersValid(dispatchParameters)
  {
    let valid = dispatchParameters.input !== null && dispatchParameters.output !== null;
    const requirements = this.GetDispatchRequirements();
    if (requirements & DispatchRequirements.DEPTH && dispatchParameters.depth === null) valid = false;
    if (requirements & DispatchRequirements.OPAQUE_ONLY && dispatchParameters.opaqueOnly === null) valid = false;
    if (requirements & DispatchRequirements.REACTIVE && dispatchParameters.reactive === null) valid = false;
    if (requirements & DispatchRequirements.VELOCITY && dispatchParameters.velocity === null) valid = false;
    return valid;
  }

  /**
   * Carbon: Tr2UpscalingContextAL::GetDispatchRequirements (include/upscaling/Tr2UpscalingAL.h:181), pure virtual.
   *
   * @abstract
   * @returns {number} `DispatchRequirements` bits.
   */
  @meta.abstract
  GetDispatchRequirements()
  {
  }

  /**
   * Carbon: Tr2UpscalingContextAL::UpdateJitter (include/upscaling/Tr2UpscalingAL.h:182), pure virtual.
   *
   * @abstract
   * @returns {void}
   */
  @meta.abstract
  UpdateJitter()
  {
  }

  /**
   * Carbon: Tr2UpscalingContextAL::HasSharpening (include/upscaling/Tr2UpscalingAL.h:183), pure virtual.
   *
   * @abstract
   * @returns {boolean} Whether the dispatch sharpens.
   */
  @meta.abstract
  HasSharpening()
  {
  }

  /**
   * Carbon: Tr2UpscalingContextAL::Dispatch (include/upscaling/Tr2UpscalingAL.h:192), pure virtual.
   *
   * @abstract
   * @param {object} _dispatchParameters The dispatch parameters.
   * @returns {number} A `UpscalingResult`.
   */
  @meta.abstract
  Dispatch(_dispatchParameters)
  {
  }
}

meta.define(Tr2UpscalingContextAL, { name: "Tr2UpscalingContextAL" });
