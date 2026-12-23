import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import test from "node:test";
import assert from "node:assert/strict";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../support/classRows.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
import { CjsBlue, BlueClasses } from "../../npm/dist/blue/index.js";
import { Tr2CurveConstant } from "../../npm/dist/trinity/curves/curve/Tr2CurveConstant.js";
import { Tr2CurveScalar } from "../../npm/dist/trinity/curves/curve/Tr2CurveScalar.js";
import { Tr2CurveQuaternion } from "../../npm/dist/trinity/curves/curve/Tr2CurveQuaternion.js";
import { Tr2CurveScalarKey } from "../../npm/dist/trinity/curves/key/Tr2CurveScalarKey.js";
import { Tr2CurveQuaternionKey } from "../../npm/dist/trinity/curves/key/Tr2CurveQuaternionKey.js";
import { TriCurveSet } from "../../npm/dist/trinity/curves/TriCurveSet.js";
import { ITriFunction, ITriScalarFunction, ITriVectorFunction, ITriQuaternionFunction, ITriColorFunction, ITriCurveLength } from "../../npm/dist/blue/index.js";
import { exposedInterfaces } from "../support/exposedInterfaces.js";
import { ITr2SampledCurve } from "../../npm/dist/trinity/curves/ITr2SampledCurve.js";
import { MarkerTag } from "../support/markerTags.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
const { memberRows, methodRow } = classRows(ClassInfo);

const classes = [Tr2CurveConstant,Tr2CurveScalar,Tr2CurveQuaternion,Tr2CurveScalarKey,Tr2CurveQuaternionKey];
test("native private methods and JavaScript curve helpers have explicit provenance", () =>
{
    for(const [Class,name] of [[Tr2CurveScalar,"GetLocalTime"],[Tr2CurveQuaternion,"GetLocalTime"],[Tr2CurveQuaternion,"GetSegmentValue"]])
    {
        assert.equal(ClassInfo.exposeToBlue(Class).blue,true);
        assert.equal(MarkerTag(getRegisteredClassName(Class),name),"adapted");
    }
    for(const [Class,name] of [[Tr2CurveQuaternion,"SetName"],[Tr2CurveConstant,"_copyValue"]])
        assert.equal(methodRow(Class,name),null,"a JavaScript helper is not in the method table");
    // Carbon's SampleValue overloads are C++ only: no MAP_METHOD in Tr2CurveScalar_Blue.cpp or Tr2CurveQuaternion_Blue.cpp.
    for(const Class of [Tr2CurveScalar,Tr2CurveQuaternion])
    {
        assert.equal(MarkerTag(getRegisteredClassName(Class),"SampleValue__SegmentCache"),"adapted");
        assert.equal(methodRow(Class,"SampleValue__SegmentCache"),null,"a Carbon method Blue does not expose is not in the method table");
    }
});
test("five curve classes construct through Blue without model state or convenience methods", () =>
{
    for (const Class of classes)
    {
        const base=Class===Tr2CurveConstant||Class===Tr2CurveScalar?ITriScalarFunction:Class===Tr2CurveQuaternion?ITriQuaternionFunction:null;
        assert.equal(Object.getPrototypeOf(Class.prototype),base?.prototype??Object.prototype);
        const value = blue.classes.CreateInstanceFromName(getRegisteredClassName(Class));
        assert.equal(value.constructor,Class);
        for (const name of ["OnEvent","__state"])
            assert.equal(name in value,false,`${Class.name}.${name}`);
        const out = [{}];
        assert.equal(blue.traversal.GetResources(value,out),out);
        assert.deepEqual(out,[]);
        const children=[];
        blue.EnumerateChildren(value,child=>children.push(child));
        assert.deepEqual(children,[]);
    }
});

test("removed curves expose exact native interfaces and inherit the function reset", () =>
{
    for(const [Class,interfaces] of [
        [Tr2CurveConstant,[Tr2CurveConstant,ITriScalarFunction,ITriVectorFunction,ITriQuaternionFunction,ITriColorFunction,ITriFunction]],
        [Tr2CurveScalar,[Tr2CurveScalar,ITriScalarFunction,ITriFunction,ITriCurveLength,ITr2SampledCurve]],
        [Tr2CurveQuaternion,[Tr2CurveQuaternion,ITriQuaternionFunction,ITriFunction,ITriCurveLength,ITr2SampledCurve]]
    ])
    {
        assert.deepEqual([...exposedInterfaces(Class)],interfaces.length ? [ExposureRoot, ...interfaces] : []);
        const curve=new Class();
        for(const Interface of interfaces) assert.equal(BeClasses.DynamicCast(curve,Interface),curve);
        assert.equal(curve.Reset,ITriFunction.prototype.Reset);
        assert.equal(curve.Reset(),undefined);
        const set=new TriCurveSet();
        set.curves.push(curve);
        set.PlayFrom(1);
        assert.equal(set.scaledTime,1);
    }
    assert.deepEqual([...exposedInterfaces(Tr2CurveScalarKey)],[]);
    assert.deepEqual([...exposedInterfaces(Tr2CurveQuaternionKey)],[]);
});

