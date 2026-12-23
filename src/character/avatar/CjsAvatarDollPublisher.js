import { meta, type, SettingApplies, SettingBackend, SettingCategory } from "#schema";
import { BeClasses } from "#exposure/registry";
import { TriTextureRes } from "../../trinity/resources/texture/TriTextureRes.js";
import { Tr2HostBitmap } from "../../trinity/core/Tr2HostBitmap.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../trinity/core/context/Tr2RenderContext.js";
import { Tr2TexturePipeline } from "../../trinity/texturePipeline/Tr2TexturePipeline.js";
import { CjsTexturePipelineStepPublishSrgb } from "../../trinity/texturePipeline/CjsTexturePipelineStepPublishSrgb.js";
import { Tr2TextureAL } from "#trinityal";
import { TriTextureParameter } from "../../trinity/shader/parameter/TriTextureParameter.js";
import * as CcpLog from "#logging";
// Circular with the doll, which makes this publisher: used only inside methods, for the doll's named-list statics.
import { CjsAvatarDoll } from "./CjsAvatarDoll.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} BlueAsyncRes
 * @typedef {import("../../trinity/core/ITr2TextureProvider.js").ITr2TextureProvider} ITr2TextureProvider
 */

/**
 * A composed output's sRGB copy being made (`CjsAvatarDollPublisher._StartPublish`): the output's composition revision
 * it was started at (`_revisions`), the bitmap the readback fills, and, once the pipeline has settled (`done`), whether
 * it succeeded, or what it threw. The publisher's update applies or drops it (`Update`).
 * @typedef {{ revision: number, bitmap: Tr2HostBitmap, done: boolean, succeeded: boolean, error: * }} CjsAvatarDollPublishing
 */


/**
 * A doll's sRGB copies of its composed outputs (`CjsAvatarDoll._publisher`). With `characterPublishSrgb` on (WebGL2), a
 * composed output that a built area's parameter samples as sRGB (its shader's reflection, `isSRGB`) gets an sRGB copy
 * once it is composed (`Update`): the same bytes and mips in sRGB storage, which those parameters bind instead. Carbon
 * reads a composed target through an sRGB view of the same texture (`Tr2TextureALDx11.cpp:650-660`); WebGL2 has no
 * texture views.
 *
 * The doll holds one and calls it where its own work reaches the copies: its update, a mark, its composed gate, a
 * commit, new consumers, a full-colour expansion, an output's release, and its owner callbacks. It reads the doll's
 * outputs, jobs, marks and consumer groups, and binds through the doll (`CjsAvatarDoll.GetBound`,
 * `CjsAvatarDoll.BindParameter`), so the debug draw keeps a copy to put back as it keeps any texture. Each copy is the
 * doll's own linked resource, as a flat debug texture is: the link's owner is the doll, which hands its owner callbacks
 * on (`RebuildPublished`, `RemovePublished`).
 *
 * Modelled on: Tr2DynamicBinding (trinity/trinity/Tr2DynamicBinding.h:51)
 * A part of one owner that keeps it in `m_owner`. Ours, held by the avatar's doll.
 */
@meta.define("CjsAvatarDollPublisher")
export class CjsAvatarDollPublisher
{

    /**
     * Whether a composed output that a built area samples as sRGB gets an sRGB copy (`Update`), which those areas bind in
     * place of its target. Off by default: Carbon samples a composed target through an sRGB view of the same texture
     * (`Tr2TextureALDx11.cpp:650-660`), and so does WebGPU (`CjsWebgpuTextureAL.js:265-302, 476-487`), so neither needs
     * a copy. WebGL2 has no texture views, and the library turns this on when it attaches a WebGL2 device
     * (`CjsLibrary.Initialize`). A publisher reads it when it is made (`_publishSrgb`), with its doll; one made with it
     * off makes, scans and links nothing for sRGB. Ours.
     */
    @meta.setting({
        name: "characterPublishSrgb",
        category: SettingCategory.CHARACTERS,
        backend: SettingBackend.WEBGL2,
        applies: SettingApplies.CREATE
    })
    static characterPublishSrgb = false;

    /** @type {CjsAvatarDoll|null} The doll whose outputs it copies, and which owns the copies' links (Carbon's `m_owner`). */
    _owner = null;

    /** @type {boolean} Whether it makes sRGB copies: `characterPublishSrgb` when it was made. */
    _publishSrgb = CjsAvatarDollPublisher.characterPublishSrgb;

    /**
     * @type {Map<string, number>} Each composed output's composition revision, by output name: it counts the times the
     *   output was marked to compose (`MarkOutput`), so an sRGB copy started at an older one is out of date.
     */
    _revisions = new Map();

