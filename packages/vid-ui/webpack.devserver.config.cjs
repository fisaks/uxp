const { createDevServerConfig } = require("../../webpack.app.config.cjs");

module.exports = createDevServerConfig({
    baseConfig: require("./webpack.config.cjs"),
    dir: __dirname,
    id: "vid",
    port: 3050,
    cancelProxyOnClose: true,
});
