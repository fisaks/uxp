/** A Chromecast on the network. */
export type CastDevice = {
    id: string;
    name: string;
    model: string;
};

/** The devices, and whether casting is set up at all (PIC_PUBLIC_BASE_URL). */
export type CastDevices = {
    configured: boolean;
    devices: CastDevice[];
};

/** A slideshow that runs on a device, held by the BFF. */
export type CastSlideshowState = {
    deviceId: string;
    deviceName: string;
    /** The photo on the screen now. Undefined while the first one loads. */
    photoId?: number;
    /** Index into the list that was sent, and its length. */
    pos: number;
    total: number;
    playing: boolean;
    intervalSec: number;
    loop: boolean;
    /** Set when the slideshow ended because the device could not go on. */
    error?: string;
};

export type CastStartRequest = {
    deviceIds: string[];
    /** The photos in play order. */
    photoIds: number[];
    /** Where in `photoIds` it starts. */
    start: number;
    intervalSec: number;
    loop: boolean;
};

export type CastDeviceParams = { deviceId: string };
export type CastImageParams = { id: number };
export type CastImageQuery = { exp: number; sig: string };

/** What can change while a slideshow runs. */
export type CastSettingsRequest = { intervalSec: number; loop: boolean };
