import { Buffer } from "buffer";
import { createHmac, timingSafeEqual } from "crypto";
import { FastifyRequest } from "fastify";
import { AppErrorV2 } from "../error/AppError";

const TOKEN_LIFETIME_SECONDS = 60;
const CLOCK_SKEW_SECONDS = 30;
const SCHEME = "Service ";

// The key depends on the target, so a token made for one service is useless at another, and (since the purpose is
// part of the derivation) it can never pass as a user JWT or a stream link.
const keyFor = (target: string): Buffer =>
    createHmac("sha256", process.env.JWT_SECRET as string).update(`service:${target}`).digest();

/** Who a service acts for. Part of the signature. Dots are escaped because the header is split on dots; empty means no user. */
const encodeUser = (user: string): string => encodeURIComponent(user).replace(/\./g, "%2E");

const signatureOf = (target: string, caller: string, exp: number, user: string, method: string, path: string): string =>
    createHmac("sha256", keyFor(target)).update(`${caller}.${exp}.${user}.${method.toUpperCase()} ${path}`).digest("hex");

/** The verified identity of a service call: the calling service and, when it acts for a user, that user's username. */
export type ServiceCaller = { caller: string; user?: string };

declare module "fastify" {
    interface FastifyRequest {
        /** Set by `@Route` on routes declared with `service`. */
        serviceCaller?: ServiceCaller;
    }
}

const pathOf = (url: string): string => {
    const queryStart = url.indexOf("?");
    return queryStart === -1 ? url : url.slice(0, queryStart);
};

/**
 * The Authorization header for one call to another service. Fresh per request, valid for a minute and only for this
 * method and path. `path` is the one the RECEIVER sees: it includes the `/api` base path, and the query is left out
 * (the query and the body are not signed). `user` is the username the call acts for (signed, so it cannot be changed on the way).
 */
export const serviceAuthHeader = (caller: string, target: string, method: string, path: string, user?: string, now = Date.now()): string => {
    const exp = Math.floor(now / 1000) + TOKEN_LIFETIME_SECONDS;
    const userPart = encodeUser(user ?? "");
    return `${SCHEME}${caller}.${exp}.${userPart}.${signatureOf(target, caller, exp, userPart, method, pathOf(path))}`;
};

const unauthorized = (message: string): AppErrorV2 => new AppErrorV2({ code: "UNAUTHORIZED", message });

/**
 * Checks that the request comes from another service. `@Route` calls it for routes declared with `service: {...}`. Returns the caller and the user it acts for, if any.
 * Throws UNAUTHORIZED when the header is missing, malformed, signed for another target, method or path, expired,
 * or from a caller that is not in `allowedCallers`.
 */
export const requireServiceCaller = (req: FastifyRequest, target: string, allowedCallers: string[], now = Date.now()): ServiceCaller => {
    const header = req.headers["authorization"];
    if (!header?.startsWith(SCHEME)) {
        throw unauthorized("Missing service Authorization header");
    }
    const parts = header.slice(SCHEME.length).split(".");
    if (parts.length !== 4 || !/^\d{1,12}$/.test(parts[1]) || !/^[0-9a-zA-Z%_-]*$/.test(parts[2]) || !/^[0-9a-f]+$/.test(parts[3]) || parts[0] === "") {
        throw unauthorized("Malformed service Authorization header");
    }
    const [caller, expText, userPart, sig] = parts;
    const exp = Number(expText);
    const expected = Buffer.from(signatureOf(target, caller, exp, userPart, req.method, pathOf(req.url)), "hex");
    const given = Buffer.from(sig, "hex");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
        throw unauthorized("Invalid service token");
    }
    // Checked after the signature, so a valid key with a wrong clock gets a message that points at the clock.
    const nowSeconds = now / 1000;
    if (exp < nowSeconds - CLOCK_SKEW_SECONDS || exp > nowSeconds + TOKEN_LIFETIME_SECONDS + CLOCK_SKEW_SECONDS) {
        throw unauthorized("Service token time is out of range (check the clocks of both hosts)");
    }
    if (!allowedCallers.includes(caller)) {
        throw unauthorized(`Service caller ${caller} is not allowed here`);
    }
    return { caller, user: userPart === "" ? undefined : decodeURIComponent(userPart) };
};

/** The username a service call acts for. UNAUTHORIZED when the token has none. */
export const requireServiceUser = (req: FastifyRequest): string => {
    if (!req.serviceCaller?.user) {
        throw unauthorized("Service token has no user");
    }
    return req.serviceCaller.user;
};
