import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCode, ErrorCodes } from "@uxp/common";
import { RipRefusal } from "@vid/common";

/** A request of the rip page that cannot be done. `reason` (and `params`) tell the page what to say, `message` is for the log. */
export const refuse = (code: ErrorCode, reason: RipRefusal, message: string, params?: Record<string, string | number>) =>
    new AppErrorV2({ code, message, params: { reason, ...params } });

export const invalidState = (reason: RipRefusal, message: string) => refuse(ErrorCodes.INVALID_STATE, reason, message);
export const notReady = (reason: RipRefusal, message: string) => refuse(ErrorCodes.NOT_READY, reason, message);