    /**
     * @type {TriTextureRes[]} Each composed output's sRGB copy, named by the output (`Update`, `GetPublishedTarget`): a
     *   pathless texture holding the output's bytes and mips in sRGB storage, which the parameters that sample the output
     *   as sRGB bind in place of its target. The doll's own linked resource: `IsGood` renews it, `RemovePublished`
     *   releases it and puts its parameters back on the target, `RebuildPublished` binds it. A plain list, as the doll's
     *   targets are.
     */
    @type.list("TriTextureRes")
    publishedTargets = [];

    /**
     * @type {Map<string, number>} The composition revision each composed output's copy was last settled at, by output
     *   name: copied, failed, or found with nothing sampling it as sRGB. An output composed at a later revision is
     *   copied again.
     */
    _publishedRevisions = new Map();

    /**
     * @type {Set<string>} The composed outputs settled with nothing sampling them as sRGB (`_StartPublish`): consumers
     *   added later may (`AddConsumers`), so those are looked at again.
     */
    _publishUnsampled = new Set();

    /** @type {Map<string, CjsAvatarDollPublishing>} The sRGB copies being made, by output name; one at a time per output. */
    _publishing = new Map();

    /** @type {Tr2TexturePipeline|null} The pipeline the copies are made with, of one sRGB publish step; made at first use. */
    static publishPipeline = null;

    /** Reused by the copies' parameter walks and the pipeline's inputs. */
    static scratch = { set_0: new Set(), array_0: [], map_0: new Map() };

    /**
     * Keeps the doll it is part of (Carbon's `m_owner`).
     * @param {CjsAvatarDoll} owner The doll.
     */
    constructor(owner)
    {
        this._owner = owner;
    }

    /**
     * Marks an output's new composition revision (`CjsAvatarDoll.MarkOutput`), so an sRGB copy started before it is
     * dropped when it settles.
     * @param {string} name The output's name.
     * @returns {void}
     */
    MarkOutput(name)
    {
        this._revisions.set(name, (this._revisions.get(name) ?? 0) + 1);
    }

    /**
     * Whether each composed output's copy has settled at the output's current revision (`_publishedRevisions`): copied,
     * failed, or found with nothing sampling it as sRGB. The doll answers composed only then (`CjsAvatarDoll.IsComposed`),
     * so an update never goes in drawing the previous revision's copy (`CjsAvatar.SetLOD`). Made with
     * `characterPublishSrgb` off, it waits for nothing.
     * @returns {boolean}
     */
    IsComposed()
    {
        if (!this._publishSrgb) return true;
        for (const name of this._owner.GetComposedOutputs().keys())
        {
            if (this._publishedRevisions.get(name) !== this._revisions.get(name)) return false;
        }
        return true;
    }

    /**
     * Looks again at each output settled with nothing sampling it as sRGB (`_publishUnsampled`), as the doll's new
     * consumers may (`CjsAvatarDoll.AddConsumers`): an update waits for that (`IsComposed`).
     * @returns {void}
     */
    AddConsumers()
    {
        for (const name of this._publishUnsampled) this._publishedRevisions.delete(name);
        this._publishUnsampled.clear();
    }

    /**
     * Binds each output's copy to the parameters that sample it as sRGB once the doll's update is in
     * (`CjsAvatarDoll.CommitUpdate`): the update's areas bound the outputs' own targets (`CjsAvatarBuildLayer.bind`).
     * @returns {void}
     */
    CommitUpdate()
    {
        for (const texture of this.publishedTargets) this.BindPublished(texture.name);
    }

    /**
     * Releases one composed output's sRGB copy, if it has one, as the doll releases the output's target
     * (`CjsAvatarDoll._ReleaseTarget`): the parameters that bound the copy take the target first (`_MoveParameters`),
     * then the copy is released (`_ReleasePublished`). Its revisions go. A copy still being made is dropped: its bitmap
     * is destroyed now if its readback has settled, else when it settles (`_StartPublish`).
     * @param {string} name The output's name.
     * @returns {void}
     */
    ReleaseTarget(name)
    {
        const published = this.GetPublishedTarget(name), publishing = this._publishing.get(name);
        if (published !== null)
        {
            this._MoveParameters(published, this._owner.GetTarget(name));
            this._ReleasePublished(published);
        }
        if (publishing !== undefined && publishing.done) publishing.bitmap.Destroy();
        CjsAvatarDoll.takeNamed(this.publishedTargets, name);
        this._publishedRevisions.delete(name);
        this._publishUnsampled.delete(name);
        this._publishing.delete(name);
        this._revisions.delete(name);
    }

