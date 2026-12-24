import { CjsAvatarNextPartDataList } from "./CjsAvatarNextPartDataList.js";
import "./CjsAvatarNextFoundationPartItem.js";
import { meta, type } from "#schema";
import { CjsAvatarNextPartDataArchetype } from "./CjsAvatarNextPartDataArchetype.js";
import { CjsAvatarNextPartDataSkin } from "./CjsAvatarNextPartDataSkin.js";
import { CjsAvatarNextPartDataEyes } from "./CjsAvatarNextPartDataEyes.js";
import { CjsAvatarNextPartDataEyebrows } from "./CjsAvatarNextPartDataEyebrows.js";
import { CjsAvatarNextPartDataBlush } from "./CjsAvatarNextPartDataBlush.js";
import { CjsAvatarNextPartDataFreckles } from "./CjsAvatarNextPartDataFreckles.js";
import { CjsAvatarNextPartDataAging } from "./CjsAvatarNextPartDataAging.js";
import { CjsAvatarNextPartDataScarring } from "./CjsAvatarNextPartDataScarring.js";
import { CjsAvatarNextPartDataScars } from "./CjsAvatarNextPartDataScars.js";
import { CjsAvatarNextPartDataTattoo } from "./CjsAvatarNextPartDataTattoo.js";
import { CjsAvatarNextPartDataAugmentations } from "./CjsAvatarNextPartDataAugmentations.js";
import { CjsAvatarNextPartDataBodyAugmentation } from "./CjsAvatarNextPartDataBodyAugmentation.js";
import { CjsAvatarNextPartDataArmLeft } from "./CjsAvatarNextPartDataArmLeft.js";
import { CjsAvatarNextPartDataArmRight } from "./CjsAvatarNextPartDataArmRight.js";
import { CjsAvatarNextPartDataEyeshadow } from "./CjsAvatarNextPartDataEyeshadow.js";
import { CjsAvatarNextPartDataEyeliner } from "./CjsAvatarNextPartDataEyeliner.js";
import { CjsAvatarNextPartDataLipstick } from "./CjsAvatarNextPartDataLipstick.js";
import { CjsAvatarNextPartDataBottomUnderwear } from "./CjsAvatarNextPartDataBottomUnderwear.js";
import { CjsAvatarNextPartDataTopUnderwear } from "./CjsAvatarNextPartDataTopUnderwear.js";
import { CjsAvatarNextPartDataBottomMiddle } from "./CjsAvatarNextPartDataBottomMiddle.js";
import { CjsAvatarNextPartDataTopMiddle } from "./CjsAvatarNextPartDataTopMiddle.js";
import { CjsAvatarNextPartDataBottomOuter } from "./CjsAvatarNextPartDataBottomOuter.js";
import { CjsAvatarNextPartDataFeet } from "./CjsAvatarNextPartDataFeet.js";
import { CjsAvatarNextPartDataTopOuter } from "./CjsAvatarNextPartDataTopOuter.js";
import { CjsAvatarNextPartDataOuter } from "./CjsAvatarNextPartDataOuter.js";
import { CjsAvatarNextPartDataHair } from "./CjsAvatarNextPartDataHair.js";
import { CjsAvatarNextPartDataBeard } from "./CjsAvatarNextPartDataBeard.js";
import { CjsAvatarNextPartDataGlasses } from "./CjsAvatarNextPartDataGlasses.js";
import { CjsAvatarNextPartDataEarsLow } from "./CjsAvatarNextPartDataEarsLow.js";
import { CjsAvatarNextPartDataEarsHigh } from "./CjsAvatarNextPartDataEarsHigh.js";
import { CjsAvatarNextPartDataEars } from "./CjsAvatarNextPartDataEars.js";
import { CjsAvatarNextPartDataNose } from "./CjsAvatarNextPartDataNose.js";
import { CjsAvatarNextPartDataLips } from "./CjsAvatarNextPartDataLips.js";
import { CjsAvatarNextPartDataChin } from "./CjsAvatarNextPartDataChin.js";
import { CjsAvatarNextPartDataBrow } from "./CjsAvatarNextPartDataBrow.js";
import { CjsAvatarNextPartDataMask } from "./CjsAvatarNextPartDataMask.js";
import { CjsAvatarNextPartDataEyelashes } from "./CjsAvatarNextPartDataEyelashes.js";
import { CjsAvatarNextPartDataFoundationSex } from "./CjsAvatarNextPartDataFoundationSex.js";
import "./CjsAvatarNextPartDataColor.js";
import "./CjsAvatarNextPartDataPattern.js";

