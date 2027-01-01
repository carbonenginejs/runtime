import { TnyDatabase } from "./TnyDatabase.js";
import { TnyStorage } from "./TnyStorage.js";
import { TnyServices } from "./TnyServices.js";

/** The initialized client, or null. */
let activeClient = null;

/**
 * Our orchestration owner. Construction is inert and importable without Blue,
 * rendering or a browser; only `Initialize` loads the engine, by dynamic import.
 * Ours, with no Carbon counterpart: the EVE client starts its device and scene
 * in proprietary client code.
 */
export class Tny
{

    /**
     * Owned application storage manager.
     * @type {TnyStorage|null}
     */
    _storage = null;

    /**
     * Service registry used by this owner.
     * @type {TnyServices|null}
     */
    _services = null;

    /**
     * Owned table routing registry.
     * @type {TnyDatabase|null}
     */
    _database = null;

    /**
     * Borrowed application API service, specific to this client.
     * @type {object|null}
     */
    _apiService = null;

    /**
     * Shared shutdown promise, created by the first Close call.
     * @type {Promise<void>|null}
     */
    _closing = null;

    /**
     * The library Initialize created; null before it and after Close.
     * @type {object|null}
     */
    library = null;

    /**
     * The library's backend (CjsLibraryBackend: its `name` and `al`), owned by the library; null before Initialize.
     * @type {object|null}
     */
    backend = null;

    /**
     * The canvas the engine draws to; null before Initialize.
     * @type {HTMLCanvasElement|null}
     */
    canvas = null;

    /**
     * The TnyScene being drawn; null before Initialize.
     * @type {object|null}
     */
    scene = null;

    /**
     * The scene driver's camera (EveCamera); null before Initialize.
     * @type {object|null}
     */
    camera = null;

    /**
     * The scene render driver (EveSpaceSceneRenderDriver); null before Initialize.
     * @type {object|null}
     */
    driver = null;

    /**
     * The root profile timer the driver times its sections under (Tr2ProfileTimer), as a render-job step hands
     * its own (Tr2StepExecuteRenderNode.cpp:49); it captures nothing. Null before Initialize.
     * @type {object|null}
     */
    rootTimer = null;

    /**
     * The camera controls (TnyCameraControls) over `camera`; null before Initialize.
     * @type {object|null}
     */
    controls = null;

    /**
     * The browser input router (TnyInputMan) on the canvas; null before Initialize.
     * @type {object|null}
     */
    input = null;

    /**
     * The object the camera frames (`Focus`), or null.
     * @type {object|null}
     */
    focus = null;

    /**
     * Device pixels per CSS pixel the canvas is sized at, read every frame.
     * @type {number}
     */
    pixelRatio = 1;

    /**
     * The canvas's displayed size in CSS pixels, [width, height]: read when the canvas is attached and again when
     * `_resizeObserver` reports a resize, so a frame never reads layout.
     * @type {number[]}
     */
    _displaySize = [ 0, 0 ];

    /**
     * Watches the canvas's size for `_displaySize`; null before Initialize.
     * @type {ResizeObserver|null}
     */
    _resizeObserver = null;

    /**
     * The first error a frame threw, kept for inspection; later frames still run.
     * @type {object|null}
     */
    frameError = null;

    /**
     * Replaces the default scene draw when set: called as `(tny)` inside the frame's render job.
     * @type {Function|null}
     */
    _renderHandler = null;

    /**
     * The render job holding the frame's draw step, while the loop runs.
     * @type {object|null}
     */
    _job = null;

    /**
     * The device's render jobs the frame job was added to.
     * @type {object|null}
     */
    _jobs = null;

    /**
     * The requestAnimationFrame id, while the loop runs.
     * @type {number}
     */
    _frame = 0;

    /**
     * Engine modules Initialize loaded.
     * @type {object|null}
     */
    _engine = null;