    /**
     * Asks each sRGB copy (`publishedTargets`), which renews it and the doll's link to it (`CjsAvatarDoll.IsGood`). A
     * copy is good once made, so the doll does not wait on it.
     * @returns {void}
     */
    RenewPublished()
    {
        const published = this.publishedTargets;
        for (let i = 0; i < published.length; i++) published[i].IsGood(this._owner);
    }

    /**
     * Renews each sRGB copy and the doll's link to it, as the doll renews what it owns while nothing draws it
     * (`CjsAvatarDoll.KeepAlive`), and notes it.
     * @param {Set<BlueAsyncRes>} owned The resources renewed, added to.
     * @returns {void}
     */
    RenewOwned(owned)
    {
        const published = this.publishedTargets;
        for (let i = 0; i < published.length; i++)
        {
            published[i].IsGood(this._owner);
            owned.add(published[i]);
        }
    }

    /**
     * The doll's `RebuildCachedData` for an sRGB copy of a composed output, linked as it is made: it binds to the
     * parameters that sample the output as sRGB (`BindPublished`), and nothing else is done for it.
     * @param {BlueAsyncRes} resource The good resource.
     * @returns {boolean} Whether it is a copy.
     */
    RebuildPublished(resource)
    {
        const published = this._GetPublishedName(resource);
        if (published === null) return false;
        this.BindPublished(published);
        return true;
    }

    /**
     * The doll's `RemoveCachedData` for an sRGB copy of a composed output: it is released instead, and each parameter
     * that bound it takes the output's own target again; the next update makes a new copy of the output (`Update`).
     * @param {BlueAsyncRes} resource The resource.
     * @returns {boolean} Whether it was a copy.
     */
    RemovePublished(resource)
    {
        const published = this._GetPublishedName(resource);
        if (published === null) return false;
        this._MoveParameters(resource, this._owner.GetTarget(published));
        this._ReleasePublished(resource);
        CjsAvatarDoll.takeNamed(this.publishedTargets, published);
        this._publishedRevisions.delete(published);
        return true;
    }

    /**
     * Applies or drops each sRGB copy that has settled, then starts one (`_StartPublish`) for each composed output whose
     * copy was last settled at an older composition revision (`_revisions`, `_publishedRevisions`). Called first in the
     * doll's update (`CjsAvatarDoll.Update`). An output is composed once it is not marked and its job no longer waits in
     * the device's one-off render jobs (`CjsAvatarDoll.IsComposed`, for one output). A settled copy of the output's
     * current revision is put in (`_ApplyPublished`). One the output was marked again since is dropped. A failed one is
     * dropped and logged, once for that revision, and the output keeps what it binds until it composes again. A
     * publisher made with `characterPublishSrgb` off does nothing here.
     *
     * Ours: driven by the doll's update and its composition revisions, not a transaction, and choosing its parameters
     * by their shader's reflection, not by name.
     * @adapted WebGL2 has no texture views, where Carbon samples a composed target through an sRGB view of it (Tr2TextureALDx11.cpp:650-660); runs only with characterPublishSrgb, which the library turns on for WebGL2
     * @returns {void}
     */
    Update()
    {
        if (!this._publishSrgb) return;
        for (const [ name, publishing ] of this._publishing)
        {
            if (!publishing.done) continue;
            this._publishing.delete(name);

            const current = publishing.revision === this._revisions.get(name);
            if (current && publishing.succeeded)
            {
                this._ApplyPublished(name, publishing);
                continue;
            }

            publishing.bitmap.Destroy();
            if (!current) continue;
            this._publishedRevisions.set(name, publishing.revision);
            CcpLog.CCP_LOGERR("Avatar doll: the sRGB copy of the %s output failed: %s", name, publishing.error === null ? "the readback failed" : String(publishing.error));
        }

        const owner = this._owner, marked = owner.marked;
        for (const name of owner.GetComposedOutputs().keys())
        {
            const revision = this._revisions.get(name);
            if (this._publishedRevisions.get(name) === revision || this._publishing.has(name) || marked.has(name) || owner.GetRunningJob(name) !== null) continue;
            this._StartPublish(name, revision);
        }
    }

