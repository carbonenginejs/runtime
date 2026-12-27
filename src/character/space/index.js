/**
 * Characters in a space scene: `CjsSpaceInterior`, the space object that holds avatars and Incarna cells, each avatar in
 * a `CjsEveChildInteriorAvatar` effect child, which carries `CjsEveChildInteriorMesh` attachments on the avatar's bones,
 * `CjsSpaceInteriorCell`, a cell whose statics are its Eve child meshes, and `CjsSpaceInteriorStatics`, which builds
 * those meshes from an Incarna static's record.
 */
export * from "./CjsSpaceInterior.js";
export * from "./CjsEveChildInteriorAvatar.js";
export * from "./CjsEveChildInteriorMesh.js";
export * from "./CjsSpaceInteriorCell.js";
export * from "./CjsSpaceInteriorStatics.js";
