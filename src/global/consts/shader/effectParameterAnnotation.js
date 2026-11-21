// Source: trinity/trinity/Shader/Tr2EffectDescription.h:126-139

/**
 * Carbon's `Tr2EffectParameterAnnotation::Type`: which member of the annotation's union holds its value
 * (Tr2EffectDescription.h:132-138). Shared vocabulary: the effect reader (`Tr2EffectParameterAnnotation.Type`) and the
 * UI record's converter (`VarEntryUI.fromShaderAnnotations`, in global/blueexposure, which may not import resource)
 * read the same values.
 *
 * @enum {number}
 */
export const Tr2EffectParameterAnnotationType = Object.freeze({
    BOOL: 0,
    INT: 1,
    FLOAT: 2,
    STRING: 3
});
