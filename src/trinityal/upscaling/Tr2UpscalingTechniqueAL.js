// Source: trinity/trinityal/include/upscaling/Tr2UpscalingAL.h
// Source: trinity/trinityal/src/upscaling/Tr2UpscalingAL.cpp
import { meta } from "#schema";
import { INVALID_UPSCALING_CONTEXT_ID } from "../consts/upscaling.js";
import { FrameEvent } from "../../global/consts/renderContext/presentation.js";

/**
 * An upscaling technique enabled on the primary render context: its setting and frame-generation choice, and the
 * contexts it makes, by id.
 *
 * Carbon: Tr2UpscalingTechniqueAL (trinity/trinityal/include/upscaling/Tr2UpscalingAL.h:128-162)
 */
export class Tr2UpscalingTechniqueAL
{
  /** m_frameGeneration (bool) */
  _frameGeneration = false;

  /** m_setting (Tr2UpscalingAL::Setting) */
  _setting = 0;

  /** m_technique (Tr2UpscalingAL::Technique) */
  _technique = 0;

  /** m_renderContext (Tr2RenderContextAL&) */
  _renderContext = null;

  /** m_contexts: the contexts this technique made, by id. */
  _contexts = new Map();

  /**
   * Carbon: Tr2UpscalingTechniqueAL::Tr2UpscalingTechniqueAL (src/upscaling/Tr2UpscalingAL.cpp:154-171).
   *
   * @adapted the adapter is not taken: a browser has one, and no technique here asks it what it supports.
   * @param {object} renderContext The primary render context.
   * @param {number} technique A `UpscalingTechnique`.
   * @param {number} setting A `UpscalingSetting`.
   * @param {boolean} frameGeneration Whether frame generation is asked for.
   */
  constructor(renderContext, technique, setting, frameGeneration)
  {
    this._renderContext = renderContext;
    this._technique = technique;
    this._setting = setting;
    this._frameGeneration = frameGeneration;
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::MarkFrameEvent (src/upscaling/Tr2UpscalingAL.cpp:202-212): every context's
   * jitter moves on when rendering starts.
   *
   * @param {number} frameEvent A `FrameEvent`.
   * @returns {void}
   */
  MarkFrameEvent(frameEvent)
  {
    if (frameEvent !== FrameEvent.FRAME_EVENT_RENDERING_STARTED) return;
    for (const context of this._contexts.values()) context.UpdateJitter();
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::SanitizeState (src/upscaling/Tr2UpscalingAL.cpp:167-188): frame generation only
   * where supported, and a setting the technique lacks becomes the nearest one it has.
   *
   * @returns {void}
   */
  SanitizeState()
  {
    const availableSettings = this.GetAvailableSettings();
    this._frameGeneration = this._frameGeneration && this.SupportsFrameGeneration();
    if (availableSettings.length !== 0 && !availableSettings.includes(this._setting))
    {
      let bestCandidate = availableSettings[0];
      let leastDistance = Infinity;
      for (let i = 0; i < availableSettings.length; i++)
      {
        const currentDistance = Math.abs(this._setting - availableSettings[i]);
        if (leastDistance > currentDistance)
        {
          bestCandidate = availableSettings[i];
          leastDistance = currentDistance;
        }
      }
      this._setting = bestCandidate;
    }
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::ReleaseResources (src/upscaling/Tr2UpscalingAL.cpp:163-165). Nothing in the base.
   *
   * @returns {void}
   */
  ReleaseResources()
  {
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::GetAvailableSettings (src/upscaling/Tr2UpscalingAL.cpp:190-193), declared pure
   * (include/upscaling/Tr2UpscalingAL.h:147) and defined empty.
   *
   * @returns {number[]} The `UpscalingSetting` values the technique offers.
   */
  GetAvailableSettings()
  {
    return [];
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::GetState (src/upscaling/Tr2UpscalingAL.cpp:195-200).
   *
   * @adapted Carbon's three out-parameters become a returned record.
   * @returns {{technique: number, setting: number, frameGeneration: boolean}} What is enabled.
   */
  GetState()
  {
    return { technique: this._technique, setting: this._setting, frameGeneration: this._frameGeneration };
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::GetContext (src/upscaling/Tr2UpscalingAL.cpp:215-223).
   *
   * @param {number} upscalingContextId The context id.
   * @returns {object|null} The context, or null.
   */
  GetContext(upscalingContextId)
  {
    return this._contexts.get(upscalingContextId) ?? null;
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::CreateContext (src/upscaling/Tr2UpscalingAL.cpp:225-252): reuses the existing
   * context when it serves the params, otherwise deletes it and makes a new one, refusing a display under 2x2.
   *
   * @adapted Carbon logs the under-2x2 refusal (CCP_LOGWARN); this returns null without a message.
   * @param {object} params The context params.
   * @param {number} existingContext A context id, or `INVALID_UPSCALING_CONTEXT_ID`.
   * @returns {object|null} The context, or null.
   */
  CreateContext(params, existingContext)
  {
    if (existingContext !== INVALID_UPSCALING_CONTEXT_ID)
    {
      const context = this._contexts.get(existingContext);
      if (context !== undefined && context.Reuse(params))
      {
        context.SetupForReuse();
        return context;
      }
      this.DeleteContext(existingContext);
    }
    // A display under 2x2 cannot be rendered into.
    if (params.displayWidth < 2 || params.displayHeight < 2) return null;
    const context = this.CreateContextInstance(params);
    if (context === null) return null;
    this._contexts.set(context.GetID(), context);
    return context;
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::DeleteContext (src/upscaling/Tr2UpscalingAL.cpp:254-264).
   *
   * @param {number} contextId The context id.
   * @returns {void}
   */
  DeleteContext(contextId)
  {
    this._contexts.delete(contextId);
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::IsAvailable (src/upscaling/Tr2UpscalingAL.cpp:266-269).
   *
   * @returns {boolean} True.
   */
  IsAvailable()
  {
    return true;
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::SupportsFrameGeneration (src/upscaling/Tr2UpscalingAL.cpp:270-273).
   *
   * @returns {boolean} False.
   */
  SupportsFrameGeneration()
  {
    return false;
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::IsTemporal (include/upscaling/Tr2UpscalingAL.h:146), pure virtual.
   *
   * @abstract
   * @returns {boolean} Whether the technique reprojects earlier frames.
   */
  @meta.abstract
  IsTemporal()
  {
  }

  /**
   * Carbon: Tr2UpscalingTechniqueAL::CreateContextInstance (include/upscaling/Tr2UpscalingAL.h:156), pure virtual.
   *
   * @abstract
   * @param {object} _params The context params.
   * @returns {object|null} A new context.
   */
  @meta.abstract
  CreateContextInstance(_params)
  {
  }
}

meta.define(Tr2UpscalingTechniqueAL, { name: "Tr2UpscalingTechniqueAL" });