    /**
     * The initialized client, through which every Tny class reaches the services; null before Initialize succeeds
     * and after Close.
     * @returns {Tny|null}
     */
    static get instance()
    {
        return activeClient;
    }

    /**
     * Construct inert storage, service and database owners from host options.
     * @param {object} [options] Options for this operation.
     */
    constructor({ storage = {} } = {})
    {
        this._storage = new TnyStorage(storage);
        this._services = new TnyServices(this._storage);
        this._database = new TnyDatabase(this._services);
    }

    /**
     * Return the table registry owned by this host.
     * @returns {TnyDatabase}
     */
    get database()
    {
        return this._database;
    }

    /**
     * Return the storage manager owned by this host.
     * @returns {TnyStorage}
     */
    get storage()
    {
        return this._storage;
    }

    /**
     * Return the service registry owned by this host.
     * @returns {TnyServices}
     */
    get services()
    {
        return this._services;
    }

    /**
     * Supplies this client's identifier resolver without creating providers.
     * The caller owns the service and may clear it with null.
     * @param {object|null} service Application API service.
     * @returns {Tny} This client.
     */
    SetApiService(service)
    {
        this._apiService = service;
        return this;
    }

    /**
     * Returns this client's API service, or null when none was supplied.
     * @returns {object|null} Borrowed application API service.
     */
    GetApiService()
    {
        return this._apiService;
    }

    /**
     * Starts the engine on a canvas: the library (`cjs`) acquires WebGPU or WebGL2 and
     * that backend's effects and starts Blue and Trinity on it; then this
     * installs a scene driver and camera, starts the one frame loop, then loads
     * the scene. Success means the backend and scene are ready and the loop is
     * running. A failure unwinds what started and rejects.
     *
     * @adapted Browser host startup awaits library selection before attaching Trinity.
     * @param {object} options Start-up options.
     * @param {HTMLCanvasElement} options.canvas The canvas to draw to.
     * @param {object} [options.resources] `CjsBlueResFileSystemFetch` options (`paths`, `pathResolver`) for `res:`.
     * @param {string[]} [options.preference] Backends to try in this order, default `["webgpu", "webgl2"]`.
     * @param {string} [options.backend] The one backend to use, with no fallback.
     * @param {string|null} [options.scene] An EveSpaceScene resource path; omitted, an empty EveSpaceScene.
     * @param {object} [options.configuration] The library section (`cjs.Initialize`'s `library`); its `effects` replace the
     *   backend's.
     * @param {object} [options.settings] Settings, as `blue.settings.SetValues` takes them.
     * @param {"opaque"|"premultiplied"} [options.alphaMode="opaque"] Canvas compositing.
     * @param {number} [options.pixelRatio] Device pixels per CSS pixel, default the window's.
     * @returns {Promise<Tny>} This host.
     */
    async Initialize({ canvas, resources = null, preference, backend, scene = null, configuration = {}, settings = {},
        alphaMode = "opaque", pixelRatio = globalThis.devicePixelRatio || 1 } = {})
    {
        if (this.library) throw new Error("Tny is already initialized.");
        if (!canvas) throw new TypeError("Tny.Initialize requires a canvas.");

        const engine = this._engine = await LoadEngine();
        this.pixelRatio = pixelRatio;
        this.canvas = canvas;
        this._OnResize();
        this._resizeObserver = new ResizeObserver(() => this._OnResize());
        this._resizeObserver.observe(canvas);

        try
        {
            const library = this.library = engine.cjs;
            if (resources)
                configuration = { ...configuration, paths: { ...configuration.paths, tny: new engine.CjsBlueResFileSystemFetch(resources) } };
            await library.Initialize({ library: { ...configuration, canvas, preference, backend, alphaMode }, ...settings });
            this.backend = library.backend;

            this.driver = engine.createSpaceSceneDriver();
            this.rootTimer = new engine.Tr2ProfileTimer();
            this.camera = this.driver.camera = new engine.EveCamera();
            this.input = new engine.TnyInputMan().Attach({ target: canvas });
            this.controls = new engine.TnyCameraControls({ camera: this.camera,
                getViewport: () => ({ width: canvas.width, height: canvas.height }),
                getBounds: () => (this.focus && this.focus.GetBoundingSphere()) ?? { centre: [ 0, 0, 0 ], radius: 0 } });
            this.controls.Install(this.input);
            this._Start();

            this.SetScene(scene ? await engine.TnyScene.fetch(scene) : engine.TnyScene.fromWrapped(CreateEmptyScene(engine)));
            activeClient = this;
            return this;
        }
        catch (error)
        {
            try
            {
                await this._Stop();
            }
            catch (cleanupError)
            {
                throw new AggregateError([ error, cleanupError ], "Tny startup and its cleanup failed", { cause: error });
            }
            throw error;
        }
    }

