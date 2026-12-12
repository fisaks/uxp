import type { DataSource } from "typeorm";

const ATTEMPTS = 6;

/**
 * Initializes `dataSource`, retrying with exponential backoff (1, 2, 4, 8, 16 s) while the database is not yet
 * accepting connections (e.g. started at the same time). Throws the last error when all attempts fail.
 */
export const connectDatabase = async (dataSource: DataSource): Promise<void> => {
    for (let attempt = 1; ; attempt++) {
        try {
            await dataSource.initialize();
            return;
        } catch (err) {
            if (attempt >= ATTEMPTS) throw err;
            const delayMs = 1000 * 2 ** (attempt - 1);
            console.error(`Database connection failed (attempt ${attempt}/${ATTEMPTS}), retrying in ${delayMs} ms:`, (err as Error).message);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
    }
};
