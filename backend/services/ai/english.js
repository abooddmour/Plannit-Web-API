// English for the businesses' own Arabic wording (price rows, units, what a price covers).
// data/names-en.json maps the exact Arabic string to English; without it the Arabic is shown.
const flat = {};
const take = (node) => {
  for (const [key, value] of Object.entries(node || {})) {
    if (typeof value === "string") flat[key] = value;
    else take(value);
  }
};
try {
  take(require("../../data/names-en.json"));
} catch {
  // not shipped yet
}

const english = (text) => (text ? flat[text] || null : null);

module.exports = { english };