/** One paper doll sex: its configuration, part sets and supporting content. */
@meta.define({
    name: "CjsAvatarNextLibrarySex",
    members: [
        [ meta.ATTR, "archetype", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "skin", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyebrows", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "blush", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "freckles", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "aging", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "scarring", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "scars", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "tattoo", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "augmentations", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyAugmentation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "armLeft", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "armRight", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyeshadow", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyeliner", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "lipstick", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bottomUnderwear", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "topUnderwear", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bottomMiddle", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "topMiddle", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bottomOuter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "feet", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "topOuter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "outer", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "hair", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "beard", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "glasses", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "earsLow", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "earsHigh", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "ears", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "nose", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "lips", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "chin", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "brow", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "mask", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "eyelashes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "foundation", meta.READ ],
        [ meta.ATTR, "parts", meta.READ | meta.PERSIST ]
    ]
})
export class CjsAvatarNextLibrarySex
{
    /** The archetype Set. */
    @type.object.embed("CjsAvatarNextPartDataArchetype")
    archetype = new CjsAvatarNextPartDataArchetype();

    /** The skin Set. */
    @type.object.embed("CjsAvatarNextPartDataSkin")
    skin = new CjsAvatarNextPartDataSkin();

    /** The eyes Set. */
    @type.object.embed("CjsAvatarNextPartDataEyes")
    eyes = new CjsAvatarNextPartDataEyes();

    /** The eyebrows Set. */
    @type.object.embed("CjsAvatarNextPartDataEyebrows")
    eyebrows = new CjsAvatarNextPartDataEyebrows();

    /** The blush Set. */
    @type.object.embed("CjsAvatarNextPartDataBlush")
    blush = new CjsAvatarNextPartDataBlush();

    /** The freckles Set. */
    @type.object.embed("CjsAvatarNextPartDataFreckles")
    freckles = new CjsAvatarNextPartDataFreckles();

    /** The aging Set. */
    @type.object.embed("CjsAvatarNextPartDataAging")
    aging = new CjsAvatarNextPartDataAging();

    /** The scarring Set. */
    @type.object.embed("CjsAvatarNextPartDataScarring")
    scarring = new CjsAvatarNextPartDataScarring();

    /** The scars Set. */
    @type.object.embed("CjsAvatarNextPartDataScars")
    scars = new CjsAvatarNextPartDataScars();

    /** The tattoo Set. */
    @type.object.embed("CjsAvatarNextPartDataTattoo")
    tattoo = new CjsAvatarNextPartDataTattoo();

    /** The augmentations Set. */
    @type.object.embed("CjsAvatarNextPartDataAugmentations")
    augmentations = new CjsAvatarNextPartDataAugmentations();

    /** The body augmentation Set. */
    @type.object.embed("CjsAvatarNextPartDataBodyAugmentation")
    bodyAugmentation = new CjsAvatarNextPartDataBodyAugmentation();

    /** The arm left Set. */
    @type.object.embed("CjsAvatarNextPartDataArmLeft")
    armLeft = new CjsAvatarNextPartDataArmLeft();

    /** The arm right Set. */
    @type.object.embed("CjsAvatarNextPartDataArmRight")
    armRight = new CjsAvatarNextPartDataArmRight();

    /** The eyeshadow Set. */
    @type.object.embed("CjsAvatarNextPartDataEyeshadow")
    eyeshadow = new CjsAvatarNextPartDataEyeshadow();

    /** The eyeliner Set. */
    @type.object.embed("CjsAvatarNextPartDataEyeliner")
    eyeliner = new CjsAvatarNextPartDataEyeliner();

    /** The lipstick Set. */
    @type.object.embed("CjsAvatarNextPartDataLipstick")
    lipstick = new CjsAvatarNextPartDataLipstick();

    /** The bottom underwear Set. */
    @type.object.embed("CjsAvatarNextPartDataBottomUnderwear")
    bottomUnderwear = new CjsAvatarNextPartDataBottomUnderwear();

    /** The top underwear Set. */
    @type.object.embed("CjsAvatarNextPartDataTopUnderwear")
    topUnderwear = new CjsAvatarNextPartDataTopUnderwear();

    /** The bottom middle Set. */
    @type.object.embed("CjsAvatarNextPartDataBottomMiddle")
    bottomMiddle = new CjsAvatarNextPartDataBottomMiddle();

    /** The top middle Set. */
    @type.object.embed("CjsAvatarNextPartDataTopMiddle")
    topMiddle = new CjsAvatarNextPartDataTopMiddle();

    /** The bottom outer Set. */
    @type.object.embed("CjsAvatarNextPartDataBottomOuter")
    bottomOuter = new CjsAvatarNextPartDataBottomOuter();

    /** The feet Set. */
    @type.object.embed("CjsAvatarNextPartDataFeet")
    feet = new CjsAvatarNextPartDataFeet();

    /** The top outer Set. */
    @type.object.embed("CjsAvatarNextPartDataTopOuter")
    topOuter = new CjsAvatarNextPartDataTopOuter();

    /** The outer Set. */
    @type.object.embed("CjsAvatarNextPartDataOuter")
    outer = new CjsAvatarNextPartDataOuter();

    /** The hair Set. */
    @type.object.embed("CjsAvatarNextPartDataHair")
    hair = new CjsAvatarNextPartDataHair();

    /** The beard Set. */
    @type.object.embed("CjsAvatarNextPartDataBeard")
    beard = new CjsAvatarNextPartDataBeard();

    /** The glasses Set. */
    @type.object.embed("CjsAvatarNextPartDataGlasses")
    glasses = new CjsAvatarNextPartDataGlasses();

    /** The ears low Set. */
    @type.object.embed("CjsAvatarNextPartDataEarsLow")
    earsLow = new CjsAvatarNextPartDataEarsLow();

    /** The ears high Set. */
    @type.object.embed("CjsAvatarNextPartDataEarsHigh")
    earsHigh = new CjsAvatarNextPartDataEarsHigh();

    /** The ears Set. */
    @type.object.embed("CjsAvatarNextPartDataEars")
    ears = new CjsAvatarNextPartDataEars();

    /** The nose Set. */
    @type.object.embed("CjsAvatarNextPartDataNose")
    nose = new CjsAvatarNextPartDataNose();

    /** The lips Set. */
    @type.object.embed("CjsAvatarNextPartDataLips")
    lips = new CjsAvatarNextPartDataLips();

    /** The chin Set. */
    @type.object.embed("CjsAvatarNextPartDataChin")
    chin = new CjsAvatarNextPartDataChin();

    /** The brow Set. */
    @type.object.embed("CjsAvatarNextPartDataBrow")
    brow = new CjsAvatarNextPartDataBrow();

    /** The mask Set. */
    @type.object.embed("CjsAvatarNextPartDataMask")
    mask = new CjsAvatarNextPartDataMask();

    /** The eyelashes Set. */
    @type.object.embed("CjsAvatarNextPartDataEyelashes")
    eyelashes = new CjsAvatarNextPartDataEyelashes();

    /** Configuration for this paper doll sex. */
    @type.object.embed("CjsAvatarNextPartDataFoundationSex")
    foundation = new CjsAvatarNextPartDataFoundationSex();

    /** Supporting source folders owned by this paper doll. */
    @type.object.embed("CjsAvatarNextPartDataList")
    parts = Object.assign(new CjsAvatarNextPartDataList(), { itemClass: "CjsAvatarNextFoundationPartItem" });
}