    /**
     * Draws another scene from the next frame, under the library's graphics settings. The previous scene is not destroyed.
     *
     * @param {TnyScene} scene The scene to draw.
     */
    SetScene(scene)
    {
        this.scene = scene;
        this.driver.scene = scene.wrapped;
        this.library.graphics.SetMainDriver(this.driver);
    }

    /**
     * Points the camera at an object: frames its bounding sphere, at once or
     * as an eased flight (TnyCameraControls Frame and Fly), or looks at it
     * from a given point (LookFrom; a hangar bay's `GetCameraPoint`). Null
     * clears the focus without moving the camera.
     *
     * @param {TnySpaceObject|null} object The object, or null.
     * @param {object} [options]
     * @param {boolean} [options.animate=false] Fly rather than jump; not with `from`.
     * @param {number[]|null} [options.from=null] A world point to look from.
     * @returns {boolean} Whether the camera moved; false while the object has no bounds yet.
     */
    Focus(object, { animate = false, from = null } = {})
    {
        this.focus = object;
        const bounds = object ? object.GetBoundingSphere() : null;
        if (!bounds) return false;
        if (from)
        {
            this.controls.LookFrom(from, bounds.centre);
            return true;
        }
        return animate ? this.controls.Fly() : this.controls.Frame();
    }

    /**
     * Turns the user's camera input on or off; programmatic camera calls still work.
     *
     * @param {boolean} enabled Whether pointer and key input moves the camera.
     */
    SetInteractive(enabled)
    {
        if (enabled) this.controls.Install(this.input);
        else this.controls.Uninstall();
    }

    /**
     * Loads another environment (an EveSpaceScene resource) and draws it from
     * the next frame, moving the objects the current scene shows into it. The
     * previous scene is not destroyed. A failed load leaves the current scene.
     *
     * @param {string} path The scene's resource path.
     * @returns {Promise<TnyScene>} The new scene, also `this.scene`.
     */
    async LoadScene(path)
    {
        const next = await this._engine.TnyScene.fetch(path);
        const previous = this.scene;
        for (const object of previous.GetObjects())
        {
            previous.RemoveObject(object);
            next.AddObject(object);
        }
        this.SetScene(next);
        return next;
    }

    /**
     * The engine's settings for a settings UI: every registered setting with
     * its type, current value, its menu category, backend, whether a user may
     * change it, when a change applies, its choices, and whether CjsLibrary
     * makes it available here and why not.
     *
     * @returns {{name: string, type: string, value: *, category: string, backend: string|null, user: boolean, applies: string, values: Array|null, available: boolean, reason: string|null}[]} The settings.
     */
    GetSettings()
    {
        const settings = this.library.blue.settings;
        return settings.GetNames().map(name =>
        {
            const { category, backend, user, applies, values } = settings.GetSettingInfo(name);
            const { available, reason } = this.library.GetSettingAvailability(name);
            return { name, type: settings.FindSetting(name).valueType, value: settings.GetValue(name), category, backend, user,
                applies, values, available, reason };
        });
    }

