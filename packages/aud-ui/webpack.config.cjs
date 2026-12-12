const { createAppConfig } = require("../../webpack.app.config.cjs");

module.exports = createAppConfig({
    dir: __dirname,
    id: "aud",
    name: "uxp-aud",
    pages: ["index", "health", "system"],
    aliasAjv: false,
    copyStatic: false,
});
