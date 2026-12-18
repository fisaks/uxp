const { createAppConfig } = require("../../webpack.app.config.cjs");

module.exports = createAppConfig({
    dir: __dirname,
    id: "pic",
    name: "uxp-pic",
    pages: ["index", "health"],
    aliasAjv: false,
    copyStatic: false,
});
