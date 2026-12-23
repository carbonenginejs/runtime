import { exposure as be } from "#be";
import { ITr2TextureProvider } from "../ITr2TextureProvider.js";

import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2SubresourceData } from "../../../trinityal/Tr2HalHelperStructures/Tr2SubresourceData.js";
// Source: trinity/trinity/Tr2TextureArray.h
//   trinity/trinity/Tr2TextureArray.cpp
//
// DEVICE RESIDENCY. Carbon builds the array's texture inside AddElement. Ours builds it on the device tick:
// AddElement drops the stale texture and registers the array, and OnPrepareResources creates the texture from
// the elements, as Carbon's own prepare does (cpp:136-144). Nothing here creates GPU storage outside the tick.

import { type } from "#schema";
import { Tr2Event } from "../Tr2Event.js";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { BitmapDimensions, HostBitmap } from "#imageio";
import "../imageioDefinitions.js";
import { Tr2TextureArrayElement } from "./Tr2TextureArrayElement.js";
import "#consts/renderContext/resources";

/**
 * Describes a texture array's elements, dimensions, resource usage, upload increment, backing texture, and change callback.
 * Carbon: Tr2TextureArray (trinity/trinity/Tr2TextureArray.h:36-38)
 */
@be.define({
  name: "Tr2TextureArray",
  // Tr2TextureArray.h:36-38: the C++ base list, in Carbon's order.
  inherit: [ ITr2TextureProvider, Tr2DeviceResource ],
  interfaces: [ ITr2TextureProvider ]
})
export class Tr2TextureArray extends ITr2TextureProvider
{

    /**
     * m_elements (std::vector<ImageIO::HostBitmap>)
     *
     * @carbon
     */
    @type.object.embed.array("HostBitmap")
    elements = [];

    /**
     * m_texture (Tr2TextureAL)
     *
     * @carbon
     */
    texture = null;

    /**
     * m_dimensions (Tr2BitmapDimensions)
     *
     * @carbon
     */
    @type.rawStruct("BitmapDimensions")
    dimensions = null;

    /**
     * m_onTextureChange (OnTextureChangeEvent, an alias of Tr2Event<>: ITr2TextureProvider.h:14)
     *
     * @carbon
     */
    @type.object.embed("Tr2Event")
    onTextureChange = new Tr2Event();

    /**
     * m_increment (uint32_t)
     *
     * @carbon
     */
    @type.uint32
    increment = 16;

    /**
     * m_cpuUsage (Tr2CpuUsage::Type - enum Tr2CpuUsage)
     *
     * @carbon
     */
    @type.int32
    @type.enum("trinity.Tr2CpuUsage")
    cpuUsage = 0;

    /**
     * m_gpuUsage (Tr2GpuUsage::Type - enum Tr2GpuUsage)
     *
     * @carbon
     */
    @type.int32
    @type.enum("trinity.Tr2GpuUsage")
    gpuUsage = 16;

    /** Ours: counts element changes; read through GetRevision. */
    _revision = 0;

    // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2TextureArray.h:36-38).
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

    /**
     * Pins the dimension gate before the first element arrives
     * (Tr2TextureArray.cpp:9-15): ignored once a texture exists.
     *
     * @param {BitmapDimensions} dimensions The dimensions every element must have.
     * @carbon
     */
    SetExpectedElementDimensions(dimensions)
    {
        if (this.texture) return;
        this.dimensions = dimensions;
    }

