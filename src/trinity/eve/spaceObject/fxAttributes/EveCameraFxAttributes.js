// Source: trinity/trinity/Eve/SpaceObject/Utils/fxAttributes/EveCameraFxAttributes.h
import { exposure as be } from "#be";
//   trinity/trinity/Eve/SpaceObject/Utils/fxAttributes/EveCameraFxAttributes.cpp
import { meta, type } from "#schema";
import { IEveFxAttribute } from "./IEveFxAttribute.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";

const OBJECT_POSITION = vec3.create();
const VECTOR_TO_OBJECT = vec3.create();
const VIEW_LOOK_AT = vec3.create();
const CHILD_TRANSFORM = mat4.create();

/**
 * A named bag of camera-relative values - distance to camera, look angle to the
 * object, and object, child and camera forward directions - refreshed each child
 * update for effect bindings to read.
 */
@be.define({
  name: "EveCameraFxAttributes",
  // EveCameraFxAttributes.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ IEveFxAttribute ],
  // EveCameraFxAttributes_Blue.cpp:12-23, in Carbon's order.
  interfaces: [ IEveFxAttribute ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distanceToCamera", be.READ ],
    [ be.ATTR, "lookAngleToObject", be.READ ],
    [ be.ATTR, "objectRotation", be.READ ],
    [ be.ATTR, "rotationWithChildTransform", be.READ ],
    [ be.ATTR, "cameraRotation", be.READ ]
  ]
})
export class EveCameraFxAttributes extends IEveFxAttribute
{

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_lookAngleToObject (float) [READ] */
  @type.float32
  @meta.ui({
    group: "General"
  })
  lookAngleToObject = 0;

  /** m_objectRotation (Vector3) [READ] */
  @type.vec3
  @meta.ui({
    group: "Rotation"
  })
  objectRotation = vec3.create();

  /** m_rotationWithChildTransform (Vector3) [READ] */
  @type.vec3
  @meta.ui({
    group: "Rotation"
  })
  rotationWithChildTransform = vec3.create();

  /** m_cameraRotation (Vector3) [READ] */
  @type.vec3
  @meta.ui({
    group: "Rotation"
  })
  cameraRotation = vec3.create();

  /** m_distanceToCamera (float) [READ] */
  @type.float32
  @meta.ui({
    group: "General"
  })
  distanceToCamera = 0;

  /**
   * Collects Carbon's camera-relative attributes for the current child update,
   * from the renderer's current view (EveCameraFxAttributes.cpp:20-49).
   *
   * @adapted the parents' GetModelCenterWorldPosition and GetLocalToWorldTransform
   *   return their result rather than filling a reference, and a missing
   *   localToWorldTransform reads as the identity.
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context.
   * @param {EveChildUpdateParams} params The child update parameters; supplies the space-object parent and transform.
   */
  UpdateAsyncronous(updateContext, params)
  {
    const objectPosition = OBJECT_POSITION;
    vec3.set(objectPosition, 0, 0, 0);

    const spaceObjectParent = params.spaceObjectParent;
    if (spaceObjectParent)
    {
      spaceObjectParent.GetModelCenterWorldPosition(objectPosition);
    }

    const childParent = params.childParent;
    if (childParent)
    {
      mat4.identity(CHILD_TRANSFORM);
      const transform = CHILD_TRANSFORM;
      childParent.GetLocalToWorldTransform(transform);
      vec3.set(this.rotationWithChildTransform, transform[2], transform[6], transform[10]);
      vec3.set(objectPosition, transform[12], transform[13], transform[14]);
    }

    const cameraPosition = Tr2Renderer.GetViewPosition();
    vec3.subtract(VECTOR_TO_OBJECT, objectPosition, cameraPosition);
    const view = Tr2Renderer.GetViewTransform();

    this.distanceToCamera = vec3.length(VECTOR_TO_OBJECT);
    this.lookAngleToObject = -(vec3.dot(Tr2Renderer.GetViewLookAt(VIEW_LOOK_AT), VECTOR_TO_OBJECT) / this.distanceToCamera);

    const objectTransform = params.localToWorldTransform;
    vec3.set(this.objectRotation, objectTransform[2], objectTransform[6], objectTransform[10]);
    vec3.set(this.cameraRotation, view[2], view[6], view[10]);
  }

}
