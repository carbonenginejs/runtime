import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarLibDataOutput } from "./CjsAvatarLibDataOutput.js";

/**
 * One composed target (`SKIN`, `SURFACE`, `EYES`, `HEAD`, `BODY`) and its outputs, each one composed map. A layer of
 * one of its part types draws into the target that has an output for the layer's region and channel. The generic holds
 * the targets in binding order (`CjsAvatarLibDataGeneric.targetOrder`); compose reads `target` and `outputs`
 * (`CjsAvatarCompositor.compose`, `CjsAvatarSources`).
 *
 * Ours: Carbon composes no targets.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataTarget",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "target", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "outputs", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataTarget extends IRoot
{

    /** The target's name, as part types name it in their `targets`. */
    @type.string
    target = "";

    /** The target's outputs, in drawing order. */
    @type.list("CjsAvatarLibDataOutput")
    outputs = new BlueList();

}
