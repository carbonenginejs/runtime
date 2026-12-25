import { Backend } from "#exposure/meta";
import { Failed } from "../trinityal/ALResult.js";
import { Tr2RenderContextALStub } from "../trinityal/stub/Tr2RenderContextALStub/Tr2RenderContextALStub.js";

/**
 * Realizes Carbon's real data-bearing stub as the library's backend, without touching graphics APIs.
 * Modelled on: Tr2RenderContextAL::CreateDevice (trinity/trinityal/stub/Tr2RenderContextStub.cpp:230-261)
 * and SetPresentParameters, in the same lines.
 */
export class CjsLibraryBackendStub
{
    /**
     * Creates the stub AL and its sized back buffer.
     * @adapted The browser library can own a stub with an optional sizing canvas.
     * @param {import("./CjsLibraryBackend.js").CjsLibraryBackend} backend The library's backend, which receives the AL.
     * @param {object} options Selected acquisition inputs.
     * @param {object|null} options.canvas Optional sizing canvas.
     * @returns {object} Realization evidence: none for the stub.
     */
    static create(backend, { canvas })
    {
        backend.name = Backend.GPU_FREE;
        backend.al = new Tr2RenderContextALStub();
        const mode = canvas === null ? { width: 1, height: 1 } : { width: canvas.width, height: canvas.height };
        backend.presentParameters = { mode, outputWindow: canvas };
        if (Failed(backend.al.CreateDevice(backend.presentParameters)))
            throw new Error(`${Backend.GPU_FREE} device creation failed`);
        return {};
    }

    /**
     * The compressed formats texture loads may produce on the stub: none, as it draws nothing.
     * @param {object} _evidence Unused: the stub has no probe.
     * @param {Iterable<string>} _enabledFeatures Unused: the stub has no device features.
     * @returns {{texture2D: string[], texture3D: string[], unaligned: boolean}} No compressed formats.
     */
    static getCompressedFormats(_evidence, _enabledFeatures)
    {
        return { texture2D: [], texture3D: [], unaligned: false };
    }

    /**
     * The `effects` configuration the stub draws: none, so `/effect/` paths resolve into Carbon's stub build's tree
     * and nothing is translated.
     * @param {object} _entry Unused: the stub has nothing to configure.
     * @returns {object} The configuration's `effects` section.
     */
    static getEffectConfiguration(_entry)
    {
        return {};
    }
}
