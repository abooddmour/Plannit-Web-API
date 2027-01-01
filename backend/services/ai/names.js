// The vendors wrote their services, units, areas and "what the price covers" in Arabic.
// This is the English for each of those strings. A string with no entry stays as written.
const NAMES = require("../../data/names-en.json");

const inEnglish = (text) => (typeof text === "string" && NAMES[text.trim()]) || text;

module.exports = { inEnglish };
