const { createDevServerConfig } = require("../../webpack.app.config.cjs");

module.exports = createDevServerConfig({
    baseConfig: require("./webpack.config.cjs"),
    dir: __dirname,
    id: "demo",
    port: 3020,
    watch: [],
    serveStatic: true,
});
