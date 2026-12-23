import { BeClasses } from "#exposure/registry";

import { coerceNonNegativeInteger } from "#utils/validation";
import { CjsError } from "#utils/errors";
import { BlueAsyncRes, blue } from "#blue";

import { CjsAudioBufferRes } from "./CjsAudioBufferRes.js";
import { meta } from "#schema";

/**
 * Individually addressable audio resource representing one complete file over either a complete or windowed physical source.
 *
 * The resource keeps semantic media identity independent from its ingress.
 * Loose files, prepared files, API results, and bank windows therefore expose
 * the same byte and lifetime methods.
 */
export class CjsAudioRes extends BlueAsyncRes
{

    /** The media metadata given at construction or set later, read through its getter. */
    _audioInfo = {};

    /** The physical source this file's bytes come from (a whole file or a bank), or null. */
    _backing = null;

    /** The locks this resource holds on its backing, one for each of its own, released with them. */
    _backingLocks = 0;

    /** The file's length within the backing, or null for the rest of it from the offset. */
    _byteLength = null;

    /** Where the file starts within the backing, in bytes. */
    _offset = 0;

    /**
     * Creates an unregistered semantic audio resource with optional metadata.
     *
     * The metadata is `values.info` when present, otherwise `values` itself.
     * When `values.backing` is set, the backing and its `offset`/`byteLength`
     * window are bound through SetBackingResource.
     *
     * @param {object|null} [values=null] Metadata and optional backing window.
     */
    constructor(values = null)
    {
        super();

        if (values)
        {
            this.SetAudioInfo(values.info ?? values);

            if (values.backing)
            {
                this.SetBackingResource(values.backing, values);
            }
        }
    }

    /**
     * Replaces immutable semantic metadata before the resource is registered.
     *
     * @param {object|null} [values=null] Metadata to copy shallowly; a missing value, non-object or array throws a TypeError.
     * @returns {CjsAudioRes} This resource.
     */
    SetAudioInfo(values = null)
    {
        if (!values || typeof values !== "object" || Array.isArray(values))
        {
            throw new TypeError("CjsAudioRes info must be an object");
        }

        this._audioInfo = { ...values };
        return this;
    }

    /**
     * Returns immutable media, language, source, and path metadata.
     *
     * @returns {object} The stored metadata object.
     */
    GetAudioInfo()
    {
        return this._audioInfo;
    }

    /**
     * Binds the shared physical resource and this file's byte window.
     *
     * @implemented
     * @param {CjsAudioBufferRes} backing Physical owner shared by logical bank windows.
     * @param {object} [options={}] Window bounds.
     * @param {number} [options.offset=0] Byte offset in the physical source.
     * @param {number|null} [options.byteLength=null] Byte length, or remaining source length.
     * @returns {CjsAudioRes} This logical resource.
     */
    SetBackingResource(backing, {
        offset = 0,
        byteLength = null,
    } = {})
    {
        if (!(BeClasses.DynamicCast(backing, CjsAudioBufferRes)))
        {
            throw new TypeError(
                "CjsAudioRes backing must be a CjsAudioBufferRes",
            );
        }

        const normalizedOffset = CjsAudioRes.normalizeNonNegativeInteger(
            offset,
            "CjsAudioRes offset",
        );
        const normalizedByteLength = byteLength === null
            || byteLength === undefined
            ? null
            : CjsAudioRes.normalizeNonNegativeInteger(
                byteLength,
                "CjsAudioRes byteLength",
            );

        if (this._backing && this._backing !== backing)
        {
            throw new CjsError(
                "CJS_AUDIO_RESOURCE_CONFLICT",
                `Audio resource backing changed: ${this.GetPath()}`,
                {
                    details: {
                        path: this.GetPath(),
                    },
                },
            );
        }
        if (this._backing
            && (this._offset !== normalizedOffset
                || this._byteLength !== normalizedByteLength))
        {
            throw new CjsError(
                "CJS_AUDIO_RESOURCE_CONFLICT",
                `Audio resource window changed: ${this.GetPath()}`,
                {
                    details: {
                        path: this.GetPath(),
                    },
                },
            );
        }

        this._backing = backing;
        this._offset = normalizedOffset;
        this._byteLength = normalizedByteLength;

        if (!this.IsPrepared())
        {
            this._isPrepared = this._isGood = true;
        }

        return this;
    }

    /**
     * Returns the shared physical source resource.
     *
     * @returns {CjsAudioBufferRes|null} The bound backing, or null before one is bound.
     */
    GetBackingResource()
    {
        return this._backing;
    }

    /**
     * Returns this file's offset within the shared physical source.
     *
     * @returns {number} Byte offset.
     */
    GetSourceOffset()
    {
        return this._offset;
    }

    /**
     * Returns the declared file length, or null when it is source-sized.
     *
     * @returns {number|null} Byte length, or null for the rest of the backing from the offset.
     */
    GetByteLength()
    {
        return this._byteLength;
    }

