import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { EveShip2 } from "../../trinity/eve/spaceObject/EveShip2.js";
import { TnyMobile } from "./TnyMobile.js";
import { TnyShipIdentity } from "./TnyShipIdentity.js";
import { TnySkinIdentity } from "./TnySkinIdentity.js";
import { EveSOFDNA } from "../../sof/EveSOFDNA.js";

/** Members a UI writes and the wrapper hears. */
const VALUE = meta.READWRITE | meta.NOTIFY | meta.PERSIST;

/** The booster set members a ship offers, EveBoosterSet2's own names (Graphene's Boosters group). */
const BOOSTER_MEMBERS = [ "alwaysOn", "alwaysOnIntensity", "warpIntensity", "staticTrailLength" ];

/**
 * A ship (EveShip2): adds motion, kill marks and boosters.
 * Ours, after ccpwgl's TnyShip.
 */
@meta.define({
  name: "TnyShip",
  members: [
    [ meta.ATTR, "speed", VALUE ],
    [ meta.ATTR, "maxSpeed", VALUE ],
    [ meta.ATTR, "mass", VALUE ],
    [ meta.ATTR, "agility", VALUE ],
    [ meta.ATTR, "killCount", VALUE ],
    [ meta.ATTR, "alwaysOn", VALUE ],
    [ meta.ATTR, "alwaysOnIntensity", VALUE ],
    [ meta.ATTR, "warpIntensity", VALUE ],
    [ meta.ATTR, "staticTrailLength", VALUE ]
  ],
  chainTo: TnyMobile
})
export class TnyShip extends TnyMobile
{

    /**
     * Metres per second along the ship's heading, driving its Destiny ball
     * (SetBall), so its world velocity, EveShip2.speed and ShipSpeed() follow.
     * Starts at zero; detaching an attached ball sets it back to zero.
     * @type {number}
     */
    @type.float32
    @meta.ui({
      min: 0
    })
    speed = 0;

    /**
     * EveShip2.maxSpeed, and the booster set's maxVel it scales trails by (EveBoosterSet2.cpp:109).
     * @type {number|null}
     */
    @type.float32
    @meta.ui({
      min: 0.01
    })
    maxSpeed = 1;

    /**
     * The Destiny ball's mass in kilograms (Ball::mMass, Ball.h:136, default 0 at
     * Ball.cpp:64), applied through SetBallMass while a ball is attached (SetBall).
     * Carbon's setter ignores a value of 0 or below (Ballpark.cpp:4652-4667), so such a
     * value, the default included, leaves the ball's mass as it is. Alignment follows from
     * mass * agility in Destiny.
     * @type {number}
     */
    @type.float64
    @meta.ui({
      min: 0
    })
    mass = 0;

    /**
     * The Destiny ball's agility (Ball::mAgility, Ball.h:127, default 1 at Ball.cpp:76),
     * applied through SetBallAgility while a ball is attached (SetBall). Carbon's setter
     * ignores a value of 0 or below (Ballpark.cpp:4940-4956), leaving the ball's agility as
     * it is. Alignment follows from mass * agility in Destiny; turning (rotAgility, maxAngVel)
     * keeps Destiny's defaults.
     * @type {number}
     */
    @type.float32
    @meta.ui({
      min: 0
    })
    agility = 1;

    /**
     * Kill marks, written to EveShip2.displayKillCounterValue regardless of decal content.
     * @type {number}
     */
    @type.uint32
    @meta.ui({
      min: 0,
      max: 999
    })
    killCount = 0;

    /**
     * EveBoosterSet2.alwaysOn; switching it also switches physicsUpdate (Graphene).
     * Tny starts with boosters lit; Carbon defaults this member to false.
     * @type {boolean|null}
     */
    @type.boolean
    alwaysOn = true;

    /**
     * EveBoosterSet2.alwaysOnIntensity.
     * @type {number|null}
     */
    @type.float32
    @meta.ui({
      min: 0,
      max: 2
    })
    alwaysOnIntensity = 1;

    /**
     * EveBoosterSet2.warpIntensity.
     * @type {number|null}
     */
    @type.float32
    @meta.ui({
      min: 0
    })
    warpIntensity = 0;

    /**
     * EveBoosterSet2.staticTrailLength, on sets with trails.
     * @type {number|null}
     */
    @type.float32
    @meta.ui({
      min: 0
    })
    staticTrailLength = 0;

    /**
     * The ship's Destiny client ball (server/destiny CjsDestinyClientBall), or
     * null. The application owns the park; the runtime never imports Destiny.
     * @type {object|null}
     */
    _ball = null;

    /**
     * Finds the ship's own facts after the space object's.
     * @param {string|null} dna SOF DNA, or null when unknown.
     * @param {object|null} [record=null] The API service's record for it, or null.
     * @adapted Tny exposes native kill count without content-dependent UI state rows.
     */
    _Discover(dna, record)
    {
        super._Discover(dna, record);
        const ship = this.wrapped;
        const take = (member, value) =>
        {
            this._supported.add(member);
            this[member] = value;
        };

        if (this._ball) take("speed", Math.sqrt(this._ball.vx * this._ball.vx + this._ball.vy * this._ball.vy + this._ball.vz * this._ball.vz));
        take("maxSpeed", ship.maxSpeed);
        // The caller's ship data, not the object's, so unlike age and shield they are not reset here.
        this._supported.add("mass");
        this._supported.add("agility");
        take("killCount", ship.displayKillCounterValue);
        if (ship.boosters)
        {
            for (const member of BOOSTER_MEMBERS)
                if (member !== "staticTrailLength" || ship.boosters.trails) take(member, ship.boosters[member]);
        }
    }