    /**
     * Reads one setting.
     *
     * @param {string} name A registered setting.
     * @returns {*} Its value.
     */
    GetSetting(name)
    {
        return this.library.blue.settings.GetValue(name);
    }

    /**
     * Writes one setting into the settings registry (`cjs.blue.settings`), which validates it and passes it to
     * its owner; the library holds forced settings at their fixed value.
     *
     * @param {string} name A registered setting.
     * @param {*} value A value of its type.
     */
    SetSetting(name, value)
    {
        this.library.blue.settings.SetValue(name, value);
    }

    /**
     * Replaces the default scene draw. The handler runs inside the device's
     * render job each frame, after Blue's tick; it may call `RenderScene`.
     *
     * @param {Function|null} handler Called as `(tny)`; null restores the default.
     */
    SetRenderHandler(handler)
    {
        this._renderHandler = handler;
    }

    /**
     * Draws the scene through the driver into the canvas: the default frame. It runs inside
     * the device's render job (`TriDevice.Render`), as a Carbon client's Python callback step
     * does, and draws into the abstraction layer's own back buffer through the layer's methods:
     * the driver validates against the back buffer's size, then executes into it, as
     * `Tr2StepExecuteRenderNode` does (Tr2StepExecuteRenderNode.cpp), and the canvas owns its
     * depth attachment. On WebGL2 the driver's anti-aliasing is held at Low or below: the
     * shipped Medium and High TAA passes read and write a UAV in the pixel shader, which WebGL2
     * cannot run. The host holds the preference; the runtime does not substitute (as
     * Graphene's host does).
     */
    RenderScene()
    {
        const { blue, Tr2RenderContext_GetMainThreadRenderContext, EveSpaceSceneRenderDriver } = this._engine;
        if (this.backend.name === "webgl2")
            this.driver.antiAliasingQuality = Math.min(this.driver.antiAliasingQuality, EveSpaceSceneRenderDriver.AntiAliasingQuality.Low);
        const realTime = blue.os.GetRealTime(), simTime = blue.os.GetCurrentFrameTime();
        const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
        const al = this.backend.al;
        const backBuffer = al.GetDefaultBackBuffer();
        al.SetRenderTarget(0, backBuffer);
        al.SetDepthStencil(null);
        if (this.driver.Validate([ { width: backBuffer.GetWidth(), height: backBuffer.GetHeight() } ], [], realTime, simTime))
            this.driver.Execute([ backBuffer ], null, realTime, simTime, this.rootTimer, renderContext);
        al.SetRenderTarget(0, backBuffer);
        al.SetDepthStencil(null);
    }

    /**
     * Return the shared promise for closing this host once.
     * @returns {Promise<void>} Completion of the operation.
     */
    Close()
    {
        if (!this._closing) this._closing = this._Close();
        return this._closing;
    }

    /**
     * Stop the engine, then close the database, services and storage in order,
     * and aggregate shutdown errors.
     * @returns {Promise<void>} Completion of the operation.
     */
    async _Close()
    {
        if (activeClient === this) activeClient = null;
        const errors = [];
        try
        {
            await this._Stop();
        }
        catch (error)
        {
            errors.push(error);
        }
        await this._database.Close();
        try
        {
            await this._services.Close();
        }
        catch (error)
        {
            errors.push(error);
        }
        try
        {
            await this._storage.Close();
        }
        catch (error)
        {
            errors.push(error);
        }
        if (errors.length) throw new AggregateError(errors, "Tny shutdown failed");
    }

