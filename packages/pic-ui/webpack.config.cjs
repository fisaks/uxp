const { createAppConfig } = require("../../webpack.app.config.cjs");

module.exports = createAppConfig({
    dir: __dirname,
    id: "pic",
    name: "uxp-pic",
    pages: ["index", "admin", "health"],
    aliasAjv: false,
    copyStatic: false,
});
