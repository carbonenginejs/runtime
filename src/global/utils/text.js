export { decodeUtf8, encodeUtf8, parseUint64Prefix } from "#resource/format/text";

/**
 * Parses comma-separated name/number pairs ("xs = 1, s = 2") into choices.
 *
 * @param {string} text The authored list.
 * @returns {{name: string, value: number}[]} The choices, in order.
 */
export function parseEnumValues(text)
{
    // Carbon documents "value=name" pairs (Tr2ControllerFloatVariable_Blue.cpp:31) and never
    // parses them; content writes both orders ("0=default", "AmarrBase = 1"): the number is the value.
    return String(text).split(",").map(entry => entry.split("=").map(part => part.trim()))
        .filter(parts => parts.length === 2 && parts[0] && parts[1])
        .map(([ left, right ]) => isEnumNumber(left) && !isEnumNumber(right) ? { name: right, value: Number(left) } : { name: left, value: Number(right) });
}

/**
 * Whether a string is a number.
 * @param {string} text Text to parse.
 * @returns {boolean}
 */
function isEnumNumber(text)
{
    return text !== "" && Number.isFinite(Number(text));
}

/**
 * Whether a name lacks the leading underscore used to mark private content.
 * @param {string} name The name to inspect.
 * @returns {boolean} Whether the name is public.
 */
export function isPublicName(name)
{
    return !String(name).startsWith("_");
}
