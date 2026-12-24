import { meta, type } from "#schema";

/**
 * A projection onto the body: the fields of a head tattoo's `projection.proj` (a `paperDoll.ProjectedDecal`) that
 * place it, named as the file names them. The tattoo bake reads them into its effect (`bakeDecalValues` on the
 * tattoo type: TattooPosition, TattooOptions, TattooDimensions, TattooYawPitchRoll). Ours: the game projects only
 * tattoos; a projected pattern layer reuses the shape. The decal's own `texturePath` is the layer's texture, so it is
 * not repeated here.
 */
@meta.define({
    name: "CjsAvatarNextPartDataProjection",
    members: [
        [ meta.ATTR, "posx", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "posy", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "posz", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "scale", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "angleRotation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "flipx", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "flipy", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "offsetx", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "offsety", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "radius", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "height", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "yaw", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "pitch", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "roll", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "mode", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "aspectRatio", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "maskPath", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "maskPathEnabled", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "headEnabled", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyEnabled", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataProjection
{
    /** Its centre, x, in the character's space. */
    @type.float32
    posx = 0;

    /** Its centre, y (height; the female head tattoo `tattooelabm01` sits at 1.642). */
    @type.float32
    posy = 0;

    /** Its centre, z. */
    @type.float32
    posz = 0;

    /** Its scale. */
    @type.float32
    scale = 0;

    /** Its rotation about its own axis. */
    @type.float32
    angleRotation = 0;

    /** Whether it is mirrored in x. */
    @type.boolean
    flipx = false;

    /** Whether it is mirrored in y. */
    @type.boolean
    flipy = false;

    /** Its offset in x on the projection. */
    @type.float32
    offsetx = 0;

    /** Its offset in y on the projection. */
    @type.float32
    offsety = 0;

    /** The projection's radius. */
    @type.float32
    radius = 0;

    /** The projection's height. */
    @type.float32
    height = 0;

    /** Its yaw. */
    @type.float32
    yaw = 0;

    /** Its pitch. */
    @type.float32
    pitch = 0;

    /** Its roll. */
    @type.float32
    roll = 0;

    /** The projection mode; the head tattoos are 1 (the tattoo type's `projectionMode`). */
    @type.float32
    mode = 1;

    /** Its width over its height. */
    @type.float32
    aspectRatio = 1;

    /** A mask limiting where it draws, or "" for none. */
    @type.path("TriTextureRes")
    maskPath = "";

    /** Whether the mask is used. */
    @type.boolean
    maskPathEnabled = false;

    /** Whether it draws on the head. */
    @type.boolean
    headEnabled = false;

    /** Whether it draws on the body. */
    @type.boolean
    bodyEnabled = true;
}
