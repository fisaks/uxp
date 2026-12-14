import { getBaseUrl } from "@uxp/ui-lib";

/** An address on the API of the BFF. */
export const apiUrl = (path: string) => `${getBaseUrl().replace(/\/$/, "")}/api/${path}`;