test("quaternion and constant copying retains authored buffers without aliasing source storage", () =>
{
    const curve=new Tr2CurveQuaternion();
    curve.AddKey(0,[0,0,0,1]); curve.AddKey(2,[0,0,1,0]);
    const copy=blue.classes.CloneTo(curve, null);
    const out=new Float32Array(4);
    copy.Update(1,out);
    assert.ok(Math.abs(out[2]-Math.SQRT1_2)<1e-6);
    assert.notEqual(copy.keys[0].value,curve.keys[0].value);
    const constant=new Tr2CurveConstant();
    new DictReader().ReadIRoot(constant, {name:"fixed",value:[2,3,4,5]});
    const constantCopy=blue.classes.CloneTo(constant, null);
    assert.notEqual(constantCopy.value,constant.value);
    assert.equal(constantCopy.Update(8),2);
});

test("the actual curve-set owner updates removed scalar and quaternion classes before bindings", () =>
{
    const scalar=new Tr2CurveScalar(); scalar.AddKey(0,0,1); scalar.AddKey(2,4,1);
    const quaternion=new Tr2CurveQuaternion(); quaternion.AddKey(0,[0,0,0,1]); quaternion.AddKey(2,[0,0,1,0]);
    const set=new TriCurveSet();
    set.curves.push(scalar,quaternion);
    let copied=false;
    set.bindings.push({CopyValueAt(){
        assert.equal(scalar.currentValue,2);
        assert.ok(Math.abs(quaternion.currentValue[2]-Math.SQRT1_2)<1e-6);
        copied=true;
    }});
    set.scaledTime=1;
    set.Apply();
    assert.equal(copied,true);
});

test("constant declarations expose m_value as currentValue, and value, its second name, reads and writes it", () =>
{
    const fields=ClassInfo.exposeToBlue(Tr2CurveConstant).GetEntries(ClassInfo.allEditFlags, ClassInfo.RowMask.BLUE);
    assert.deepEqual(fields.map(field=>[field.name,field.key]),[
        ["name","name"],["currentValue","currentValue"],["value","value"]
    ]);
    assert.equal(fields[1].editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ);
    const curve=new Tr2CurveConstant();
    new DictReader().ReadIRoot(curve, {value:[4,3,2,1]});
    assert.deepEqual(Array.from(curve.currentValue),[4,3,2,1]);
    assert.equal(curve.value,curve.currentValue);
});

test("key updates retain list and row identities with stable equal-time ordering", () =>
{
    for(const Class of [Tr2CurveScalar,Tr2CurveQuaternion])
    {
        const curve=new Class(),list=curve.keys;
        const scalar=Class===Tr2CurveScalar;
        const key1=scalar?new Tr2CurveScalarKey():new Tr2CurveQuaternionKey();
        const key2=scalar?new Tr2CurveScalarKey():new Tr2CurveQuaternionKey();
        const key3=scalar?new Tr2CurveScalarKey():new Tr2CurveQuaternionKey();
        key1.time=2; key2.time=1; key3.time=1;
        list.push(key1,key2,key3);
        curve.OnKeysChanged();
        assert.equal(curve.keys,list);
        assert.deepEqual(Array.from(list),[key2,key3,key1]);
        assert.equal(list[0],key2);
        assert.equal(list[1],key3);
        assert.equal(list[2],key1);
    }
});

test("scalar definitions copy record values before maintaining tangents and keep destination storage", () =>
{
    const curve=new Tr2CurveScalar(),list=curve.keys;
    const source=new Tr2CurveScalarKey();
    source.time=1; source.value=3; source.leftTangent=5; source.rightTangent=17;
    source.tangentType=2; // FREE_JOINED copies the arriving tangent to departure.
    curve.SetDefinition({keys:[source],keyCount:1,extrapolationBefore:0,extrapolationAfter:0});
    assert.equal(curve.keys,list);
    assert.notEqual(list[0],source);
    assert.equal(list[0].rightTangent,5);
    assert.equal(source.rightTangent,17);
    const previous=list[0];
    curve.SetDefinition(curve.GetDefinition());
    assert.equal(curve.keys,list);
    // Tr2CurveScalar.cpp:556-561 resizes, then copies over the records the list holds.
    assert.equal(list[0],previous);
    assert.equal(list[0].value,3);
});
