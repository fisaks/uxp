const { createAppConfig } = require("../../webpack.app.config.cjs");

module.exports = createAppConfig({
    dir: __dirname,
    id: "demo",
    name: "uxp-demo",
    pages: ["index", "view"],
    aliasAjv: true,
    copyStatic: true,
});
