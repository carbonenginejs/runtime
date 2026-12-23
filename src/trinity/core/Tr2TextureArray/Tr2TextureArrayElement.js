// Source: trinity/trinity/Tr2TextureArray.h
//   trinity/trinity/Tr2TextureArray.cpp



/**
 * Element handle returned by {@link Tr2TextureArray.AddElement}.
 *
 * Carbon's handle is a shared_ptr whose Data destructor calls
 * `RemoveElement` (Tr2TextureArray.cpp:233-236). JavaScript has no
 * deterministic destruction, so the owner calls `Release()` when it is done
 * with the slice. Carbon quirk: an invalid handle reports
 * element index 0, the same value as a valid slot 0 (cpp:216-219), which is
 * why every consumer applies the +1 bias itself.
 */
export class Tr2TextureArrayElement
{

    /** m_data->m_array (Tr2TextureArrayPtr) @carbon */
    _array = null;

    /** m_data->m_index (uint32_t) @carbon */
    _index = 0;

    /**
     * Creates a handle; internal - only AddElement constructs valid ones.
     *
     * @param {Tr2TextureArray|null} [array=null] The owning array; null makes an invalid handle.
     * @param {number} [index=0] The slice index inside the array.
     */
    constructor(array = null, index = 0)
    {
        this._array = array;
        this._index = index;
    }

    /**
     * Reports whether this handle names a live slice.
     *
     * @returns {boolean} True when the handle has an owning array.
     */
    IsValid()
    {
        return this._array !== null;
    }

    /**
     * The slice index inside the array; 0 when invalid (Carbon cpp:216-219).
     *
     * @returns {number} The slice index, or 0.
     */
    GetElementIndex()
    {
        return this._array !== null ? this._index : 0;
    }

    /**
     * The owning array, or null for an invalid handle.
     *
     * @returns {Tr2TextureArray|null} The owning array, or null.
     */
    GetArray()
    {
        return this._array;
    }

    /**
     * The owning array's realized texture (Carbon cpp:222-229), or null -
     * realization is the abstraction layer's; it parks the AL object on the
     * array's `texture` field and every live handle sees it.
     *
     * @returns {*} The array's `texture` field, or null.
     */
    GetTexture()
    {
        return this._array ? this._array.texture : null;
    }

    /**
     * Frees the slice (Carbon's Data destructor, cpp:233-236). Idempotent.
     *
     * @adapted This unregistered value handle uses explicit Release instead of shared_ptr<Data> final release (Tr2TextureArray.h:23-32); no _Destructor is needed.
     */
    Release()
    {
        if (this._array === null) return;
        this._array.RemoveElement(this._index);
        this._array = null;
        this._index = 0;
    }

}
