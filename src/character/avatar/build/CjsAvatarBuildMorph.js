import { meta } from "#schema";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("../CjsAvatarFactory.js").CjsAvatarBuildData} CjsAvatarBuildData
 * @typedef {import("../data/CjsAvatarDataBuildStep.js").CjsAvatarDataBuildStep} CjsAvatarDataBuildStep
 */


/**
 * Build code for morphs: the morph targets the doll bakes into its model's geometry once that geometry is good. It
 * builds its own kind only, writing into the handed doll, with resources held by path. No part type uses it: its build
 * order step names the morph data.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class (extensions register).
 */
@meta.define("CjsAvatarBuildMorph")
export class CjsAvatarBuildMorph
{

    /**
     * Sets the doll's morph step and what it bakes into each geometry. Layer 8c: until then the doll's `morphBake` stays
     * unset and the model draws unmorphed.
     * @notImplemented layer 8c ports the morph bake
     * @param {CjsAvatarBuildData} data What the factory read for the build.
     * @param {CjsAvatarDataBuildStep} step The morph step.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(data, step, doll)
    {
    }

}
