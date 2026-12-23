import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { BlueWrapper } from "../../npm/dist/blue/exposure/BlueWrapper.js";
import { classRows } from "../support/classRows.js";
import { Tr2Matrix4Parameter } from "../../npm/dist/trinity/shader/parameter/Tr2Matrix4Parameter.js";
import { Tr2Vector2Parameter } from "../../npm/dist/trinity/shader/parameter/Tr2Vector2Parameter.js";
import { Tr2Vector3Parameter } from "../../npm/dist/trinity/shader/parameter/Tr2Vector3Parameter.js";
import { Tr2Vector4Parameter } from "../../npm/dist/trinity/shader/parameter/Tr2Vector4Parameter.js";
import { TriFloatArrayParameter } from "../../npm/dist/trinity/shader/parameter/TriFloatArrayParameter.js";
import { TriTextureParameter } from "../../npm/dist/trinity/shader/parameter/TriTextureParameter.js";
import { TriVariableParameter } from "../../npm/dist/trinity/shader/parameter/TriVariableParameter.js";
import { TriStepRenderTexture } from "../../npm/dist/trinity/renderJob/step/TriStepRenderTexture.js";
import { Tr2FontMeasurer } from "../../npm/dist/trinity/font/Tr2FontMeasurer.js";
import { EveVirtualCamera } from "../../npm/dist/trinity/eve/virtualCamera/EveVirtualCamera.js";
import { Tr2VideoAdapter } from "../../npm/dist/core/platform/Tr2VideoAdapter.js";
const { memberRows } = classRows(ClassInfo);

// Carbon maps one member under two names with a second MAP_ATTRIBUTE line; ours is a second row whose target is the
// member's JS key. Each pair: [ exposed name, target key ].

/**
 * The rows of a class with the given exposed names, as [ name, key ], in table order.
 *
 * @param {Function} Class The class.
 * @param {string[]} names The exposed names.
 * @returns {Array<[string, string]>} The rows.
 */
function rowTargets(Class, names)
{
    return memberRows(Class).filter(row => names.includes(row.name)).map(row => [ row.name, row.key ]);
}

test("usedByCurrentTechnique holds m_isUsedByEffect and usedByCurrentEffect, its second name, reads it", () =>
{
    for (const Class of [ Tr2Matrix4Parameter, Tr2Vector2Parameter, Tr2Vector3Parameter, Tr2Vector4Parameter, TriFloatArrayParameter,
        TriTextureParameter, TriVariableParameter ])
    {
        // usedByCurrentEffect sits on an accessor, so its row is not among memberRows: read the Blue rows.
        const rows = ClassInfo.exposeToBlue(Class).GetEntries(ClassInfo.allEditFlags, ClassInfo.RowMask.BLUE);
        assert.deepEqual(rows.filter(row => [ "usedByCurrentTechnique", "usedByCurrentEffect" ].includes(row.name)).map(row => [ row.name, row.key ]),
            [ [ "usedByCurrentTechnique", "usedByCurrentTechnique" ], [ "usedByCurrentEffect", "usedByCurrentEffect" ] ], ClassInfo.exposeToBlue(Class).classId);
        const parameter = new Class();
        parameter.usedByCurrentTechnique = true;
        assert.equal(BlueWrapper.create(parameter).PyGetAttr("usedByCurrentEffect"), true, ClassInfo.exposeToBlue(Class).classId);
    }
});

test("TriStepRenderTexture's three names target m_texture (TriStepRenderTexture_Blue.cpp:68-70)", () =>
{
    assert.deepEqual(rowTargets(TriStepRenderTexture, [ "texture", "renderTarget", "depthStencil" ]),
        [ [ "texture", "texture" ], [ "renderTarget", "texture" ], [ "depthStencil", "texture" ] ]);
});

test("Tr2FontMeasurer's asc and des target ascender and descender, and a Blue write through asc lands in ascender", () =>
{
    assert.deepEqual(rowTargets(Tr2FontMeasurer, [ "ascender", "asc", "descender", "des" ]),
        [ [ "ascender", "ascender" ], [ "asc", "ascender" ], [ "descender", "descender" ], [ "des", "descender" ] ]);
    const measurer = new Tr2FontMeasurer();
    BlueWrapper.create(measurer).PySetAttr("asc", 7);
    assert.equal(measurer.ascender, 7);
});

test("CE-246: EveVirtualCamera's pointOfInterestAnchor names read the position anchors' centre and radius", () =>
{
    assert.deepEqual(rowTargets(EveVirtualCamera, [ "positionAnchorCenter", "positionAnchorRadius", "pointOfInterestAnchorCenter", "pointOfInterestAnchorRadius" ]), [
        [ "positionAnchorCenter", "positionAnchorCenter" ], [ "positionAnchorRadius", "positionAnchorRadius" ],
        [ "pointOfInterestAnchorCenter", "positionAnchorCenter" ], [ "pointOfInterestAnchorRadius", "positionAnchorRadius" ]
    ]);
    const camera = new EveVirtualCamera();
    camera.positionAnchorCenter.set([ 1, 2, 3 ]);
    camera.positionAnchorRadius = 5;
    camera._pointOfInterestAnchorCenter.set([ 7, 8, 9 ]);
    camera._pointOfInterestAnchorRadius = 11;
    const wrap = BlueWrapper.create(camera);
    assert.deepEqual(Array.from(wrap.PyGetAttr("pointOfInterestAnchorCenter")), [ 1, 2, 3 ]);
    assert.equal(wrap.PyGetAttr("pointOfInterestAnchorRadius"), 5);
});

test("CE-247: Tr2VideoAdapter's revision reads the sub-system ID", () =>
{
    assert.deepEqual(rowTargets(Tr2VideoAdapter, [ "subSystemID", "revision" ]), [ [ "subSystemID", "subSystemID" ], [ "revision", "subSystemID" ] ]);
    const adapter = new Tr2VideoAdapter();
    adapter.subSystemID = 7;
    adapter._revision = 9;
    assert.equal(BlueWrapper.create(adapter).PyGetAttr("revision"), 7);
});
