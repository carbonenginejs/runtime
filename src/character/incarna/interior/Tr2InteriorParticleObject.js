// Incarna: retired from Carbon. Donor: trinity 71329945~1, Interior/Tr2InteriorParticleObject.h and _Blue.cpp. See ../README.md.
import { exposure as be } from "#be";
import { CjsSchema, type } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { BlueList } from "../../../blue/exposure/BlueList.js";
import { Tr2Mesh } from "../../../trinity/core/mesh/Tr2Mesh.js";
import { TriCurveSet } from "../../../trinity/curves/TriCurveSet.js";
import { ITr2GenericEmitter } from "../../../trinity/particle/ITr2GenericEmitter/ITr2GenericEmitter.js";
import { Tr2ParticleSystem } from "../../../trinity/particle/Tr2ParticleSystem.js";

/**
 * A particle object in an Incarna interior. Data only: content loads, and
 * nothing draws it yet.
 *
 * Carbon removed the class in trinity 71329945 (2017-06-28). The members
 * here are those it persisted.
 *
 * @adapted data only
 */
export class Tr2InteriorParticleObject extends IRoot
{
  /** `m_name`. */
  name = "";

  /** `m_particleSystems`: the particle systems this object renders. */
  particleSystems = new BlueList(Tr2ParticleSystem, { className: "Tr2ParticleSystem", listOps: 0 });

  /** `m_emitters`: the object's particle emitters. */
  emitters = new BlueList(ITr2GenericEmitter, { className: "ITr2GenericEmitter", listOps: 0 });

  /** `m_meshes`: the meshes that render the particle systems. */
  meshes = new BlueList(Tr2Mesh, { className: "Tr2Mesh", listOps: 0 });

  /** `m_transform`. */
  transform = mat4.create();

  /** `m_maxParticleRadius`: for the bounding box. */
  maxParticleRadius = 0;

  /** `m_shBoundsMin`: the SH lighting box's minimum. */
  shBoundsMin = vec3.create();

  /** `m_shBoundsMax`: the SH lighting box's maximum. */
  shBoundsMax = vec3.create();

  /** `m_depthOffset`: for transparency sorting. */
  depthOffset = 0;

  /** `m_curveSets`: curve sets that animate the systems and emitters. */
  curveSets = new BlueList(TriCurveSet, { className: "TriCurveSet", listOps: 0 });
}

// Declared imperatively, so this module stays plain ESM that loads from source without a transform.
CjsSchema.decorateField(Tr2InteriorParticleObject, "name", type.string);
CjsSchema.decorateField(Tr2InteriorParticleObject, "particleSystems", type.list("Tr2ParticleSystem"));
CjsSchema.decorateField(Tr2InteriorParticleObject, "emitters", type.list("ITr2GenericEmitter"));
CjsSchema.decorateField(Tr2InteriorParticleObject, "meshes", type.list("Tr2Mesh"));
CjsSchema.decorateField(Tr2InteriorParticleObject, "transform", type.mat4);
CjsSchema.decorateField(Tr2InteriorParticleObject, "maxParticleRadius", type.float32);
CjsSchema.decorateField(Tr2InteriorParticleObject, "shBoundsMin", type.vec3);
CjsSchema.decorateField(Tr2InteriorParticleObject, "shBoundsMax", type.vec3);
CjsSchema.decorateField(Tr2InteriorParticleObject, "depthOffset", type.float32);
CjsSchema.decorateField(Tr2InteriorParticleObject, "curveSets", type.list("TriCurveSet"));
be.define({
  name: "Tr2InteriorParticleObject",
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "particleSystems", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "emitters", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "meshes", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "transform", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "maxParticleRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shBoundsMin", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shBoundsMax", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depthOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READWRITE | be.PERSIST ]
  ]
})(Tr2InteriorParticleObject);
