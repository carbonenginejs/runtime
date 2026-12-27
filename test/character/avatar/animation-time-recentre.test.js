// The avatar's movement actions across the renderer clock's hourly recentre (TriDevice.cpp:825-833): the recentre takes
// 3600 s off the animation time and rebases only animation players and Granny clocks, so the actions take elapsed time
// with CjsAvatar.GetAnimationTimeElapsed, Carbon's TriDevice::GetAnimationTimeElapsed (TriDevice.cpp:853-863) on the
// avatar's clock. A fade crossing the recentre keeps its share in [0, 1] and ends on time; a carry crossing it moves the
// avatar by the speed times the time that passed.
//
// Headless, on a bare device whose animation clock the test sets. No game files.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarActionCarry, CjsAvatarActionCrossFade } from "../../../npm/dist/character/index.js";
import { TriDevice } from "../../../npm/dist/trinity/core/device/TriDevice.js";
import { trinity } from "../../../npm/dist/trinity/index.js";

/**
 * Replaces trinity.device with a bare device for one test.
 * @param {import("node:test").TestContext} t The test.
 * @returns {(seconds: number) => void} Sets the device's animation clock.
 */
function Clock(t)
{
    const previous = trinity.device, device = new TriDevice();
    trinity.device = device;
    t.after(() => { trinity.device = previous; });
    return seconds => { device.animationTime = seconds; };
}

test("CjsAvatar.GetAnimationTimeElapsed: the difference of the avatar's clock, the hour added back across the recentre", t =>
{
    const setTime = Clock(t), avatar = new CjsAvatar();
    setTime(3599.75);
    const start = avatar.GetAnimationTime();
    setTime(3599.9);
    assert.ok(Math.abs(avatar.GetAnimationTimeElapsed(start) - 0.15) < 1e-9);
    setTime(0.05);
    assert.ok(Math.abs(avatar.GetAnimationTimeElapsed(start) - 0.3) < 1e-9, "across the recentre");
    assert.equal(avatar.GetAnimationTimeElapsed(avatar.GetAnimationTime()), 0, "no time passed");
});

test("a fade crossing the recentre keeps its share in [0, 1] and ends after its blend time", t =>
{
    const setTime = Clock(t), avatar = new CjsAvatar(), fade = new CjsAvatarActionCrossFade();
    let left = 0;
    setTime(3599.8);
    // The state Start leaves behind for a rig with no bones (a rig's pose is not needed for the share).
    fade._avatar = avatar;
    fade._controller = { UnRegisterUpdateable() { left++; } };
    fade._startTime = avatar.GetAnimationTime();
    fade._duration = 0.5;

    const skeleton = { parents: [] }, pose = { boneTransforms: [] };
    for (const [ time, share ] of [ [ 3599.9, 0.2 ], [ 0.05, 0.5 ], [ 0.2, 0.8 ] ])
    {
        setTime(time);
        fade.ModifyPose(skeleton, pose);
        assert.ok(fade._share >= 0 && fade._share <= 1, `share ${fade._share} at ${time}`);
        assert.ok(Math.abs(fade._share - share) < 1e-6, `share at ${time}`);
        fade.Update(0, 0);
        assert.equal(left, 0, `still fading at ${time}`);
    }
    setTime(0.35);
    fade.Update(0, 0);
    assert.equal(left, 1, "ends once its blend time has passed");
});

test("a carry crossing the recentre moves the avatar by its speed times the time that passed", t =>
{
    const setTime = Clock(t), avatar = new CjsAvatar(), carry = new CjsAvatarActionCarry();
    carry.speed = 2;
    carry.heading.set([ 0, 0, 1 ]);
    setTime(3599.9);
    carry.Start({ GetOwner: () => avatar, RegisterUpdateable() {} });

    const before = Array.from(CjsAvatarActionCarry.readPlace(avatar, new Float64Array(3)));
    setTime(0.1);
    carry.Update(0, 0);
    const after = Array.from(CjsAvatarActionCarry.readPlace(avatar, new Float64Array(3)));
    const moved = Math.hypot(after[0] - before[0], after[1] - before[1]);
    assert.ok(Number.isFinite(moved));
    assert.ok(Math.abs(moved - 0.4) < 1e-5, `moved ${moved} m for 0.2 s at 2 m/s`);
});
