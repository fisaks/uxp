const { createAppConfig } = require("../../webpack.app.config.cjs");

module.exports = createAppConfig({
    dir: __dirname,
    id: "pic",
    name: "uxp-pic",
    pages: ["index"],
    aliasAjv: false,
    copyStatic: false,
});
