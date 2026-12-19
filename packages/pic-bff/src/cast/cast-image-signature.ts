import { createStreamSigner } from "@uxp/bff-common";

/** Signs the image URLs given to a Chromecast, which has no cookie. */
export const castImageSigner = createStreamSigner("pic-image");
