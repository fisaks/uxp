import { AsyncLocalStorage } from "async_hooks";

import type { DataSource, QueryRunner } from "typeorm";
import { Token } from "../types/token.types";
import { AppLogger, RequestMetaData } from "../utils/AppLogger";

export interface RequestContext {
    requestMeta?: RequestMetaData;
    user?: Token;
    queryRunner?: QueryRunner;
    // Add anything else needed per request
}

const asyncRequestContext = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(
    ctx: RequestContext,
    fn: () => Promise<T> | T
) {
    return asyncRequestContext.run(ctx, fn);
}

export function getRequestContext(required = false): RequestContext {
    const ctx = asyncRequestContext.getStore();
    if (!ctx && required) throw new Error("No request context is set!");
    return ctx ?? {};
}

const afterCommitCallbacks = new WeakMap<QueryRunner, (() => void)[]>();

/**
 * Runs `fn` once the current request's transaction has committed (dropped if it rolls back), so work that reads the database
 * on another connection (e.g. a search update) sees the saved data. Without an active transaction it runs at once.
 */
export function runAfterCommit(fn: () => void) {
    const queryRunner = getRequestContext().queryRunner;
    if (!queryRunner?.isTransactionActive) {
        fn();
        return;
    }
    const queue = afterCommitCallbacks.get(queryRunner) ?? [];
    queue.push(fn);
    afterCommitCallbacks.set(queryRunner, queue);
}

/** Called by the code that commits (`withQueryRunner`, `runBackgroundTransaction`) right after the commit. */
export function flushAfterCommit(queryRunner: QueryRunner) {
    const queue = afterCommitCallbacks.get(queryRunner) ?? [];
    afterCommitCallbacks.delete(queryRunner);
    for (const fn of queue) {
        try {
            fn();
        } catch (err) {
            AppLogger.error(undefined, { message: "An after-commit callback failed", error: err });
        }
    }
}

/** Called after a rollback: the queued callbacks are for changes that were never saved. */
export function discardAfterCommit(queryRunner: QueryRunner) {
    afterCommitCallbacks.delete(queryRunner);
}

export async function runBackgroundTask<T>(dataSource: DataSource, fn: () => Promise<T> | T) {
    const queryRunner = dataSource.createQueryRunner();
    try {
        await queryRunner.connect();
        return await runWithRequestContext({ queryRunner }, fn);
    } finally {
        await queryRunner.release();
    }
}

export async function runBackgroundTransaction<T>(dataSource: DataSource, fn: () => Promise<T> | T) {
    const queryRunner = dataSource.createQueryRunner();
    try {
        await queryRunner.connect();
        await queryRunner.startTransaction();
        const result = await runWithRequestContext({ queryRunner }, fn);
        await queryRunner.commitTransaction();
        flushAfterCommit(queryRunner);
        return result;
    } catch (err) {
        discardAfterCommit(queryRunner);
        if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction();
        throw err;
    } finally {
        await queryRunner.release();
    }
}
