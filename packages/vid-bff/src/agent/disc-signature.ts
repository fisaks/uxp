import { createHash } from "node:crypto";
import { DiscScan } from "@vid/common";

/**
 * What tells one disc from another with the same volume label (the discs of a series often share it): its titles as the scan lists them. The
 * same disc scanned again gives the same signature.
 */
export const discSignature = (disc: DiscScan): string =>
    createHash("sha1")
        .update(disc.titles.map((title) => [title.index, title.durationSeconds, title.sizeBytes, title.chapters, title.sourceFile ?? ""].join(":")).join("|"))
        .digest("hex")
        .slice(0, 16);
