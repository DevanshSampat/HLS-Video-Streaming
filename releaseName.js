/**
 * A video title split into something readable.
 * "Chumbak.S01E05.1080p.NF.WEB-DL.Hindi-Tamil-Telugu.DDPA5.1.ESub.x264-XYZ.mkv" becomes
 * name = "Chumbak", season = 1, episode = 5, languages = [Hindi, Tamil, Telugu],
 * tags = [1080p, Netflix, WEB-DL, DDP 5.1, Subtitles, x264].
 * "Person of Interest S01e09 Get Carter.mkv" (spaces) becomes name = "Person of Interest",
 * season = 1, episode = 9, episodeTitle = "Get Carter".
 */

const EXTENSION = /\.(mkv|mp4|avi|mov|webm|m4v|ts)$/i;
const SEASON_EPISODE = /^S(\d{1,2})E(\d{1,3})$/i;
const SEASON_ONLY = /^S(\d{1,2})$/i;
const YEAR = /^(19|20)\d{2}$/;
const RESOLUTION = /^(\d{3,4}p|4K|UHD)$/i;
const AUDIO = /^(DDPA?|DD|EAC3|AC3|AAC|DTS|TrueHD|Atmos)(\d)?$/i;
const CODEC = /^(x264|x265|h\.?264|h\.?265|HEVC|AVC|AV1|VP9)$/i;
const SINGLE_DIGIT = /^\d$/;

const SOURCES = new Map([
  ["web-dl", "WEB-DL"], ["webdl", "WEB-DL"], ["webrip", "WEBRip"], ["bluray", "BluRay"], ["brrip", "BluRay"],
  ["hdrip", "HDRip"], ["hdtv", "HDTV"], ["dvdrip", "DVDRip"], ["hdr", "HDR"], ["dv", "Dolby Vision"],
]);
const SERVICES = new Map([
  ["nf", "Netflix"], ["amzn", "Prime Video"], ["dsnp", "Disney+"], ["hs", "Hotstar"], ["hulu", "Hulu"],
  ["atvp", "Apple TV+"], ["zee5", "ZEE5"], ["sony", "SonyLIV"], ["jc", "JioCinema"],
]);
const LANGUAGES = new Set([
  "hindi", "english", "tamil", "telugu", "malayalam", "kannada", "bengali", "marathi", "gujarati",
  "punjabi", "urdu", "japanese", "korean", "spanish", "french", "german",
]);

/** Equivalent of Kotlin's trim(' ', '-', '–'). */
const trimSeparators = (s) => s.replace(/^[ \-–]+|[ \-–]+$/g, "");
/** Equivalent of Kotlin's distinct() (keeps first-seen order). */
const distinct = (arr) => [...new Set(arr)];
/** Equivalent of Kotlin's substringBefore('-'). */
const substringBefore = (s, ch) => {
  const idx = s.indexOf(ch);
  return idx === -1 ? s : s.slice(0, idx);
};
const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

class ReleaseName {
  constructor({
    name,
    season = null,
    episode = null,
    /** Text after the season/episode marker, e.g. "Get Carter". */
    episodeTitle = null,
    year = null,
    languages = [],
    tags = [],
  }) {
    this.name = name;
    this.season = season;
    this.episode = episode;
    this.episodeTitle = episodeTitle;
    this.year = year;
    this.languages = languages;
    this.tags = tags;
  }

  /** "S1 · E5", "Season 2", or null. */
  get episodeLabel() {
    if (this.season !== null && this.episode !== null) return `S${this.season} · E${this.episode}`;
    if (this.season !== null) return `Season ${this.season}`;
    if (this.episode !== null) return `Episode ${this.episode}`;
    return null;
  }

  /** True when the raw title was a file/release name and parsing found something useful. */
  get isParsed() {
    return (
      this.episodeLabel !== null ||
      this.episodeTitle !== null ||
      this.year !== null ||
      this.tags.length > 0 ||
      this.languages.length > 0
    );
  }