    /**
     * Adds the frame's draw to the device's recurring render jobs and starts
     * ticking the library once per animation frame (CjsLibrary.Tick, which pumps
     * Blue). Trinity is registered for Blue's tick (trinity.Initialize) and runs
     * the device's jobs, so the draw happens inside the pump; the scene driver
     * updates the scene and camera itself.
     *
     * While the GPU holds the frame limit, a frame pumps nothing: the next one is asked for when the oldest
     * unfinished frame is done, so every pump draws and its statistics describe a drawn frame.
     *
     * @adapted Carbon blocks inside Present until an earlier frame is done (MetalWorkQueue.mm:557,
     *   Tr2PrimaryRenderContextDx12.cpp:972); JavaScript cannot block, so the loop waits on WaitForFrame
     */
    _Start()
    {
        const { Tr2RenderJobs, TriRenderJob, TriStepPythonCB, Tr2RenderContext_GetMainThreadRenderContext, trinity } = this._engine;
        const device = trinity.device;
        const step = new TriStepPythonCB();

        step.SetCallback(() => this._Draw());
        this._job = new TriRenderJob();
        this._job.name = "Tny";
        this._job.steps.push(step);
        this._jobs = device.GetRenderJobs() ?? new Tr2RenderJobs();
        this._jobs.recurring.push(this._job);
        device.SetRenderJobs(this._jobs);

        // Input steps on the browser frame's own timestamps: it is UI, not scene time, which library.Tick takes from
        // blue.os.
        let previous = globalThis.performance.now();
        const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
        const resume = () =>
        {
            // _Stop during the wait leaves no library to tick.
            if (this.library !== null) this._frame = globalThis.requestAnimationFrame(tick);
        };
        const tick = now =>
        {
            // MetalWorkQueue.mm:557, Tr2PrimaryRenderContextDx12.cpp:972: Carbon's Present waits for a frame to retire.
            if (renderContext.IsFrameLimitReached())
            {
                this._frame = 0;
                this.backend.al.WaitForFrame().then(resume);
                return;
            }
            // The next frame first, so a throw out of the tick does not end the loop.
            this._frame = globalThis.requestAnimationFrame(tick);
            this._FitCanvas();
            // Queued pointer and held-key input moves the camera before the driver updates it.
            this.input.Update((now - previous) / 1000);
            previous = now;
            const focus = this.focus ? this.focus.wrapped.worldPosition : null;
            const before = focus ? [ focus[0], focus[1], focus[2] ] : null;
            this.library.Tick();
            this._Follow(before);
            // What the content changed by itself (a docker docking the ship) reaches the UI.
            if (this.scene) this.scene.Sync();
        };
        this._frame = globalThis.requestAnimationFrame(tick);
    }

    /**
     * Moves the camera's centre by however far the focused object moved this
     * tick, so a moving ship stays in view and the user's pan is kept. The
     * driver updates the camera before the scene, so it trails by one frame.
     * @param {number[]|null} before Focused object position captured before the engine tick.
     */
    _Follow(before)
    {
        const focus = this.focus ? this.focus.wrapped.worldPosition : null;
        if (!before || !focus || !this.camera.useExtraTranslation) return;
        for (let axis = 0; axis < 3; axis++) this.camera.extraTranslation[axis] += focus[axis] - before[axis];
    }

    /**
     * One frame's draw; a failure is kept and logged once, and later frames still run.
     */
    _Draw()
    {
        try
        {
            if (this._renderHandler) this._renderHandler(this);
            else this.RenderScene();
        }
        catch (error)
        {
            if (!this.frameError) console.error("Tny: first failed frame", error);
            this.frameError ??= error;
        }
    }

    /**
     * Reads the canvas's displayed size into `_displaySize`. Called when the canvas is attached and from the
     * resize observer, whose callbacks run after layout, so the read forces none.
     */
    _OnResize()
    {
        this._displaySize[0] = this.canvas.clientWidth;
        this._displaySize[1] = this.canvas.clientHeight;
    }

