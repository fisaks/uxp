import { AppLogger, SerializedJsonWriter, tryReadJsonFile } from "@uxp/bff-common";

type DeviceSettings = { stereoOnly?: boolean };

/** What each Chromecast is set to, by Chromecast id, in a file in the data folder. A device without an entry has the defaults. */
export class CastDeviceSettings {
    private settings: Record<string, DeviceSettings> = {};
    private readonly writer: SerializedJsonWriter;

    constructor(private readonly file: string) {
        this.writer = new SerializedJsonWriter(file, (error) =>
            AppLogger.warn(undefined, { message: "[Cast] Could not save the device settings", error })
        );
    }

    async load(): Promise<void> {
        this.settings = (await tryReadJsonFile<Record<string, DeviceSettings>>(this.file)) ?? {};
    }

    /** True when the device cannot play surround sound, so a cast to it gets a stereo downmix. */
    stereoOnly(deviceId: string): boolean {
        return this.settings[deviceId]?.stereoOnly === true;
    }

    async setStereoOnly(deviceId: string, stereoOnly: boolean): Promise<void> {
        this.settings[deviceId] = { ...this.settings[deviceId], stereoOnly };
        await this.writer.write(this.settings);
    }
}
