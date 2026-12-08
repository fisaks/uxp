import reactHooks from "eslint-plugin-react-hooks"; // React hooks rules
import baseConfig from "./eslint.config.js";

export default [
    ...baseConfig, // Inherit from root config
    {
        plugins: {
            "react-hooks": reactHooks,
        },
        rules: {
            "react-hooks/rules-of-hooks": "error", // Enforce React hooks rules
            "react-hooks/exhaustive-deps": "warn", // Warn about missing dependencies in useEffect
        },
    },
];
