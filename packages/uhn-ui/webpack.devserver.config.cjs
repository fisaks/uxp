const { createDevServerConfig } = require("../../webpack.app.config.cjs");

module.exports = createDevServerConfig({
    baseConfig: require("./webpack.config.cjs"),
    dir: __dirname,
    id: "uhn",
    port: 3030,
    serveStatic: true,
});
