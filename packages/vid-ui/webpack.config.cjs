const { createAppConfig } = require("../../webpack.app.config.cjs");

module.exports = createAppConfig({
    dir: __dirname,
    id: "vid",
    name: "uxp-vid",
    pages: ["index", "system", "settings", "health"],
    aliasAjv: false,
    copyStatic: false,
});
