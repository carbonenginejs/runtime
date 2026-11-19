import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/IEveSpaceObject2.h
//
// The contract every top-level scene object answers to: everything
// EveSpaceScene holds in `objects`, `uiObjects`, `backgroundObjects` and
// `warpTunnel`. Carbon makes the frame-pass nine PURE VIRTUAL - the scene
// drives them unhedged every frame - and gives the remaining nine defaulted
// bodies (mostly empty; IsPickable answers true, IsAudioOccluder false,
// GetWorldVelocity writes zero).
//
// Defaulted native methods retain concrete bodies. The mixin exposes Carbon's
// UpdateSyncronous and UpdateAsyncronous spellings; additional English-spelled
// forwarding methods belong to the concrete classes that define them.

import { vec3 } from "#math/vec3";
import { IEveSpaceObject2ParentData } from "./spaceObject/IEveSpaceObject2ParentData.js";
import { exposure as be } from "#be";



/** Contract for a top-level object an EveSpaceScene drives each frame. */
export class IEveSpaceObject2 extends IRoot
{

  /**
   * Runs the frame work that must happen on the sim thread, in order.
   *
   * @param {object} _updateContext The frame's EveUpdateContext.
   * @carbon
   */

  UpdateSyncronous(_updateContext)
  {
    throw new Error("IEveSpaceObject2.UpdateSyncronous must be implemented by a space object.");
  }

  /**
   * Runs the frame work Carbon may run in parallel.
   *
   * @param {object} _updateContext The frame's EveUpdateContext.
   * @carbon
   */

  UpdateAsyncronous(_updateContext)
  {
    throw new Error("IEveSpaceObject2.UpdateAsyncronous must be implemented by a space object.");
  }

  /**
   * Decides frame visibility against the frustum.
   *
   * @param {object} _updateContext The frame's EveUpdateContext.
   * @param {Float32Array} _parentTransform The parent's world transform.
   * @carbon
   */

  UpdateVisibility(_updateContext, _parentTransform)
  {
    throw new Error("IEveSpaceObject2.UpdateVisibility must be implemented by a space object.");
  }

  /**
   * Appends this object's renderables for the frame.
   *
   * @param {Array} _renderables Collected renderables.
   * @param {object} [_impostors] The impostor manager, when one exists.
   * @carbon
   */

  GetRenderables__Impostors(_renderables, _impostors)
  {
    throw new Error("IEveSpaceObject2.GetRenderables__Impostors must be implemented by a space object.");
  }

  /**
   * Writes the world-space bounding sphere.
   *
   * @param {Float32Array} _sphere Receives centre xyz and radius w.
   * @param {number} [_query] A BoundingSphereQuery.
   * @returns {boolean} Whether a sphere was written.
   * @carbon
   */

  GetBoundingSphere(_sphere, _query)
  {
    throw new Error("IEveSpaceObject2.GetBoundingSphere must be implemented by a space object.");
  }

  /**
   * Updates the model/ball position and writes its world position.
   *
   * @param {Float32Array} _position Receives the position.
   * @param {number} _time Sim seconds.
   * @carbon
   */

  UpdateModelCenterWorldPosition(_position, _time)
  {
    throw new Error("IEveSpaceObject2.UpdateModelCenterWorldPosition must be implemented by a space object.");
  }

  /**
   * Writes the model centre's world position without updating the object.
   *
   * @param {Float32Array} _position Receives the position.
   * @carbon
   */

  GetModelCenterWorldPosition(_position)
  {
    throw new Error("IEveSpaceObject2.GetModelCenterWorldPosition must be implemented by a space object.");
  }

  /**
   * Writes a local-space AABB when the object can supply one.
   *
   * @param {Float32Array} _min Receives the minimum corner.
   * @param {Float32Array} _max Receives the maximum corner.
   * @returns {boolean} Whether a box was written.
   * @carbon
   */

  GetLocalBoundingBox(_min, _max)
  {
    throw new Error("IEveSpaceObject2.GetLocalBoundingBox must be implemented by a space object.");
  }

  /**
   * Writes the local-to-world transform.
   *
   * @param {Float32Array} _transform Receives the matrix.
   * @carbon
   */

  GetLocalToWorldTransform(_transform)
  {
    throw new Error("IEveSpaceObject2.GetLocalToWorldTransform must be implemented by a space object.");
  }

  /**
   * Writes the object's world velocity; a static object writes zero.
   *
   * @implemented
   * @param {Float32Array} velocity Receives the velocity.
   * @carbon
   */

  GetWorldVelocity(velocity)
  {
    vec3.set(velocity, 0, 0, 0);
  }

  /**
   * Registers this object and its attachments with the quad renderer.
   *
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   */

  RegisterWithQuadRenderer(_quadRenderer)
  {
  }

  /**
   * Adds this object's quads for the frame; Carbon calls this in parallel.
   *
   * @param {object} _frustum The frame's frustum.
   * @param {object} _quadRenderer The scene's quad renderer.
   * @carbon
   */

  AddQuadsToQuadRenderer(_frustum, _quadRenderer)
  {
  }

  /**
   * Fills the per-object VS and PS constant structs.
   *
   * @param {object} _vsData Receives EveSpaceObjectVSData.
   * @param {object} _psData Receives EveSpaceObjectPSData.
   * @carbon
   */

  GetPerObjectStructs(_vsData, _psData)
  {
  }

  /**
   * Whether picking may hit this object.
   *
   * @implemented
   * @returns {boolean} True unless the object opts out.
   * @carbon
   */

  IsPickable()
  {
    return true;
  }

  /**
   * Whether this object occludes audio.
   *
   * @implemented
   * @returns {boolean} False unless the object opts in.
   * @carbon
   */

  IsAudioOccluder()
  {
    return false;
  }

  /**
   * Sets one named variable on the object's procedural containers.
   *
   * @param {string} _name The variable's name.
   * @param {number} _value Its new value.
   * @carbon
   */

  SetProceduralContainerVariable(_name, _value)
  {
  }

  /**
   * Fills the ParentData record passed down to children.
   *
   * @param {object} _parentData Receives the record.
   * @carbon
   */

  GetParentData(_parentData)
  {
  }

  /**
   * Invalidates merged locator state after a structural change.
   *
   * @param {number} _reason A LocatorInvalidationReason.
   * @carbon
   */

  InvalidateMergedLocators(_reason)
  {
  }

  /**
   * Carbon IEveSpaceObject2::ParentData (public, IEveSpaceObject2.h:31-43).
   *
   * @carbon
   */
  static ParentData = IEveSpaceObject2ParentData;
}


be.interface({
  name: "IEveSpaceObject2",
  inherit: [ IRoot ]
})(IEveSpaceObject2);
