import { meta, type } from "#schema";

// Discovery: organization docs, research/character-data-map/discovery/cameras.yaml
// Resource pattern: res:/graphics/character/global/paperdolllibrary/cameras/*

/**
 * The authored hook_names record in a keyed camera.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterHookNames",
  members: [
    [ meta.ATTR, "fov", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "target", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "transform", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "translation", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterHookNames
{

    /** Authored string, retained without normalization of spelling. */
    @type.string
    fov = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    name = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    target = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    transform = "";

    /** Authored string, retained without normalization of spelling. */
    @type.string
    translation = "";

}
