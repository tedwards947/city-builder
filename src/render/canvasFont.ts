// Canvas text and Chinese / Japanese (ENGINEER 2's i18n plumbing, #683). A canvas has no CSS cascade, so every
// ctx.font names its own families; this tail goes at the end of each, after the family it already uses, so Latin
// text keeps its look and the browser falls back glyph by glyph to a CJK font that has the character.

/** The end of every canvas font stack: CJK fonts on macOS, Linux and Windows, then the generic sans. */
export const CJK_SANS = '"PingFang SC", "Hiragino Sans", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
