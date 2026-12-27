import assert from "node:assert/strict";
import test from "node:test";
import {Tr2InstancedMesh,Tr2ParticleSystem,EveChildParticleSystem,EveUpdateContext} from "../../npm/dist/trinity/index.js";
import {EveChildUpdateParams} from "../../npm/dist/trinity/eve/EveChildUpdateParams.js";

const FLT_MAX=3.4028234663852886e38;

// Tr2InstancedMesh::GetBounds (Tr2InstancedMesh.cpp:316-325) returns an empty instance-buffer box as it is, ungrown,
// and Tr2MeshBase::GetBoundingBox reports no box for it. A particle mesh with no live particle therefore has no bounds,
// and its EveChildParticleSystem builds no sphere for its object to union.
function particleMesh(t)
{
  const system=new Tr2ParticleSystem(),mesh=new Tr2InstancedMesh();
  t.after(()=>{mesh.Destruct();system.Destruct();});
  mesh.boundsMethod=Tr2InstancedMesh.BoundsMethod.DYNAMIC;
  mesh.maxInstanceSize=2;
  mesh.SetInstanceGeometryRes(system);
  return {system,mesh};
}

test("an instanced mesh over a particle system with no live particle has no bounding box",t=>{
  const {system,mesh}=particleMesh(t);
  assert.equal(system.aliveCount,0);
  assert.equal(mesh.GetBounds(null,null,0,null,0,{min:[0,0,0],max:[0,0,0]}),null);
  assert.equal(mesh.GetBoundingBox([0,0,0],[0,0,0]),false);
});

test("with live particles the box is the particles' box grown by the instance size",t=>{
  const {system,mesh}=particleMesh(t);
  system.aliveCount=3;system.aabbMin.set([-1,0,0]);system.aabbMax.set([1,2,3]);
  const min=[0,0,0],max=[0,0,0];
  assert.equal(mesh.GetBoundingBox(min,max),true);
  assert.deepEqual(min,[-3,-2,-2]);
  assert.deepEqual(max,[3,4,5]);
});

test("the closest instance bound clamps against Carbon's empty box while no particle lives",t=>{
  const {mesh}=particleMesh(t);
  const out=new Float32Array(4);
  assert.equal(mesh.GetInstanceBoundsClosestToPoint([1,2,3],out),out);
  assert.deepEqual(Array.from(out.subarray(0,3)),[-FLT_MAX,-FLT_MAX,-FLT_MAX]);
  assert.equal(out[3],2);
});

test("a particle child with no live particle builds no bounding sphere",t=>{
  const {mesh}=particleMesh(t);
  const child=new EveChildParticleSystem();t.after(()=>child.Destruct());
  child.mesh=mesh;
  child.UpdateAsyncronous(new EveUpdateContext(),new EveChildUpdateParams());
  assert.equal(child.GetBoundingSphere(new Float32Array(4)),false);
});
