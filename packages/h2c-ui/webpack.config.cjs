const { createAppConfig } = require("../../webpack.app.config.cjs");

module.exports = createAppConfig({
    dir: __dirname,
    id: "h2c",
    name: "h2c",
    pages: ["index"],
    aliasAjv: true,
    copyStatic: false,
});
