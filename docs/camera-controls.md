# Camera controls and deferred fitting

Status: Evolving
Scope: TnyCameraControls
Audience: Runtime and editor maintainers
Summary: Deferred camera-fit ownership and native aspect behavior.

TnyCameraControls owns editor input around Carbon's EveCamera. A Frame request
made while the viewport has zero size is deferred until Resize sees a usable
viewport. That request remains valid only until newer camera intent supersedes
it: restoring a pose, editing FOV, orbiting, panning, dollying or cancellation
(including a selection change) discards the pending fit. An ordinary resize only
records viewport dimensions; it does not fit the current selection.

The controls do not change Carbon's projection.
EveCamera.CalculateProjectionMatrix scales both extents down above aspect 1.6
(Carbon EveCamera.cpp:618-625). A wider viewport therefore narrows the
effective vertical FOV while the camera's fieldOfView property and pose stay
fixed. A different editor projection policy must be chosen explicitly.
