import { FlashbackRenderMode } from "@pic/common";
import { rm, stat } from "fs/promises";
import path from "path";
import { picConfig } from "../pic.config";

/** Where the finished videos are kept: one draft per project, and a full render until it is uploaded. */
export const outputPath = (flashbackId: number, mode: FlashbackRenderMode): string => path.join(picConfig.renderDir, mode === "draft" ? "preview" : "full", `${flashbackId}.mp4`);

export const musicPath = (source: string, id: string): string => path.join(picConfig.renderDir, "music", `${source}_${id}`.replace(/[^A-Za-z0-9._-]/g, "_"));

export const fileExists = (file: string): Promise<boolean> =>
    stat(file).then(
        () => true,
        () => false,
    );

/** Deletes what the renderer kept for a project (the draft and a full render not uploaded yet). */
export const removeOutputs = async (flashbackId: number): Promise<void> => {
    await Promise.all((["draft", "full"] as const).map((mode) => rm(outputPath(flashbackId, mode), { force: true })));
};
