import { blueEnums, EnumRegistrationType } from "#enums/CjsBlueEnumRegistry";
// Source: trinity/trinityal/Tr2RenderContextEnum.h (SwapEffect, PresentInterval, RenderState)

export { RenderState } from "#resource/consts";

export const SwapEffect = {
    SWAP_EFFECT_DISCARD: 0,
    SWAP_EFFECT_SEQUENTIAL: 1
};

export const PresentInterval = {
    PRESENT_INTERVAL_IMMEDIATE: 0,
    PRESENT_INTERVAL_ONE: 1
};

// Definition-site Blue registration preserves Carbon chooser order and exposure.
// Tr2MainWindowState's presentation interval uses Carbon's exposed chooser.
blueEnums.Create("trinity.Tr2RenderContextEnum.PresentInterval", PresentInterval, {
  exposedName: "PRESENT_INTERVAL", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "IMMEDIATE", value: PresentInterval.PRESENT_INTERVAL_IMMEDIATE, description: "" },
    { name: "ONE", value: PresentInterval.PRESENT_INTERVAL_ONE, description: "" }
  ]
});
// Registered as Carbon registers it (trinity/trinity/Tr2RenderContext_Blue.cpp:271).
blueEnums.Create("trinity.Tr2RenderContextEnum.SwapEffect", SwapEffect, {
  exposedName: "SWAP_EFFECT", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "DISCARD", value: SwapEffect.SWAP_EFFECT_DISCARD, description: "" },
    { name: "SEQUENTIAL", value: SwapEffect.SWAP_EFFECT_SEQUENTIAL, description: "" }
  ]
});

/** Tr2RenderContextEnum scanline ordering of a display mode. */
export const ScanlineOrdering = Object.freeze({
    SCANLINE_ORDER_UNSPECIFIED: 0,
    SCANLINE_ORDER_PROGRESSIVE: 1,
    SCANLINE_ORDER_UPPER_FIELD_FIRST: 2,
    SCANLINE_ORDER_LOWER_FIELD_FIRST: 3
});

/** Tr2RenderContextEnum display scaling of a display mode. */
export const DisplayScaling = Object.freeze({
    DISPLAY_SCALING_UNSPECIFIED: 0,
    DISPLAY_SCALING_CENTERED: 1,
    DISPLAY_SCALING_STRETCHED: 2
});

// Carbon registers neither enum; its choosers are Tr2RenderContext_Blue.cpp:250 and :258.
// Source: trinity/trinity/Tr2RenderContext_Blue.cpp:250
blueEnums.Create("trinity.Tr2RenderContextEnum_ScanlineOrdering_Chooser", ScanlineOrdering, {
  chooser: [
    { name: "UNSPECIFIED", value: ScanlineOrdering.SCANLINE_ORDER_UNSPECIFIED, description: "" },
    { name: "PROGRESSIVE", value: ScanlineOrdering.SCANLINE_ORDER_PROGRESSIVE, description: "" },
    { name: "UPPER_FIELD_FIRST", value: ScanlineOrdering.SCANLINE_ORDER_UPPER_FIELD_FIRST, description: "" },
    { name: "LOWER_FIELD_FIRST", value: ScanlineOrdering.SCANLINE_ORDER_LOWER_FIELD_FIRST, description: "" }
  ]
});

// Source: trinity/trinity/Tr2RenderContext_Blue.cpp:258
blueEnums.Create("trinity.Tr2RenderContextEnum_DisplayScaling_Chooser", DisplayScaling, {
  chooser: [
    { name: "UNSPECIFIED", value: DisplayScaling.DISPLAY_SCALING_UNSPECIFIED, description: "" },
    { name: "CENTERED", value: DisplayScaling.DISPLAY_SCALING_CENTERED, description: "" },
    { name: "STRETCHED", value: DisplayScaling.DISPLAY_SCALING_STRETCHED, description: "" }
  ]
});

/** When a frame's phases begin and end, as the device marks them. Carbon's `Tr2RenderContextEnum::FrameEvent` (Tr2RenderContextEnum.h:424-432). */
export const FrameEvent = Object.freeze({
    FRAME_EVENT_UPDATE_STARTED: 0,
    FRAME_EVENT_UPDATE_FINISHED: 1,
    FRAME_EVENT_PRESENT_STARTED: 2,
    FRAME_EVENT_PRESENT_FINISHED: 3,
    FRAME_EVENT_RENDERING_STARTED: 4,
    FRAME_EVENT_RENDERING_FINISHED: 5
});