    /**
     * Adds the skin the ship wears when the API service's record names one: its ID and name from the record, its
     * material from the DNA it was built from (`_SkinMaterial`).
     * @param {string|null} dna SOF DNA, or null when unknown.
     * @param {object|null} [record=null] The API service's record for it, or null.
     * @returns {TnyShipIdentity}
     * @adapted Tny ship identity carries the skin only ships have.
     */
    _Identity(dna, record = null)
    {
        const identity = super._Identity(dna, record);
        if (record === null || record.skinID === null) return identity;
        const skin = new TnySkinIdentity();
        skin.skinID = record.skinID;
        skin.name = record.skinName;
        skin.material = TnyShip._SkinMaterial(dna);
        identity.skin = skin;
        return identity;
    }

    /**
     * The material a skin applies, as the DNA names it: the arguments of its `material?` clause, joined as the
     * DNA writes them, through the SOF's own parser. Empty
     * when the DNA has no such clause.
     * @param {string} dna SOF DNA.
     * @returns {string}
     */
    static _SkinMaterial(dna)
    {
        return (EveSOFDNA.parse(dna).commands.get("material") ?? []).join(";");
    }

    /**
     * Pushes the ship's own members, else the space object's.
     * @param {string} name Member or registration name.
     * @adapted Tny killCount writes the native displayKillCounterValue; UI state rows are absent.
     */
    _Push(name)
    {
        const ship = this.wrapped;
        switch (name)
        {
            case "speed": this._SetSpeed(this.speed); return;
            case "maxSpeed":
                this._Bind(ship, "maxSpeed").SetValue(this.maxSpeed);
                if (ship.boosters) this._Bind(ship.boosters, "maxVel").SetValue(this.maxSpeed);
                if (this._ball) this._ball.mPark.SetMaxSpeed(this._ball.mId, this.maxSpeed);
                return;
            case "mass":
                if (this._ball) this._ball.mPark.SetBallMass(this._ball.mId, this.mass);
                return;
            case "agility":
                if (this._ball) this._ball.mPark.SetBallAgility(this._ball.mId, this.agility);
                return;
            case "killCount": this._Bind(ship, "displayKillCounterValue").SetValue(Math.round(this.killCount)); return;
            case "alwaysOn":
                // alwaysOn skips Carbon's 200 m trail minimum (EveBoosterSet2.cpp:383-387); off physics,
                // staticTrailLength sets the trail (Graphene TrinityBoosterParameters).
                this._Bind(ship.boosters, "alwaysOn").SetValue(this.alwaysOn);
                this._Bind(ship.boosters, "physicsUpdate").SetValue(!this.alwaysOn);
                return;
            case "alwaysOnIntensity": case "warpIntensity": case "staticTrailLength":
                this._Bind(ship.boosters, name).SetValue(this[name]);
                return;
            default: super._Push(name);
        }
    }

    /**
     * Attaches the ship's Destiny client ball, or detaches it with null. The
     * ball becomes the ship's translation and rotation curve, as Carbon's
     * client binds a ship to its ball, so the ship moves and turns on the
     * scene clock through the ball's own *_Ticks methods, and the ball takes the
     * ship's mass and agility. `speed` is supported only while a ball is
     * attached, so the type info changes.
     *
     * @param {object|null} ball A CjsDestinyClientBall in a park the application pumps, or null.
     */
    SetBall(ball)
    {
        const ship = this.wrapped;
        this._ball = ball;
        ship.translationCurve = ball;
        ship.rotationCurve = ball;
        if (ball)
        {
            this._supported.add("speed");
            this.speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
            if (!(ship.maxSpeed > 0))
            {
                this.maxSpeed = ball.maxVelocity > 0 ? ball.maxVelocity : 250;
                this.OnModified("maxSpeed");
            }
            else ball.mPark.SetMaxSpeed(ball.mId, ship.maxSpeed);
            ball.mPark.SetBallMass(ball.mId, this.mass);
            ball.mPark.SetBallAgility(ball.mId, this.agility);
        }
        else
        {
            this._supported.delete("speed");
            this.speed = 0;
        }
        if (this._onTypeInfoModified) this._onTypeInfoModified();
    }

    /**
     * Drives the ball: heads along the ship's heading at a throttle of
     * speed / maxSpeed (Destiny's GotoDirection and SetSpeedFraction, which
     * clamps to [0, 1]).
     * @param {number} speed Requested speed in metres per second.
     */
    _SetSpeed(speed)
    {
        const ball = this._ball, park = ball.mPark;
        if (speed > 0)
        {
            // The heading: the ship's local +Z in world space.
            const { vec3_0 } = TnyShip.scratch;
            const heading = vec3.transformQuat(vec3_0, [ 0, 0, 1 ], this.wrapped.worldRotation);
            park.GotoDirection(ball.mId, heading[0], heading[1], heading[2]);
        }
        park.SetSpeedFraction(ball.mId, this.maxSpeed > 0 ? speed / this.maxSpeed : 0);
    }

    /**
     * Adds the capabilities a ship may have.
     * @returns {string[]}
     * @adapted Tny kill marks are available regardless of decal content.
     */
    _Interfaces()
    {
        const names = super._Interfaces();
        if (this.alwaysOn !== null) names.push("boosters");
        names.push("killmarks");
        return names;
    }

    /**
     * Native class accepted by this wrapper.
     * @type {Function}
     */
    static wrappedClass = EveShip2;

    /**
     * Reusable synchronous math scratch; callers must not retain its values.
     * @type {object}
     */
    static scratch = { vec3_0: vec3.create() };

    /**
     * Identity class populated by this wrapper.
     * @type {Function}
     */
    static identityClass = TnyShipIdentity;

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnyShip";

}
