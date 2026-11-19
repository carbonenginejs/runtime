// Incarna: retired from Carbon. Donor: trinity 71329945~1, Interior/Tr2InteriorFlareData.h and _Blue.cpp. See ../README.md.
import { exposure as be } from "#be";
import { CjsSchema, type } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { vec2 } from "#math/vec2";

/**
 * One image of an interior flare. Data only: nothing draws flares yet.
 *
 * Carbon removed the class in trinity 71329945 (2017-06-28).
 *
 * @adapted data only
 */
export class Tr2InteriorFlareData extends IRoot
{
  /** `m_positionWeight`: where this image sits on the line from the screen centre to the flare. */
  positionWeight = vec2.fromValues(1, 1);

  /** `m_size`: the size in post-projection space. */
  size = vec2.fromValues(.1, .1);

  /** `m_textureOffset`: the image's offset in the texture atlas. */
  textureOffset = vec2.create();

  /** `m_textureSize`: the image's size in the texture atlas. */
  textureSize = vec2.fromValues(1, 1);

  /** `m_rotation`: whether the billboard turns with screen position. */
  rotation = false;

  /** `m_directionalStretch`: the stretch by screen position. */
  directionalStretch = vec2.fromValues(1, 1);

  /** `m_edgeFadeDistance`: the fade-out distance at the screen's edges. */
  edgeFadeDistance = 1;

  /** `m_centerFadeMinRadius`: the inner radius of the fade at the screen's centre. */
  centerFadeMinRadius = 0;

  /** `m_centerFadeMaxRadius`: the outer radius of the fade at the screen's centre. */
  centerFadeMaxRadius = 0;
}

// Declared imperatively, so this module stays plain ESM that loads from source without a transform.
CjsSchema.decorateField(Tr2InteriorFlareData, "positionWeight", type.vec2);
CjsSchema.decorateField(Tr2InteriorFlareData, "size", type.vec2);
CjsSchema.decorateField(Tr2InteriorFlareData, "textureOffset", type.vec2);
CjsSchema.decorateField(Tr2InteriorFlareData, "textureSize", type.vec2);
CjsSchema.decorateField(Tr2InteriorFlareData, "rotation", type.boolean);
CjsSchema.decorateField(Tr2InteriorFlareData, "directionalStretch", type.vec2);
CjsSchema.decorateField(Tr2InteriorFlareData, "edgeFadeDistance", type.float32);
CjsSchema.decorateField(Tr2InteriorFlareData, "centerFadeMinRadius", type.float32);
CjsSchema.decorateField(Tr2InteriorFlareData, "centerFadeMaxRadius", type.float32);
be.define({
  name: "Tr2InteriorFlareData",
  members: [
    [ be.ATTR, "positionWeight", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "size", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "textureOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "textureSize", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "directionalStretch", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "edgeFadeDistance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "centerFadeMinRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "centerFadeMaxRadius", be.READWRITE | be.PERSIST ]
  ]
})(Tr2InteriorFlareData);
