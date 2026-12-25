// Source: trinity/trinity/Eve/SpaceObject/Utils/fxAttributes/EveSpaceObjectFxAttributes.h
import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
//   trinity/trinity/Eve/SpaceObject/Utils/fxAttributes/EveSpaceObjectFxAttributes.cpp
import { meta, type } from "#schema";
import { IEveFxAttribute } from "./IEveFxAttribute.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { EveSpaceObject2 } from "../EveSpaceObject2.js";
import { EveShip2 } from "../EveShip2.js";

const BOUNDING_SPHERE = vec4.create();
const OBJECT_POSITION = vec3.create();
const PARENT_TRANSFORM = mat4.create();

/**
 * Carbon math/src/Quaternion.cpp RotationQuaternion(Matrix): direct
 * trace/max-diagonal conversion. Deliberately does not strip scale or
 * normalize the result.
 */
function RotationQuaternion(out, matrix)
{
  const trace = matrix[0] + matrix[5] + matrix[10] + 1;
  if (trace > 1)
  {
    const root = Math.sqrt(trace);
    const divisor = 2 * root;
    out[0] = (matrix[6] - matrix[9]) / divisor;
    out[1] = (matrix[8] - matrix[2]) / divisor;
    out[2] = (matrix[1] - matrix[4]) / divisor;
    out[3] = root / 2;
    return out;
  }

  let largest = 0;
  if (matrix[5] > matrix[0]) largest = 1;
  if (matrix[10] > matrix[largest * 5]) largest = 2;

  let scale;
  if (largest === 0)
  {
    scale = 2 * Math.sqrt(1 + matrix[0] - matrix[5] - matrix[10]);
    out[0] = 0.25 * scale;
    out[1] = (matrix[1] + matrix[4]) / scale;
    out[2] = (matrix[2] + matrix[8]) / scale;
    out[3] = (matrix[6] - matrix[9]) / scale;
  }
  else if (largest === 1)
  {
    scale = 2 * Math.sqrt(1 + matrix[5] - matrix[0] - matrix[10]);
    out[0] = (matrix[1] + matrix[4]) / scale;
    out[1] = 0.25 * scale;
    out[2] = (matrix[6] + matrix[9]) / scale;
    out[3] = (matrix[8] - matrix[2]) / scale;
  }
  else
  {
    scale = 2 * Math.sqrt(1 + matrix[10] - matrix[0] - matrix[5]);
    out[0] = (matrix[2] + matrix[8]) / scale;
    out[1] = (matrix[6] + matrix[9]) / scale;
    out[2] = 0.25 * scale;
    out[3] = (matrix[1] - matrix[4]) / scale;
  }
  return out;
}

/**
 * A named bag of parent space-object values - bounding-sphere radius, distance
 * to the ship, parent world placement, shape ellipsoid, activation strength, and
 * active turret and kill counts - refreshed each child update for effect
 * bindings to read.
 */
@be.define({
  name: "EveSpaceObjectFxAttributes",
  // EveSpaceObjectFxAttributes.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ IEveFxAttribute ],
  // EveSpaceObjectFxAttributes_Blue.cpp:10-27, in Carbon's order.
  interfaces: [ IEveFxAttribute ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "activationStrength", be.READ ],
    [ be.ATTR, "boundingSphereRadius", be.READ ],
    [ be.ATTR, "generatedShapeEllipsoidCenter", be.READ ],
    [ be.ATTR, "generatedShapeEllipsoidRadius", be.READ ],
    [ be.ATTR, "activeTurretCount", be.READ ],
    [ be.ATTR, "parentWorldTranslation", be.READ ],
    [ be.ATTR, "parentWorldRotation", be.READ ],
    [ be.ATTR, "ship", be.READ ],
    [ be.ATTR, "childParent", be.READ ],
    [ be.ATTR, "killCount", be.READ ]
  ]
})
export class EveSpaceObjectFxAttributes extends IEveFxAttribute
{

  /** @carbon */
  _initialized = false;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_activationStrength (float) [READ] */
  @type.float32
  @meta.ui({
    group: "General"
  })
  activationStrength = 1;

  /** m_activeTurretCount (float) [READ] */
  @type.float32
  @meta.ui({
    group: "General"
  })
  activeTurretCount = 0;

  /** m_distanceToChildParent (float) [READ] */
  @type.float32
  @meta.ui({
    group: "DistanceTo"
  })
  childParent = 0;

  /** m_generatedShapeEllipsoidCenter (Vector3) [READ] */
  @type.vec3
  @meta.ui({
    group: "General"
  })
  generatedShapeEllipsoidCenter = vec3.create();

  /** m_generatedShapeEllipsoidRadius (Vector3) [READ] */
  @type.vec3
  @meta.ui({
    group: "General"
  })
  generatedShapeEllipsoidRadius = vec3.create();

  /** m_killCount (float) [READ] */
  @type.float32
  @meta.ui({
    group: "SpicyStuff"
  })
  killCount = 0;

  /** m_distanceToShip (float) [READ] */
  @type.float32
  @meta.ui({
    group: "DistanceTo"
  })
  ship = 0;

  /** m_boundingSphereRadius (float) [READ] */
  @type.float32
  @meta.ui({
    group: "General"
  })
  boundingSphereRadius = 0;

  /** m_parentWorldRotation (Quaternion) [READ] */
  @type.quat
  @meta.ui({
    group: "General"
  })
  parentWorldRotation = quat.fromValues(0, 0, 0, 0);

  /** m_parentWorldTranslation (Vector3) [READ] */
  @type.vec3
  @meta.ui({
    group: "General"
  })
  parentWorldTranslation = vec3.create();

  /**
   * Collects the space-object attributes used by effect bindings. Carbon's
   * BlueCastPtr checks are BeClasses.DynamicCast calls.
   *
   * @adapted native out parameters are typed-array copy-outs.
   * @carbon
   * @param {EveUpdateContext} _updateContext Unused.
   * @param {EveChildUpdateParams} params The child update parameters; supplies the space-object parent.
   */
  UpdateAsyncronous(_updateContext, params)
  {
    const parent = params.spaceObjectParent;
    if (!parent)
    {
      return;
    }

    if (!this._initialized)
    {
      const rootParent = BeClasses.DynamicCast(parent, EveSpaceObject2);
      if (rootParent !== null)
      {
        rootParent.GetShapeEllipsoid(
          this.generatedShapeEllipsoidCenter,
          this.generatedShapeEllipsoidRadius
        );
      }
      this._initialized = true;
    }

    vec4.set(BOUNDING_SPHERE, 0, 0, 0, 0);
    parent.GetBoundingSphere(BOUNDING_SPHERE);

    vec3.set(OBJECT_POSITION, 0, 0, 0);
    parent.GetModelCenterWorldPosition(OBJECT_POSITION);

    mat4.identity(PARENT_TRANSFORM);
    parent.GetLocalToWorldTransform(PARENT_TRANSFORM);

    vec3.copy(this.parentWorldTranslation, OBJECT_POSITION);
    RotationQuaternion(this.parentWorldRotation, PARENT_TRANSFORM);
    this.activationStrength = params.activationStrength;

    // Carbon computes distance before replacing the cached radius.
    this.ship = vec3.length(OBJECT_POSITION) - this.boundingSphereRadius;

    this.boundingSphereRadius = BOUNDING_SPHERE[3];

    const ship = BeClasses.DynamicCast(parent, EveShip2);
    if (ship !== null)
    {
      this.activeTurretCount = Number(ship.GetActiveTurretCount());
      this.killCount = Number(ship.GetKillCounterValue());
    }
  }

}
