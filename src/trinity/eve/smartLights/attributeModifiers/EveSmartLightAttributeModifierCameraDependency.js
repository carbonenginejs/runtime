// Source: trinity/trinity/Eve/SpaceObject/Children/SmartLightSets/attributeModifiers/EveSmartLightAttributeModifierCameraDependency.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { IEveSmartLightGroupAttributeModifier } from "./IEveSmartLightGroupAttributeModifier.js";
import { EveSmartLightAttributeModifierBucket } from "./EveSmartLightAttributeModifierBucket.js";
import { vec3 } from "#math/vec3";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";

/** EveSmartLightAttributeModifierCameraDependency (eve/smartLights/attributeModifiers) - generated from schema shapeHash 5e9c1bd9.... */
@be.define({
  name: "EveSmartLightAttributeModifierCameraDependency",
  // EveSmartLightAttributeModifierCameraDependency.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ EveSmartLightAttributeModifierBucket ],
  // EveSmartLightAttributeModifierCameraDependency_Blue.cpp:10-41, in Carbon's order.
  interfaces: [ EveSmartLightAttributeModifierBucket, IEveSmartLightGroupAttributeModifier ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "attributeModifiers", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "minimumActivation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maximumActivation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useCameraDistance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "inverseDistanceFormula", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minimumDistance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maximumDistance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useCameraLookAt", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "inverselookAtFormula", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lookAtIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lookAtVisionCone", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useCameraPlacement", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "inversePlacementFormula", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "placementIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "attributeMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "finalAttributeMultiplier", be.READ ],
    [ be.ATTR, "overwritePosition", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "overwriteObjectDirection", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "positionOverwrite", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "angleOverwrite", be.READWRITE | be.PERSIST ]
  ],
  ui: {
    attributeMultiplier: {
      group: "AttributeModifierBlending"
    },
    finalAttributeMultiplier: {
      group: "AttributeModifierBlending"
    }
  }
})
@meta.ui({
  icon: "video",
  iconColor: [ 112, 192, 29 ]
})
export class EveSmartLightAttributeModifierCameraDependency extends EveSmartLightAttributeModifierBucket
{

  /** m_minimumDistance (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "CameraDistance"
  })
  minimumDistance = 1000;

  /** m_maximumDistance (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "CameraDistance"
  })
  maximumDistance = 10000;

  /** m_lookAtVisionCone (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "CameraLookAt",
    min: 0.1,
    max: 10
  })
  lookAtVisionCone = 30;

  /** m_useCameraDistance (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "CameraDistance"
  })
  useCameraDistance = false;

  /** m_inverselookAtFormula (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "CameraLookAt"
  })
  inverselookAtFormula = false;

  /** m_useCameraLookAt (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "CameraLookAt"
  })
  useCameraLookAt = false;

  /** m_inverseDistanceFormula (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "CameraDistance"
  })
  inverseDistanceFormula = false;

  /** m_useCameraPlacement (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "cameraPlacement"
  })
  useCameraPlacement = false;

  /** m_inversePlacementFormula (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "cameraPlacement"
  })
  inversePlacementFormula = false;

  /** m_angleOverwrite (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "overwriteObjectData"
  })
  angleOverwrite = vec3.create();

  /** m_positionOverwrite (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "overwriteObjectData"
  })
  positionOverwrite = vec3.create();

  /** m_lookAtIntencity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "CameraLookAt",
    min: 0.1,
    max: 10
  })
  lookAtIntensity = 1;

  /** m_placementIntencity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "cameraPlacement",
    min: 0.1,
    max: 10
  })
  placementIntensity = 1;

  /** m_overwriteDirection (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "overwriteObjectData"
  })
  overwriteObjectDirection = false;

  /** m_overwritePosition (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "overwriteObjectData"
  })
  overwritePosition = false;

  /** m_maximumActivation (float) [READWRITE, PERSIST] */
  @type.float32
  maximumActivation = 1;

  /** m_minimumActivation (float) [READWRITE, PERSIST] */
  @type.float32
  minimumActivation = 0;

  /**
   * Advances only this modifier's crossfade - Carbon deliberately does NOT
   * update the child modifiers here
   * (EveSmartLightAttributeModifierCameraDependency.cpp:31-34).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Supplies the frame delta.
   * @param {EveChildUpdateParams} _params The child update parameters; unused.
   * @param {number} activationMultiplier The parent activation multiplier.
   */
  UpdateSyncronous(updateContext, _params, activationMultiplier)
  {
    this.UpdateActivationStrength(activationMultiplier, updateContext.GetDeltaT());
  }

  /**
   * Scales the child modifiers by the camera-dependent activation value
   * (EveSmartLightAttributeModifierCameraDependency.cpp:106-117).
   *
   * @implemented
   * @carbon
   * @param {vec3} attribute The attribute value the children modify.
   * @param {PlacementDataWithIdentifier} placement The placement, passed to the children.
   * @param {vec3} entityPosition The entity position the camera amplitudes are measured from.
   * @param {vec3} entityDirection The entity direction used by the placement amplitude.
   * @param {number} modifierStrength The strength multiplied into the children's strength.
   */
  ProcessAttributeModifier(attribute, placement, entityPosition, entityDirection, modifierStrength)
  {
    const activationValue = this._GetActivationValue(entityPosition, entityDirection);

    if (activationValue !== 0)
    {
      const childStrength = activationValue * modifierStrength * this.attributeMultiplier;
      for (let i = 0; i < this.attributeModifiers.length; i++)
      {
        const attributeModifier = this.attributeModifiers[i];
        attributeModifier.ProcessAttributeModifier(attribute, placement, entityPosition, entityDirection, childStrength);
      }
    }
  }

