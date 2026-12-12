const { createDevServerConfig } = require("../../webpack.app.config.cjs");

module.exports = createDevServerConfig({
    baseConfig: require("./webpack.config.cjs"),
    dir: __dirname,
    id: "h2c",
    port: 3010,
    serveStatic: true,
});