    /**
     * Adds one element (Tr2TextureArray.cpp:18-79).
     *
     * Carbon's dimension gate REJECTS a bitmap whose type, format, width,
     * height, depth or true mip count differs from the array's - silently, with
     * an invalid handle - which is how a wrong-mip-count light profile fails to
     * register. Slots are reused first-fit over released elements, the bitmap
     * is copied in, and the array size rounds up to a multiple of `increment`.
     *
     * @adapted Carbon rebuilds the GPU texture here (`CreateTexture`, cpp:66-72), and on failure takes the element back out and returns an invalid handle. Ours drops the stale texture, registers the array and lets the device tick rebuild it, so a failed creation is not seen here.
     * @param {HostBitmap} bitmap The element's bitmap.
     * @returns {Tr2TextureArrayElement} A valid handle, or an invalid one.
     * @carbon
     */
    AddElement(bitmap)
    {
        if (!bitmap || !bitmap.IsValid()) return new Tr2TextureArrayElement();

        const gate = this.dimensions;
        if (gate && (
            gate.GetType() !== bitmap.GetType()
            || gate.GetFormat() !== bitmap.GetFormat()
            || gate.GetWidth() !== bitmap.GetWidth()
            || gate.GetHeight() !== bitmap.GetHeight()
            || gate.GetDepth() !== bitmap.GetDepth()
            || gate.GetTrueMipCount() !== bitmap.GetTrueMipCount()))
        {
            return new Tr2TextureArrayElement();
        }

        let index = this.elements.length;
        for (let i = 0; i < this.elements.length; i++)
        {
            if (!this.elements[i].IsValid())
            {
                index = i;
                break;
            }
        }
        if (index === this.elements.length) this.elements.push(new HostBitmap());

        const element = this.elements[index];
        element.CreateFromBitmapDimensions(bitmap);
        element.GetRawData().set(bitmap.GetRawData());

        this.dimensions = BitmapDimensions.create__AllFields(bitmap.GetType(), bitmap.GetFormat(), bitmap.GetWidth(), bitmap.GetHeight(), bitmap.GetDepth(), bitmap.GetTrueMipCount(), Math.ceil(this.elements.length / this.increment) * this.increment);

        // The texture no longer holds every element. Drop it, mark the array not prepared, and let the device tick
        // build the new one.
        if (this.texture) this.texture.Destroy();
        this.texture = null;
        this._state = Tr2DeviceResourceState.NONE;
        this.KeepAlive();

        this._revision += 1;
        this.onTextureChange.Broadcast();
        return new Tr2TextureArrayElement(this, index);
    }

    /**
     * Carbon GetTexture (cpp:81-84): the array's texture.
     *
     * @adapted Carbon returns its member, invalid until created; here that is null. Reading renews device residency and creates nothing.
     * @returns {object|null} The `Tr2TextureAL`, or null until the device tick has prepared it.
     * @carbon
     */
    GetTexture()
    {
        this.KeepAlive();
        return this.texture && this.texture.IsValid() ? this.texture : null;
    }

    /**
     * Carbon: Tr2TextureArray::ReleaseResources (trinity/trinity/Tr2TextureArray.cpp:132-134).
     * @implemented Carbon leaves this hook empty, including for TRISTORAGE_ALL.
     * @param {number} _storage Storage flags, unused by Carbon.
     * @carbon
     */
    ReleaseResources(_storage)
    {
    }

    /**
     * Carbon: Tr2TextureArray::OnPrepareResources (trinity/trinity/Tr2TextureArray.cpp:136-144): creates the
     * texture when there is none and there are elements, then raises the change event.
     *
     * @implemented
     * @returns {boolean} Always true, as Carbon's.
     * @carbon
     */
    _OnPrepareResources()
    {
        if (!(this.texture && this.texture.IsValid()) && this.elements.length !== 0)
        {
            this.texture = this._CreateTexture();
            this.onTextureChange.Broadcast();
        }
        return true;
    }

    /**
     * Carbon: Tr2TextureArray::CreateTexture (trinity/trinity/Tr2TextureArray.cpp:146-199), on the main-thread
     * context: one subresource per mip of every slice up to the array size, in slice order.
     *
     * Carbon quirk, reproduced: a released or unused slice is filled with the LAST valid element's mip 0 data,
     * pitch and size at every mip level (cpp:155-159, 185-191), not that element's own smaller mips.
     *
     * @adapted Returns null where Carbon returns an invalid Tr2TextureAL.
     * @returns {object|null} The new `Tr2TextureAL`, or null when the backend refused it.
     * @carbon
     */
    _CreateTexture()
    {
        const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
        const mipCount = this.dimensions.GetTrueMipCount();
        const initialData = [];
        let filler = null;

        for (let e = 0; e < this.elements.length; e++)
        {
            const element = this.elements[e];
            if (element.IsValid())
            {
                filler = element;
                for (let i = 0; i < mipCount; i++)
                {
                    initialData.push(new Tr2SubresourceData(element.GetMipRawData(i), element.GetMipPitch(i), element.GetMipSize(i)));
                }
            }
            else
            {
                for (let i = 0; i < mipCount; i++) initialData.push(null);
            }
        }

        for (let slice = this.elements.length; slice < this.dimensions.GetArraySize(); slice++)
        {
            for (let i = 0; i < mipCount; i++) initialData.push(null);
        }

        if (filler === null)
        {
            return renderContext.CreateTexture(this.dimensions, { gpuUsage: this.gpuUsage, cpuUsage: this.cpuUsage });
        }

        for (let i = 0; i < initialData.length; i++)
        {
            if (initialData[i] === null)
            {
                initialData[i] = new Tr2SubresourceData(filler.GetMipRawData(0), filler.GetMipPitch(0), filler.GetMipSize(0));
            }
        }
        return renderContext.CreateTexture(this.dimensions, { gpuUsage: this.gpuUsage, cpuUsage: this.cpuUsage, initialData });
    }

