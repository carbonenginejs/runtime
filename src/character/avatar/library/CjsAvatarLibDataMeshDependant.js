import { meta, type } from "#schema";
import { IRoot } from "#blue";
import { vec2 } from "#math/vec2";

/**
 * A mesh a worn part brings that is not a part of its own (a top's drape, a waist tuck): its folder below the sex root,
 * the part type that owns it, the part type whose diffuse it takes (empty: the owner's), the owner's state member that
 * picks its version (empty: version 0), and its composed diffuse's size. Its versions are parts of the part type named
 * by its folder's category (`CjsAvatarLibDataPart.version`). The generic holds these rows in `meshDependants`.
 *
 * Modelled on: EveSOFDataHullChild (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:1237-1259)
 * A named model a hull brings beside its own, picked by its group and build filter.
 */
@meta.define({
  name: "CjsAvatarLibDataMeshDependant",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "owner", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "diffuseOwner", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "state", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "diffuseSize", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataMeshDependant extends IRoot
{

    /** Its folder below the sex root, in lower case (`dependants/drape/standard`). */
    @type.string
    path = "";

    /** The part type whose worn part brings it (`topMiddle`). */
    @type.string
    owner = "";

    /** The part type whose diffuse it takes; empty for the owner. */
    @type.string
    diffuseOwner = "";

    /** The owner's state member that picks its version (`tuck`); empty for version 0. */
    @type.string
    state = "";

    /** Its composed diffuse's size, in texels. */
    @type.vec2
    diffuseSize = vec2.create();

}
