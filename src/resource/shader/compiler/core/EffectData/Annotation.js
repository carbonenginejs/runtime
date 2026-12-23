// Source: trinity/shadercompiler/EffectData.h:572-595

/**
 * One annotation value: Carbon's `Annotation`.
 *
 * Carbon stores `floatValue` and `intValue` in a union and saves the four
 * bytes as a float for every non-string type, so an int or bool annotation
 * is saved as its integer's bit pattern. The two accessors here share four
 * bytes the same way.
 */
export class Annotation
{
    /** Stable name independent of minification; no registry is required. */
    static className = "Annotation";

    /** An `AnnotationType` value. */
    type = 0;

    /** Ours: the four bytes of Carbon's float floatValue and int32_t intValue union, read through the accessors. */
    _bits = new DataView(new ArrayBuffer(4));

    /** stringValue (StringReference) */
    stringValue = "";

    /**
     * Reads the union's four bytes as a float, little-endian.
     *
     * @returns {number} The union read as a 32-bit float.
     */
    get floatValue()
    {
        return this._bits.getFloat32(0, true);
    }

    /**
     * Writes a float into the union's four bytes, little-endian.
     *
     * @param {number} value Stored as a 32-bit float.
     */
    set floatValue(value)
    {
        this._bits.setFloat32(0, value, true);
    }

    /**
     * Reads the union's four bytes as a signed integer, little-endian.
     *
     * @returns {number} The union read as a 32-bit signed integer.
     */
    get intValue()
    {
        return this._bits.getInt32(0, true);
    }

    /**
     * Writes a signed integer into the union's four bytes, little-endian.
     *
     * @param {number} value Stored as a 32-bit signed integer.
     */
    set intValue(value)
    {
        this._bits.setInt32(0, value, true);
    }

    /**
     * Reads the union's four bytes as an unsigned integer, little-endian.
     *
     * @returns {number} The union's four bytes as an unsigned integer, as the container stores them.
     */
    GetBits()
    {
        return this._bits.getUint32(0, true);
    }

    // Source: trinity/shadercompiler/EffectData.h:35-41

    /**
     * Carbon's `AnnotationType`.
     */
    static AnnotationType = Object.freeze({
        ANNOTATION_TYPE_BOOL: 0,
        ANNOTATION_TYPE_INT: 1,
        ANNOTATION_TYPE_FLOAT: 2,
        ANNOTATION_TYPE_STRING: 3
    });
}
