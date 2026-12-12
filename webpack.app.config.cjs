// Webpack configs shared by the remote apps (aud-ui, vid-ui, uhn-ui, h2c-ui, demo-ui).
// Each app keeps its three small config files (webpack.config.cjs, webpack.devserver.config.cjs,
// webpack.production.config.cjs) and calls the matching function here with its own values.
// Loaders, externals and the style insert hook live in webpack.config.base.cjs.

const path = require("path");

// The webpack plugins are installed per app (pnpm), so load them from the app's folder.
const fromApp = (dir, module) => require(require.resolve(module, { paths: [dir] }));

// Development build. Sets META_TAG before the base config is loaded, the base config reads it.
//   dir:       the app's __dirname
//   id:        route and folder name, for example "aud" (public path is /aud/)
//   name:      name of the entry, the window library and the lazy chunks, also the META_TAG
//   pages:     html files to emit, for example ["index", "health", "system"]
//   aliasAjv:  resolve ajv and ajv-formats to this app's own copy (apps that use ajv v8)
//   copyStatic: copy the app's static folder to dist/static
const createAppConfig = ({ dir, id, name, pages, aliasAjv = false, copyStatic = false }) => {
    const { merge } = fromApp(dir, "webpack-merge");
    const HtmlWebpackPlugin = fromApp(dir, "html-webpack-plugin");
    const htmlWebpackInjectAttributesPlugin = fromApp(dir, "html-webpack-inject-attributes-plugin");
    process.env.META_TAG = name;
    const baseConfig = require("./webpack.config.base.cjs");

    return merge(baseConfig, {
        mode: "development",
        devtool: "eval-source-map",

        entry: {
            [`${name}-ui`]: "./src/index.tsx",
        },
        resolve: aliasAjv
            ? {
                  alias: {
                      ajv$: require.resolve("ajv", { paths: [dir] }), // Resolve to AJV v8
                      "ajv-formats$": require.resolve("ajv-formats", { paths: [dir] }), // Resolve to AJV-formats v3
                  },
              }
            : {},

        output: {
            filename: "[name].bundle.js",
            chunkFilename: `${name}-[name].js`,
            path: path.resolve(dir, "dist"),
            clean: true,
            library: {
                name,
                type: "window",
            },
        },
        plugins: [
            ...pages.map(
                (page) =>
                    new HtmlWebpackPlugin({
                        template: `./${page}.html`,
                        filename: `${page}.html`,
                        publicPath: `/${id}/`,
                    }),
            ),
            new htmlWebpackInjectAttributesPlugin({
                "data-uxp-remote-app": process.env.META_TAG,
            }),
            ...(copyStatic
                ? [
                      new (fromApp(dir, "copy-webpack-plugin"))({
                          patterns: [{ from: path.resolve(dir, "static"), to: path.resolve(dir, "dist/static") }],
                      }),
                  ]
                : []),
        ],
    });
};

// Dev server behind the UXP proxy. The app serves on `port`, its BFF on port + 1.
//   baseConfig: the app's webpack.config.cjs export
//   watch:      extra folders to watch, relative to packages/, besides src, uxp-common and uxp-ui-lib
//   serveStatic: also serve the app's static folder at /static/
//   cancelProxyOnClose: end the proxied API response when the browser cancels it (video seeks)
const createDevServerConfig = ({ baseConfig, dir, id, port, watch = [`${id}-common`], serveStatic = false, cancelProxyOnClose = false }) => {
    const { merge } = fromApp(dir, "webpack-merge");
    const bffTarget = `http://localhost:${port + 1}`;
    const watchDirs = [path.resolve(dir, "./src"), ...watch.map((w) => path.resolve(dir, "..", w)), path.resolve(dir, "../uxp-common"), path.resolve(dir, "../uxp-ui-lib")];

    return merge(baseConfig, {
        devServer: {
            static: [
                {
                    directory: path.resolve(dir, "../../public/static/libs"),
                    publicPath: "/static/libs",
                },
                ...(serveStatic ? [{ directory: path.resolve(dir, "static"), publicPath: "/static/" }] : []),
            ],
            port,
            host: "0.0.0.0",
            allowedHosts: "all",
            hot: true,
            client: {
                webSocketURL: `auto://0.0.0.0:0/ws-${id}`,
            },
            webSocketServer: {
                options: { path: `/ws-${id}` },
            },
            watchFiles: watchDirs,
            proxy: [
                {
                    context: [`/${id}/api`],
                    target: bffTarget,
                    changeOrigin: true,
                    pathRewrite: { [`^/${id}/api`]: "/api" },
                    secure: false,
                    // A response the browser has cancelled, like a video that is sought, is not ended by the proxy itself and stays open to the BFF.
                    // The browser can cancel before the BFF has answered, so check for that too: its close event has already been sent by then.
                    ...(cancelProxyOnClose
                        ? { onProxyRes: (proxyRes, req, res) => (res.destroyed ? proxyRes.destroy() : res.on("close", () => proxyRes.destroy())) }
                        : {}),
                },
                {
                    context: [`/${id}/ws-api`],
                    target: bffTarget,
                    ws: true,
                    changeOrigin: true,
                    pathRewrite: { [`^/${id}/ws-api`]: "/ws-api" },
                    secure: false,
                },
                {
                    context: [`/${id}/`],
                    target: `http://localhost:${port}`,
                    changeOrigin: true,
                    pathRewrite: { [`^/${id}/`]: "/" },
                    secure: false,
                },
            ],
            historyApiFallback: true,
        },
    });
};

// Production build: content hashes, minified, console calls removed.
const createProductionConfig = ({ baseConfig, dir, name }) => {
    const { merge } = fromApp(dir, "webpack-merge");
    const TerserPlugin = fromApp(dir, "terser-webpack-plugin");
    process.env.NODE_ENV = "prod";

    return merge(baseConfig, {
        mode: "production",
        devtool: false,

        output: {
            filename: "[name].[contenthash].bundle.js", // Unique names for entry points
            chunkFilename: `${name}-[name].[contenthash].js`, // Unique names for lazy-loaded chunks
            path: path.resolve(dir, "dist"),
            clean: true,
            library: {
                name,
                type: "window",
            },
        },

        optimization: {
            minimize: true,
            minimizer: [
                new TerserPlugin({
                    extractComments: false, // Do not generate separate license files
                    parallel: true,
                    terserOptions: {
                        // https://github.com/webpack-contrib/terser-webpack-plugin#terseroptions
                        mangle: true, // Shorten variable names
                        module: true, // Optimize ES modules where possible
                        compress: {
                            drop_console: true, // Remove console.log statements
                            drop_debugger: true, // Remove debugger statements
                            ecma: 2015, // Specify ECMAScript target for optimizations
                            passes: 2, // Perform multiple passes for better optimization
                        },
                        format: {
                            comments: false, // Remove all comments
                        },
                    },
                }),
            ],
        },
    });
};

module.exports = { createAppConfig, createDevServerConfig, createProductionConfig };
