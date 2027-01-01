// English for a business's own Arabic wording, or null when there is none to show.
const { inEnglish } = require("./names");

const english = (text) => {
  const found = inEnglish(text);
  return found && found !== text ? found : null;
};

module.exports = { english };
