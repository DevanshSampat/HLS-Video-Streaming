const fs = require('fs');
const path = require('path');
const { default: axios } = require("axios");
const { ReleaseName } = require('./releaseName');
const llm = require("./llm.js");
if (!fs.existsSync(path.join(__dirname, "synopsis"))) {
    fs.mkdirSync(path.join(__dirname, "synopsis"))
}

const getSynopsisForSeries = async (seriesName, season, episode) => {
    return await llm.askWeb(`${seriesName} season ${season} episode ${episode} short synopsis, do a web search and only return the synopsis, just the synopsis with names of the star cast in it, short and crisp, just one or a few sentences of synopsis in a plain string`, {
        queries: [`${seriesName} season ${season} episode ${episode} plot`, `${seriesName} S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")} cast`]
    })
}

const getSynopsisForMovie = async (movie, releaseYear) => {
    return await llm.askWeb(`${movie} (${releaseYear}) short synopsis, do a web search and only return the synopsis with the names of the star cast, just the synopsis, short and crisp, just one or a few sentences of synopsis in a plain string`, {
        queries: [`${movie} ${releaseYear} plot cast`, `${movie} ${releaseYear}`]
    })
}

const prepareSynopsisForLibrary = async () => {
    const videosIndex = JSON.parse(fs.readFileSync(path.join(__dirname, "videos_index.json")));
    for (const key of Object.keys(videosIndex)) {
        const releaseName = ReleaseName.parse(path.basename(videosIndex[key]));
        if (fs.existsSync(path.join(__dirname, "synopsis", `${key}.txt`))) continue;
        if (releaseName.season && releaseName.episode) {
            axios.post("http://localhost:9090", { message: `Preparing synopsis for ${releaseName.name} season ${releaseName.season} episode ${releaseName.episode}` }).catch(() => { });
            console.log(`${releaseName.name}: S${releaseName.season}E${releaseName.episode}`);
            const synopsis = await getSynopsisForSeries(releaseName.name, releaseName.season, releaseName.episode);
            fs.writeFileSync(path.join(__dirname, "synopsis", `${key}.txt`), synopsis);
            axios.post(`http://localhost:9000/synopsis/${key}`, { synopsis }).catch(() => { });
        } else if (releaseName.year) {
            axios.post("http://localhost:9090", { message: `Preparing synopsis for ${releaseName.name} (${releaseName.year})` }).catch(() => { });
            console.log(releaseName.name);
            const synopsis = await getSynopsisForMovie(releaseName.name, releaseName.year);
            fs.writeFileSync(path.join(__dirname, "synopsis", `${key}.txt`), synopsis);
            axios.post(`http://localhost:9000/synopsis/${key}`, { synopsis }).catch(() => { });
        }
    }

}

if (fs.existsSync(path.join(__dirname, "videos_index.json"))) {
    prepareSynopsisForLibrary();
}