  /**
   * Splits on dots first ("Show.S01E05.1080p…"); if that finds nothing, splits on spaces
   * ("Show S01e09 Episode Name.mkv"). Titles with neither pattern are returned unchanged.
   */
  static parse(raw) {
    const title = raw.trim().replace(EXTENSION, "").trim();
    if (title === "") return new ReleaseName({ name: raw.trim() });

    const byDots = title.split(/[._]/).filter((t) => t.trim() !== "");
    if (byDots.length > 1) {
      const parsed = ReleaseName.#parseTokens(byDots);
      if (parsed) return parsed;
    }

    const bySpaces = title.split(/\s+/).filter((t) => t.trim() !== "");
    if (bySpaces.length > 1) {
      const parsed = ReleaseName.#parseTokens(bySpaces);
      if (parsed) return parsed;
    }

    return new ReleaseName({ name: title });
  }

  /** Returns null when the tokens contain nothing recognisable (so the caller can try another split). */
  static #parseTokens(tokens) {
    const nameParts = [];
    const episodeParts = [];
    let season = null;
    let episode = null;
    let year = null;
    const languages = [];
    const tags = [];
    // 0 = reading the show/movie name, 1 = reading the episode title (right after SxxEyy), 2 = tags only.
    let phase = 0;

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      // "x264-GROUP" → look at "x264" only.
      const beforeDash = substringBefore(token, "-");
      const core = CODEC.test(beforeDash) ? beforeDash : token;
      const lower = core.toLowerCase();
      const dashParts = token.split("-");
      const langs = dashParts.filter((p) => LANGUAGES.has(p.toLowerCase()));
      const hasName = nameParts.length > 0;

      let m;
      if ((m = token.match(SEASON_EPISODE))) {
        season = parseInt(m[1], 10);
        episode = parseInt(m[2], 10);
        phase = 1;
      } else if (hasName && (m = token.match(SEASON_ONLY))) {
        season = parseInt(m[1], 10);
        phase = 1;
      } else if (YEAR.test(token) && hasName && phase === 0) {
        year = token;
        phase = 2;
      } else if (RESOLUTION.test(token)) {
        tags.push(token.toLowerCase().replace("4k", "4K"));
        phase = 2;
      } else if (SOURCES.has(lower)) {
        tags.push(SOURCES.get(lower));
        phase = 2;
      } else if (SERVICES.has(lower) && hasName && phase !== 1) {
        tags.push(SERVICES.get(lower));
        phase = 2;
      } else if (langs.length > 0 && langs.length === dashParts.length && phase !== 0) {
        languages.push(...langs.map((l) => capitalize(l.toLowerCase())));
        phase = 2;
      } else if (hasName && (m = token.match(AUDIO))) {
        // "DDPA5" + "1" was "DDPA5.1" before splitting on dots.
        const upper = m[1].toUpperCase();
        const base = upper.startsWith("DDP") ? "DDP" : upper;
        const channels = m[2] ?? "";
        const next = tokens[i + 1];
        if (channels !== "" && next !== undefined && SINGLE_DIGIT.test(next)) {
          i++;
          tags.push(`${base} ${channels}.${tokens[i]}`);
        } else {
          tags.push(base);
        }
        phase = 2;
      } else if (lower === "esub" || lower === "esubs" || lower === "subs") {
        tags.push("Subtitles");
        phase = 2;
      } else if (CODEC.test(core) && hasName) {
        const c = core.toLowerCase();
        tags.push(c === "hevc" ? "HEVC" : c);
        phase = 2;
      } else if (phase === 0) {
        nameParts.push(token);
      } else if (phase === 1) {
        episodeParts.push(token);
      }
    }

    const found =
      season !== null || episode !== null || year !== null || tags.length > 0 || languages.length > 0;
    if (!found || nameParts.length === 0) return null;

    const episodeTitle = trimSeparators(episodeParts.join(" "));
    return new ReleaseName({
      name: trimSeparators(nameParts.join(" ")),
      season,
      episode,
      episodeTitle: episodeTitle.trim() === "" ? null : episodeTitle,
      year,
      languages: distinct(languages),
      tags: distinct(tags),
    });
  }
}

// module.exports = { ReleaseName };
export { ReleaseName };