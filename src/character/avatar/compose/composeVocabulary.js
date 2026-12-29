// The composition's vocabulary: the values the compositor and the sources read from an output row, an operation's
// texture binding, a part type's look and a texture role. The catalogue's classes hold these same objects as their
// statics (`CjsAvatarDataOutput.BaseType` and so on), so compose depends on no catalogue class. Ours.

/**
 * What an output's base is (`baseType`): the foundation's map of its region and channel, the texture path `base` names,
 * the output `base` names, the part type `base` names, or none.
 */
export const OutputBaseType = { foundation: "foundation", path: "path", output: "output", partType: "partType", none: "none" };

/** What an operation's texture binding's `value` is (`valueType`): a layer texture role, or a texture path. */
export const OperationTextureValueType = { role: "role", path: "path" };

/** The layer texture roles an operation's texture binding names. */
export const OperationTextureRole = { texture: "texture", zone: "zone", coverage: "coverage", mask: "mask", pattern: "pattern" };

/**
 * How a part type's look is composed (`blend`), by the name the data writes: a projection's layer, a decal, a
 * colourised layer, a material, or a mesh's.
 */
export const PartBlend = { DECAL: "DECAL", COLORIZE: "COLORIZE", MATERIAL: "MATERIAL", PROJECTION: "PROJECTION", MESH: "MESH" };

/** How a texture role's layer meets what is under it (`plan`): drawn over it, or added to it. */
export const TextureRolePlan = { replace: "replace", add: "add" };