    /**
     * Starts an sRGB copy of a composed output, when a parameter that binds the output, or its current copy, samples it
     * as sRGB (`_GetSrgbParameters`): the texture pipeline reads the output's target back, every mip, and relabels the
     * same bytes sRGB (`CjsTexturePipelineStepPublishSrgb`). Its result is only recorded (`_publishing`), for a later
     * update to apply. With no such parameter the output is settled at this revision, and a copy nothing binds any more
     * is released. While a reflection it needs is loading it starts nothing, and the next update asks again.
     *
     * Asynchronous only for the readback, which the browser offers only asynchronously
     * (`Tr2HostBitmap.CopyFromRenderTarget`): a resource being made, as a load is. A later mark makes the result out of
     * date (`_revisions`), which is all the cancellation it needs. Nothing in it runs on a worker: the pipeline's
     * worker options reach only its compress step, which this pipeline does not have. A result the publisher no longer
     * waits for (`ReleaseTarget` dropped it) has its bitmap destroyed as it settles.
     * @adapted WebGL2 has no texture views, where Carbon samples a composed target through an sRGB view of it (Tr2TextureALDx11.cpp:650-660); the browser reads a texture back only asynchronously
     * @param {string} name The output's name.
     * @param {number} revision Its composition revision.
     * @returns {void}
     */
    _StartPublish(name, revision)
    {
        const target = this._owner.GetTarget(name), published = this.GetPublishedTarget(name), array_0 = CjsAvatarDollPublisher.scratch.array_0;
        const ready = this._GetSrgbParameters(target, published, array_0), sampled = array_0.length > 0;
        array_0.length = 0;
        if (!ready) return;

        this._publishUnsampled.delete(name);
        if (!sampled)
        {
            this._publishedRevisions.set(name, revision);
            this._publishUnsampled.add(name);
            if (published === null) return;
            this._ReleasePublished(published);
            CjsAvatarDoll.takeNamed(this.publishedTargets, name);
            return;
        }

        if (CjsAvatarDollPublisher.publishPipeline === null)
        {
            CjsAvatarDollPublisher.publishPipeline = new Tr2TexturePipeline();
            CjsAvatarDollPublisher.publishPipeline.steps.push(new CjsTexturePipelineStepPublishSrgb());
        }

        // The readback holds its own reference to the target's texture across the await.
        const source = new Tr2TextureAL({ copy: target.wrappedRenderTarget.GetRenderTarget() });
        const publishing = { revision, bitmap: new Tr2HostBitmap(), done: false, succeeded: false, error: null };
        this._publishing.set(name, publishing);
        const options = { source, renderContext: Tr2RenderContext_GetMainThreadRenderContext() };
        CjsAvatarDollPublisher.publishPipeline.Execute(publishing.bitmap, CjsAvatarDollPublisher.scratch.map_0, undefined, options).then(
            succeeded => { publishing.succeeded = succeeded; },
            error => { publishing.error = error; }
        ).finally(() =>
        {
            source.Destroy();
            publishing.done = true;
            if (this._publishing.get(name) !== publishing) publishing.bitmap.Destroy();
        });
    }

    /**
     * Puts in a settled sRGB copy of an output's current revision: a pathless texture made from the copied bitmap
     * (`TriTextureRes::CreateFromHostBitmap`, `TriTextureRes.cpp:960-978`). The parameters that bound the output's
     * previous copy take it, and the previous copy is released. Then it is linked to the doll; being prepared, it is
     * bound at once to the parameters that sample the output's own target as sRGB (`CjsAvatarDoll.RebuildCachedData`).
     * @param {string} name The output's name.
     * @param {CjsAvatarDollPublishing} publishing The settled copy.
     * @returns {void}
     */
    _ApplyPublished(name, publishing)
    {
        const texture = new TriTextureRes();
        texture.CreateFromHostBitmap(publishing.bitmap);
        texture.SetName(name);
        const previous = CjsAvatarDoll.putNamed(this.publishedTargets, texture);
        this._publishedRevisions.set(name, publishing.revision);

        if (previous !== null)
        {
            this._MoveParameters(previous, texture);
            this._ReleasePublished(previous);
        }
        texture.AddNotifyTarget(this._owner);
    }

    /**
     * Binds an output's sRGB copy to each parameter that samples the output's own target as sRGB (`_GetSrgbParameters`).
     * One whose effect's reflection is still loading keeps the target.
     * @param {string} name The output's name.
     * @returns {void}
     */
    BindPublished(name)
    {
        const texture = this.GetPublishedTarget(name), array_0 = CjsAvatarDollPublisher.scratch.array_0;
        this._GetSrgbParameters(this._owner.GetTarget(name), null, array_0);
        for (const parameter of array_0) this._owner.BindParameter(parameter, texture);
        array_0.length = 0;
    }