    /**
     * Carbon: ~Tr2TextureArray, implicit: m_texture (trinity/trinity/Tr2TextureArray.h:72).
     * @adapted Explicit Destroy replaces the member destructor. Graph dispatch handles bases.
     */
    _Destructor()
    {
        if (this.texture) this.texture.Destroy();
        this.texture = null;
    }

    /**
     * Frees one slice (cpp:127-130): the slot becomes reusable; dimensions
     * and array size are deliberately untouched, exactly as Carbon leaves
     * the vector sized and the slot invalid.
     *
     * @param {number} index Slice index.
     * @carbon
     */
    RemoveElement(index)
    {
        if (index >= 0 && index < this.elements.length)
        {
            this.elements[index] = new HostBitmap();
            this._revision += 1;
            this.onTextureChange.Broadcast();
        }
    }

    /**
     * Carbon OnTextureChange (ITr2TextureProvider.h:16): the event fired when
     * the array's texture changes. Listeners register an owner and an unbound
     * method; the event holds owners weakly.
     *
     * @implemented
     * @returns {Tr2Event} m_onTextureChange.
     * @carbon
     */
    OnTextureChange()
    {
        return this.onTextureChange;
    }

    /**
     * An element's bitmap, or null for a released or missing slot.
     *
     * @param {number} index The slot index.
     * @returns {HostBitmap|null} The slot's bitmap, or null.
     */
    GetElement(index)
    {
        const element = this.elements[index];
        return element && element.IsValid() ? element : null;
    }

    /**
     * Slots in the array, released ones included - Carbon returns
     * `m_elements.size()` (cpp:91-94).
     *
     * @returns {number} The number of slots.
     * @carbon
     */
    GetElementCount()
    {
        return this.elements.length;
    }

    /**
     * Current dimensions, or null before the first element.
     *
     * @returns {BitmapDimensions|null} The array's dimensions, or null.
     * @carbon
     */
    GetDimensions()
    {
        return this.dimensions;
    }

    /**
     * Element width; 0 before the first element (Carbon cpp:101-104).
     *
     * @returns {number} The width in pixels, or 0.
     * @carbon
     */
    GetWidth()
    {
        return this.dimensions ? this.dimensions.GetWidth() : 0;
    }

    /**
     * Element height; 0 before the first element.
     *
     * @returns {number} The height in pixels, or 0.
     * @carbon
     */
    GetHeight()
    {
        return this.dimensions ? this.dimensions.GetHeight() : 0;
    }

    /**
     * Slice capacity rounded to the increment; 0 before the first element.
     *
     * @returns {number} The slice capacity, or 0.
     * @carbon
     */
    GetArraySize()
    {
        return this.dimensions ? this.dimensions.GetArraySize() : 0;
    }

    /**
     * Element pixel format, or null before the first element.
     *
     * @returns {number|null} The pixel format, or null.
     * @carbon
     */
    GetFormat()
    {
        return this.dimensions ? this.dimensions.GetFormat() : null;
    }

    /**
     * Element mip count; 0 before the first element.
     *
     * @returns {number} The mip count, or 0.
     * @carbon
     */
    GetMipCount()
    {
        return this.dimensions ? this.dimensions.GetTrueMipCount() : 0;
    }

    /**
     * Monotonic change counter for AL-side re-upload decisions.
     *
     * @returns {number} The revision counter.
     */
    GetRevision()
    {
        return this._revision;
    }

    static Tr2CpuUsage = Tr2CpuUsage;

    static Tr2GpuUsage = Tr2GpuUsage;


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

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }
}
