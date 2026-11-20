// Source: resources/include/Enums.h:235-249
import { type, meta } from "#schema";

/**
 * `CarbonResources::Version` - a plain major.minor.patch triple, the public
 * form of a document version. VersionInternal is constructed from one, as
 * Carbon converts implicitly.
 *
 * @carbon
 */
export class Version
{
    /**
     * Carbon leaves it unset (`resources/include/Enums.h:246`).
     *
     * @carbon
     */
    major = 0;

    /**
     * Carbon leaves it unset (`resources/include/Enums.h:247`).
     *
     * @carbon
     */
    minor = 0;

    /**
     * Carbon leaves it unset (`resources/include/Enums.h:248`).
     *
     * @carbon
     */
    patch = 0;

    /**
     * @param {number} [major=0] Major version.
     * @param {number} [minor=0] Minor version.
     * @param {number} [patch=0] Patch version.
     */
    constructor(major = 0, minor = 0, patch = 0)
    {
        this.major = major;
        this.minor = minor;
        this.patch = patch;
    }
}

meta.decorateField(Version, "major", type.uint32);
meta.decorateField(Version, "minor", type.uint32);
meta.decorateField(Version, "patch", type.uint32);
meta.define("Version")(Version);
