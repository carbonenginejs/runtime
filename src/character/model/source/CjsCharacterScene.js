import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

// Discovery: organization docs, research/character-data-map/discovery/scenes_scene.yaml
// Resource pattern: res:/animation_gstate/scenes/*

/**
 * A scene document containing source character records, without building characters.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterScene",
  members: [
    [ meta.ATTR, "characters", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterRecord
})
export class CjsCharacterScene extends CjsCharacterRecord
{

    /** Ordered authored character records. */
    @type.list("CjsCharacterSceneCharacter")
    characters = [];

}
