import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { Transform } from "stream";

/** Stops a chunk that is larger than it may be, so a client cannot write more than it announced. */
export const limitBytes = (max: number) => {
    let seen = 0;
    return new Transform({
        transform(chunk: Buffer, _encoding, callback) {
            seen += chunk.length;
            if (seen > max) {
                callback(new AppErrorV2({ code: ErrorCodes.FILE_TOO_LARGE, message: "The chunk is larger than the upload allows" }));
                return;
            }
            callback(null, chunk);
        },
    });
};
