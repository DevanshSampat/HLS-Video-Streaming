const fs = require('fs');
const path = require('path');
const { default: axios } = require("axios");
const { ReleaseName } = require('./releaseName');
const llm = require("./llm.js");
if (!fs.existsSync(path.join(__dirname, "synopsis"))) {
    fs.mkdirSync(path.join(__dirname, "synopsis"))
}

// Answers that admit the plot wasn't found: not saved, so the next run tries again
const NOT_FOUND = /\b(no (specific |short |detailed )?(synopsis|plot|summary)|not (yet )?(available|published|found)|(could not|couldn't|unable to) find|do(es)? not (contain|include|mention|provide)|search results (only|don't|do not))\b/i;

// The web answer often opens with "In Season 2 Episode 3 of X, ..." or names the cast in a trailing "The episode
// stars ..." sentence. Rewrite it (same chat server, web off) into a plain synopsis that works the cast into the plot.
const cleanSynopsis = async (raw, title) => {
    const text = (await llm.askWeb(
        `Rewrite this into a short synopsis of 1-3 sentences for a streaming app.\n` +
        `Rules:\n` +
        `- Start directly with the story. Do not mention the title "${title}", the season, episode number, year, or words like "in this episode".\n` +
        `- Keep the actors' names only if the text says which character they play: put them in brackets after that character, e.g. "<Character> (<Actor>)". Never guess an actor for a character, and never use the same actor for two characters.\n` +
        `- Do not add facts or names that are not in the text. No quotes, markdown or preamble: reply with the synopsis only.\n\n` +
        `Text:\n${raw}`,
        { web: "off" }
    )).trim().replace(/^["'“]+|["'”]+$/g, "").trim();
    return dropUnknownActors(text, raw) || raw;
}

// Remove "(Actor)" brackets whose name isn't in the source answer, or that repeat an actor already credited
const dropUnknownActors = (text, raw) => {
    const source = raw.toLowerCase();
    const seen = new Set();
    return text.replace(/\s*\(([^()]+)\)/g, (match, name) => {
        const key = name.trim().toLowerCase();
        if (!source.includes(key) || seen.has(key)) return "";
        seen.add(key);
        return match;
    });
}

const getSynopsis = async (prompt, title) => {
    // same request the web UI makes: no fixed queries, the server plans its own searches
    const raw = await llm.askWeb(prompt);
    if (!raw || NOT_FOUND.test(raw)) {
        console.log(`  no synopsis found: ${raw}`);
        return null;
    }
    return await cleanSynopsis(raw, title);
}

const getSynopsisForSeries = (seriesName, season, episode) =>
    getSynopsis(`What happens in ${seriesName} season ${season} episode ${episode}? Give a short synopsis and the main cast.`, seriesName);

const getSynopsisForMovie = (movie, releaseYear) =>
    getSynopsis(`What is the plot of the ${releaseYear} film ${movie}? Give a short synopsis and the main cast.`, movie);

const prepareSynopsisForLibrary = async () => {
    const videosIndex = JSON.parse(fs.readFileSync(path.join(__dirname, "videos_index.json")));
    for (const key of Object.keys(videosIndex)) {
        const releaseName = ReleaseName.parse(path.basename(videosIndex[key]));
        if (fs.existsSync(path.join(__dirname, "synopsis", `${key}.txt`))) continue;
        if (releaseName.season && releaseName.episode) {
            axios.post("http://localhost:9090", { message: `Preparing synopsis for ${releaseName.name} season ${releaseName.season} episode ${releaseName.episode}` }).catch(() => { });
            console.log(`${releaseName.name}: S${releaseName.season}E${releaseName.episode}`);
            const synopsis = await getSynopsisForSeries(releaseName.name, releaseName.season, releaseName.episode);
            if (!synopsis) continue;
            fs.writeFileSync(path.join(__dirname, "synopsis", `${key}.txt`), synopsis);
            axios.post(`http://localhost:9000/synopsis/${key}`, { synopsis }).catch(() => { });
        } else if (releaseName.year) {
            axios.post("http://localhost:9090", { message: `Preparing synopsis for ${releaseName.name} (${releaseName.year})` }).catch(() => { });
            console.log(releaseName.name);
            const synopsis = await getSynopsisForMovie(releaseName.name, releaseName.year);
            if (!synopsis) continue;
            fs.writeFileSync(path.join(__dirname, "synopsis", `${key}.txt`), synopsis);
            axios.post(`http://localhost:9000/synopsis/${key}`, { synopsis }).catch(() => { });
        }
    }

}

if (fs.existsSync(path.join(__dirname, "videos_index.json"))) {
    prepareSynopsisForLibrary();
}
