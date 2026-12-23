import { meta } from "#schema";
import { EveChildContainer } from "../../trinity/eve/child/EveChildContainer.js";

/**
 * A cell of `CjsSpaceInterior`: one room, an Eve child container whose children (`objects`) are the room's statics as
 * `EveChildMesh` children. Its interior updates it, culls it and draws it as `EveSpaceObject2` does its effect
 * children, handing itself as the space object parent, so the cell's meshes take the interior's per-object data, its
 * SH among it, as any child mesh takes its parent's (EveChildMesh.cpp:995-997). It is placed in the interior's space
 * by its own scaling, rotation and translation.
 *
 * Ours: current Carbon has no interior cell (Incarna's `Tr2InteriorCell` was removed in trinity 24d033fa). Incarna's
 * statics in a space scene are Eve children.
 *
 * Modelled on: EveChildContainer (trinity/trinity/Eve/SpaceObject/Children/EveChildContainer.h:33-49)
 */
@meta.define({
  name: "CjsSpaceInteriorCell",
  inherit: [ EveChildContainer ],
  chainTo: EveChildContainer
})
export class CjsSpaceInteriorCell extends EveChildContainer
{
}