    /**
     * Keeps the canvas back buffer at its displayed size (`_displaySize`) times `pixelRatio`. A new size is told to
     * the device (`TriDevice.SetPresentation`, which keeps it for a device made again after a loss), then applied
     * (`TriDevice.SetPresentParameters`), whose abstraction layer resizes the canvas and its back buffer.
     */
    _FitCanvas()
    {
        const canvas = this.canvas;
        const width = Math.max(1, Math.round(this._displaySize[0] * this.pixelRatio));
        const height = Math.max(1, Math.round(this._displaySize[1] * this.pixelRatio));
        if (width === canvas.width && height === canvas.height) return;

        const device = this._engine.trinity.device;
        const presentParameters = { ...device.GetPresentParameters(), mode: { width, height } };
        device.SetPresentation(device.adapter, presentParameters);
        if (!device.SetPresentParameters(device.adapter, presentParameters)) throw new Error("Tny: resize failed");
    }

    /**
     * Stops the loop, removes the frame job and shuts the library down, which releases its backend.
     * @returns {Promise<void>} Completion of the operation.
     */
    async _Stop()
    {
        if (this._frame) globalThis.cancelAnimationFrame(this._frame);
        this._frame = 0;
        if (this._job)
        {
            const index = this._jobs.recurring.indexOf(this._job);
            if (index >= 0) this._jobs.recurring.splice(index, 1);
            this._job = null;
        }
        if (this._resizeObserver) this._resizeObserver.disconnect();
        this._resizeObserver = null;
        if (this.controls) this.controls.Uninstall();
        if (this.input) this.input.Destruct();
        const library = this.library;
        this.library = null;
        this.scene = this.camera = this.driver = this.rootTimer = this.controls = this.input = this.focus = null;
        this.backend = this.canvas = null;
        if (library) await library.Shutdown();
    }

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "Tny";

}

/**
 * Loads the engine modules Initialize composes; Tny itself imports none.
 * @returns {Promise<object>}
 */
async function LoadEngine()
{
    const [ core, driver, fetchFs, blueIndex, trinityIndex, renderJob, camera, input, controls, scene, sceneDriver, tnyScene ] = await Promise.all([
        import("../../core/CjsLibrary.js"),
        import("../../core/scene/createSpaceSceneDriver.js"),
        import("../../blue/io/CjsBlueResFileSystemFetch.js"),
        import("../../blue/index.js"),
        import("../../trinity/index.js"),
        import("../../trinity/renderJob/index.js"),
        import("../../trinity/eve/camera/EveCamera.js"),
        import("../input/TnyInputMan.js"),
        import("../cameras/TnyCameraControls.js"),
        import("../../trinity/eve/scene/EveSpaceScene.js"),
        import("../../trinity/eve/scene/EveSpaceSceneRenderDriver.js"),
        import("../TnyScene.js")
    ]);
    return {
        cjs: core.cjs,
        createSpaceSceneDriver: driver.createSpaceSceneDriver,
        CjsBlueResFileSystemFetch: fetchFs.CjsBlueResFileSystemFetch,
        blue: blueIndex.blue,
        trinity: trinityIndex.trinity,
        Tr2ProfileTimer: trinityIndex.Tr2ProfileTimer,
        Tr2RenderContext_GetMainThreadRenderContext: trinityIndex.Tr2RenderContext_GetMainThreadRenderContext,
        Tr2RenderJobs: renderJob.Tr2RenderJobs,
        TriRenderJob: renderJob.TriRenderJob,
        TriStepPythonCB: renderJob.TriStepPythonCB,
        EveCamera: camera.EveCamera,
        TnyInputMan: input.TnyInputMan,
        TnyCameraControls: controls.TnyCameraControls,
        EveSpaceScene: scene.EveSpaceScene,
        EveSpaceSceneRenderDriver: sceneDriver.EveSpaceSceneRenderDriver,
        TnyScene: tnyScene.TnyScene
    };
}

/**
 * An empty space scene, initialized against the attached device.
 * @param {object} engine Dynamically loaded engine modules.
 * @returns {object}
 */
function CreateEmptyScene(engine)
{
    const scene = new engine.EveSpaceScene();
    scene.Initialize(engine.Tr2RenderContext_GetMainThreadRenderContext());
    return scene;
}
