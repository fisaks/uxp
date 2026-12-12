const { createAppConfig } = require("../../webpack.app.config.cjs");

module.exports = createAppConfig({
    dir: __dirname,
    id: "uhn",
    name: "uhn",
    pages: ["index", "health", "system"],
    aliasAjv: true,
    copyStatic: false,
});