  /**
   * Product of the enabled camera amplitudes, remapped into the
   * [minimumActivation, maximumActivation] range
   * (EveSmartLightAttributeModifierCameraDependency.cpp:95-104).
   *
   * @implemented
   * @carbon
   * @param {vec3} objectPosition The entity position, unless positionOverwrite is used.
   * @param {vec3} entityDirection The entity direction used by the placement amplitude.
   * @returns {number} The activation value.
   */
  _GetActivationValue(objectPosition, entityDirection)
  {
    const camPos = Tr2Renderer.GetViewPosition();
    const vec2obj = EveSmartLightAttributeModifierCameraDependency._vec2obj;
    if (this.overwritePosition)
    {
      vec3.subtract(vec2obj, this.positionOverwrite, camPos);
    }
    else
    {
      vec3.subtract(vec2obj, objectPosition, camPos);
    }

    let activationValue = 1;
    activationValue *= this._GetDistanceAmplitude(vec2obj);
    activationValue *= this._GetLookAtAmplitude(vec2obj);
    activationValue *= this._GetPlacementAmplitude(vec2obj, entityDirection);
    return this.minimumActivation + (this.maximumActivation - this.minimumActivation) * activationValue;
  }

  /**
   * Normalized camera-distance ramp (EveSmartLightAttributeModifierCameraDependency.cpp:36-50).
   *
   * @carbon
   * @param {vec3} vec2obj The vector from the camera to the object.
   * @returns {number} The distance amplitude, 1 when camera distance is not used.
   */
  _GetDistanceAmplitude(vec2obj)
  {
    if (!this.useCameraDistance)
    {
      return 1;
    }
    const distance = vec3.length(vec2obj);
    let distanceAmplitude = Math.min(1, Math.max(0, (distance - this.minimumDistance) / (this.maximumDistance - this.minimumDistance)));
    if (this.inverseDistanceFormula)
    {
      distanceAmplitude = 1 - distanceAmplitude;
    }
    return distanceAmplitude;
  }

  /**
   * Camera look-at cone amplitude
   * (EveSmartLightAttributeModifierCameraDependency.cpp:52-72).
   *
   * @implemented
   * @carbon
   * @param {vec3} vec2obj The vector from the camera to the object.
   * @returns {number} The look-at amplitude, 1 when the camera look-at is not used.
   */
  _GetLookAtAmplitude(vec2obj)
  {
    if (!this.useCameraLookAt)
    {
      return 1;
    }
    const scratch = EveSmartLightAttributeModifierCameraDependency._normalized;
    vec3.normalize(scratch, vec2obj);
    let lookAtAmplitude = -vec3.dot(Tr2Renderer.GetViewLookAt(EveSmartLightAttributeModifierCameraDependency._lookAt), scratch);
    if (this.lookAtVisionCone < 90 && this.lookAtVisionCone > 0)
    {
      const startValue = (90 - this.lookAtVisionCone) / 90;
      lookAtAmplitude = Math.max(lookAtAmplitude - startValue, 0) / (1 - startValue);
    }

    lookAtAmplitude = Math.pow(lookAtAmplitude, this.lookAtIntensity);

    if (this.inverselookAtFormula)
    {
      lookAtAmplitude = 1 - lookAtAmplitude;
    }
    return lookAtAmplitude;
  }

  /**
   * Entity-facing amplitude (EveSmartLightAttributeModifierCameraDependency.cpp:74-93).
   *
   * @carbon
   * @param {vec3} vec2obj The vector from the camera to the object.
   * @param {vec3} entityDirection The entity direction, unless angleOverwrite is used.
   * @returns {number} The placement amplitude, 1 when camera placement is not used.
   */
  _GetPlacementAmplitude(vec2obj, entityDirection)
  {
    if (!this.useCameraPlacement)
    {
      return 1;
    }
    const statics = EveSmartLightAttributeModifierCameraDependency;
    let eDir = entityDirection;
    if (this.overwriteObjectDirection)
    {
      eDir = vec3.normalize(statics._direction, this.angleOverwrite);
    }
    const scratch = statics._normalized;
    vec3.normalize(scratch, vec2obj);
    let placementAmplitude = Math.max(0, -vec3.dot(scratch, eDir));

    if (this.placementIntensity !== 1)
    {
      placementAmplitude = Math.pow(placementAmplitude, this.placementIntensity);
    }

    if (this.inversePlacementFormula)
    {
      placementAmplitude = 1 - placementAmplitude;
    }
    return placementAmplitude;
  }


  static _lookAt = vec3.create();

  static _vec2obj = vec3.create();

  static _normalized = vec3.create();

  static _direction = vec3.create();

}