    /**
     * Gathers each texture parameter of the doll's consumer groups' effects (`CjsAvatarDoll.consumers`) that binds a
     * texture, or a second one, and that its effect's shader samples as sRGB (`Tr2Shader::GetResource`, its `isSRGB`).
     * The binding table and the full-colour copies chose which output each parameter binds; the reflection says how it
     * is sampled. A parameter the debug draw binds to a flat texture counts by what it is kept to put back
     * (`CjsAvatarDoll.GetBound`).
     *
     * An effect whose effect resource is loading, or was let go of on expiry (`Tr2Effect.RemoveCachedData`; use requests
     * it again, `Tr2Effect.IsGood`), is not ready yet, and so is one whose permutation is still being translated
     * (`Tr2EffectRes.IsShaderTranslating`). One whose effect resource failed samples nothing, and so does one whose good
     * effect resource gives no shader for its options otherwise: the permutation failed or this device cannot run it,
     * and asking again gives null again.
     * @param {TriTextureRes} texture A composed output's target.
     * @param {TriTextureRes|null} other Its sRGB copy, or null.
     * @param {TriTextureParameter[]} out The parameters, added to.
     * @returns {boolean} False while an effect with such a parameter has no good effect resource yet, or its permutation is
     *   still being translated.
     */
    _GetSrgbParameters(texture, other, out)
    {
        const set_0 = CjsAvatarDollPublisher.scratch.set_0, owner = this._owner;
        for (const group of owner.consumers.values()) for (const effect of group) set_0.add(effect);

        let ready = true;
        for (const effect of set_0)
        {
            let shader = null;
            for (const resource of effect.resources)
            {
                const parameter = BeClasses.DynamicCast(resource, TriTextureParameter);
                if (parameter === null) continue;
                const bound = owner.GetBound(parameter);
                if (bound !== texture && (other === null || bound !== other)) continue;

                if (shader === null)
                {
                    const effectRes = effect.effectResource;
                    if (effectRes === null)
                    {
                        if (effect.effectFilePath !== "") ready = false;
                        break;
                    }
                    if (!effectRes.IsGood())
                    {
                        // Still loading, not failed (`BlueAsyncRes`: a load that settled without it is not loading).
                        if (effectRes.IsLoading()) ready = false;
                        break;
                    }
                    shader = effectRes.GetShader(effect.options);
                    if (shader === null)
                    {
                        if (effectRes.IsShaderTranslating(effect.options)) ready = false;
                        break;
                    }
                }
                const reflected = shader.GetResource(parameter.name);
                if (reflected !== null && reflected.isSRGB) out.push(parameter);
            }
        }
        set_0.clear();
        return ready;
    }

    /**
     * Binds a texture to every texture parameter of the doll's consumer groups' effects (`CjsAvatarDoll.consumers`,
     * each effect once) that binds another (`CjsAvatarDoll.GetBound`, `CjsAvatarDoll.BindParameter`): those are the
     * effects composed outputs are bound to.
     * @param {ITr2TextureProvider} from The texture they bind.
     * @param {ITr2TextureProvider} to The texture they take.
     * @returns {void}
     */
    _MoveParameters(from, to)
    {
        const set_0 = CjsAvatarDollPublisher.scratch.set_0, owner = this._owner;
        for (const group of owner.consumers.values()) for (const effect of group) set_0.add(effect);
        for (const effect of set_0)
        {
            for (const resource of effect.resources)
            {
                const parameter = BeClasses.DynamicCast(resource, TriTextureParameter);
                if (parameter !== null && owner.GetBound(parameter) === from) owner.BindParameter(parameter, to);
            }
        }
        set_0.clear();
    }

    /**
     * Releases an sRGB copy: the doll's link to it goes and the texture shuts down (`BlueAsyncRes::Shutdown`), its
     * device texture and bitmap with it. Nothing binds it any more.
     * @param {TriTextureRes} texture The copy.
     * @returns {void}
     */
    _ReleasePublished(texture)
    {
        texture.RemoveNotifyTarget(this._owner);
        texture.Shutdown();
    }

    /**
     * The output a resource is the sRGB copy of (`publishedTargets`).
     * @param {BlueAsyncRes} resource The resource.
     * @returns {string|null} The output's name, or null when it is no copy.
     */
    _GetPublishedName(resource)
    {
        for (const texture of this.publishedTargets) if (texture === resource) return texture.name;
        return null;
    }

    /**
     * A composed output's sRGB copy, by the output's name.
     * @param {string} name The output's name.
     * @returns {TriTextureRes|null} The copy, or null when the output has none.
     */
    GetPublishedTarget(name)
    {
        return CjsAvatarDoll.findNamed(this.publishedTargets, name);
    }

}
