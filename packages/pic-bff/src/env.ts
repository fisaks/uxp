import { envLoader } from "@uxp/bff-common";

envLoader(__dirname);

export const requiredKeys = ["JWT_SECRET", "MYSQL_PIC_DATABASE", "MYSQL_PIC_USER", "MYSQL_PIC_PASSWORD", "DATABASE_HOST", "DATABASE_PORT"] as const;
export type RequiredKeys = (typeof requiredKeys)[number];
export type EnvVariables = Record<RequiredKeys, string>;

function validateEnv(vars: EnvVariables): EnvVariables {
    const missingVars = requiredKeys.filter((key) => vars[key] === undefined);

    if (missingVars.length > 0) {
        throw new Error(`Missing required environment variables: ${missingVars.join(", ")}`);
    }
    return vars;
}

export default validateEnv(process.env as EnvVariables);
