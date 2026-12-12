const { createProductionConfig } = require("../../webpack.app.config.cjs");

module.exports = createProductionConfig({
    baseConfig: require("./webpack.config.cjs"),
    dir: __dirname,
    name: "uxp-demo",
});