    /**
     * Returns detached bytes and metadata for this file or one requested range.
     *
     * A temporary child/backing lock covers loading and copying. The returned
     * ArrayBuffer cannot keep a complete bank payload alive accidentally.
     *
     * @param {object} [options={}] Range and backing load options.
     * @param {number} [options.offset=0] Byte offset within this file.
     * @param {number|null} [options.byteLength=null] Byte count, or null for the rest of the file.
     * @param {...*} [options.loadOptions] Remaining keys, passed to the backing's GetByteView.
     * @returns {Promise<object>} This resource's metadata spread with `bytes`, `offset`, `byteLength`, `totalByteLength` and `complete`.
     */
    async GetBytes({
        offset = 0,
        byteLength = null,
        ...loadOptions
    } = {})
    {
        if (!this._backing)
        {
            throw new CjsError(
                "CJS_AUDIO_BACKING_UNAVAILABLE",
                `Audio resource has no backing source: ${this.GetPath()}`,
                {
                    details: {
                        path: this.GetPath(),
                    },
                },
            );
        }

        this.Lock();

        try
        {
            const source = await this._backing.GetByteView(loadOptions);
            const available = source.byteLength - this._offset;
            const totalByteLength = this._byteLength ?? available;

            if (available < 0 || totalByteLength > available)
            {
                throw new CjsError(
                    "CJS_AUDIO_SOURCE_WINDOW_INVALID",
                    `Audio source window exceeds its backing bytes: ${this.GetPath()}`,
                    {
                        details: {
                            path: this.GetPath(),
                            sourceOffset: this._offset,
                            sourceByteLength: source.byteLength,
                            byteLength: totalByteLength,
                        },
                    },
                );
            }

            const range = CjsAudioRes.normalizeRange(
                offset,
                byteLength,
                totalByteLength,
            );
            const start = this._offset + range.offset;
            const bytes = source.slice(start, start + range.byteLength).buffer;

            return {
                ...this._audioInfo,
                bytes,
                offset: range.offset,
                byteLength: bytes.byteLength,
                totalByteLength,
                complete: range.offset === 0
                    && bytes.byteLength === totalByteLength,
            };
        }
        finally
        {
            this.Unlock();
        }
    }

    /**
     * Loads this semantic resource and resolves to the resource handle.
     *
     * @param {object} [options={}] Options passed to GetBytes.
     * @returns {Promise<CjsAudioRes>} This resource once its bytes have been read.
     */
    async GetObject(options = {})
    {
        await this.GetBytes(options);
        return this;
    }

    /**
     * Renews both the child identity and its shared backing identity.
     *
     * @returns {CjsAudioRes} This resource.
     */
    KeepAlive()
    {
        super.KeepAlive();
        if (this._backing !== null) this._backing.KeepAlive();
        return this;
    }

    /**
     * Renews the child identity and the shared backing payload lease.
     *
     * @implemented
     * @returns {CjsAudioRes} This logical resource.
     */
    KeepPayloadAlive()
    {
        super.KeepAlive();
        if (this._backing) this._backing.KeepAlive();
        return this;
    }

    /**
     * Locks this child and increments the shared backing lock count.
     *
     * @implemented
     * @returns {number} Logical resource lock count after balancing its backing lock.
     */
    Lock()
    {
        const count = blue.resMan.LockResource(this);

        if (!this._backing)
        {
            return count;
        }

        try
        {
            blue.resMan.LockResource(this._backing);
            this._backingLocks += 1;
            return count;
        }
        catch (cause)
        {
            blue.resMan.UnlockResource(this);
            throw cause;
        }
    }

    /**
     * Unlocks this child and releases one shared backing lock.
     *
     * @implemented
     * @returns {number} Logical resource lock count after balancing its backing lock.
     */
    Unlock()
    {
        const count = blue.resMan.UnlockResource(this);

        if (this._backingLocks > 0)
        {
            this._backingLocks -= 1;
            if (this._backing) blue.resMan.UnlockResource(this._backing);
        }

        return count;
    }

    /**
     * Normalizes one safe integer used by audio byte windows.
     *
     * @param {*} value Value to coerce.
     * @param {string} label Name quoted in the error when the value is not a non-negative safe integer.
     * @returns {number} The coerced integer.
     */
    static normalizeNonNegativeInteger(value, label)
    {
        // Byte-identical to the shared coercion, message included. Kept as a
        // static because callers reach it through the class.
        return coerceNonNegativeInteger(value, label);
    }

    /**
     * Normalizes a requested range within one semantic audio file.
     *
     * Throws a RangeError when the range runs past the file's end.
     *
     * @param {*} offsetValue Requested byte offset.
     * @param {*} byteLengthValue Requested byte count, or null/undefined for the rest of the file.
     * @param {number} totalByteLength File length in bytes.
     * @returns {{offset: number, byteLength: number}} The validated range.
     */
    static normalizeRange(offsetValue, byteLengthValue, totalByteLength)
    {
        const offset = this.normalizeNonNegativeInteger(
            offsetValue,
            "Audio byte offset",
        );
        const byteLength = byteLengthValue === null
            || byteLengthValue === undefined
            ? totalByteLength - offset
            : this.normalizeNonNegativeInteger(
                byteLengthValue,
                "Audio byte length",
            );

        if (offset > totalByteLength
            || byteLength > totalByteLength - offset)
        {
            throw new RangeError(
                `Audio byte range exceeds ${totalByteLength} bytes`,
            );
        }

        return {
            offset,
            byteLength,
        };
    }


    /**
     * Use the existing physical byte owner instead of opening the logical audio
     * identifier as a second file. This class is a browser audio adapter. Ours.
     *
     * @implemented
     * @returns {boolean} Whether a backing source is bound.
     */
    _DoOpenStream()
    {
        return this._backing !== null;
    }

    /**
     * Wait for the physical resource without retaining another bank byte view. Ours.
     *
     * @implemented
     * @returns {Promise<number>} Native asynchronous-load result.
     */
    async _DoLoad()
    {
        await this._backing.GetByteView();
        return BlueAsyncRes.LoadingResult.LR_SUCCESS;
    }

    /**
     * The logical file is usable once its backing load has completed. Ours.
     *
     * @implemented
     * @returns {boolean} Whether its backing source remains bound.
     */
    _DoPrepare()
    {
        return this._backing !== null;
    }

}

meta.define({
  name: "CjsAudioRes",
  chainTo: BlueAsyncRes
})(CjsAudioRes);







