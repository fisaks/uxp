import Bonjour, { Browser, Service } from "bonjour-service";
import { AppLogger } from "../utils/AppLogger";

const SERVICE_TYPE = "googlecast";
// A device that did not hear the first question, or was asleep, would stay unlisted: ask again now and then.
const REQUERY_MS = 30000;

/** A Chromecast on the network, as its mDNS record tells. */
export type CastDeviceFound = {
    id: string;
    name: string;
    model: string;
    host: string;
};

/** Keeps the list of the Chromecasts on the network, from the mDNS announcements. A device that says goodbye is dropped. */
export class CastDiscovery {
    private readonly found = new Map<string, CastDeviceFound>();
    private bonjour?: Bonjour;
    private browser?: Browser;
    private requery?: NodeJS.Timeout;

    constructor(
        /** The log prefix, such as "Pic". */
        private readonly logName: string,
        /** The list changed: a device came, left, or moved. */
        private readonly onChange: () => void = () => undefined
    ) {}

    start() {
        this.bonjour = new Bonjour();
        this.browser = this.bonjour.find({ type: SERVICE_TYPE }, (service) => this.add(service));
        this.browser.on("down", (service: Service) => this.remove(service));
        this.requery = setInterval(() => this.refresh(), REQUERY_MS);
    }

    stop() {
        clearInterval(this.requery);
        this.browser?.stop();
        this.bonjour?.destroy();
    }

    /** Asks the network again. Devices that answer show up through the change callback. */
    refresh() {
        this.browser?.update();
    }

    list(): CastDeviceFound[] {
        return [...this.found.values()].sort((a, b) => a.name.localeCompare(b.name));
    }

    get(id: string): CastDeviceFound | undefined {
        return this.found.get(id);
    }

    private add(service: Service) {
        const txt = service.txt as Record<string, string | undefined> | undefined;
        const id = txt?.id;
        const host = service.addresses?.find((address) => !address.includes(":"));
        if (!id || !host) {
            return;
        }
        const device: CastDeviceFound = { id, host, name: txt?.fn || service.name, model: txt?.md ?? "" };
        const known = this.found.get(id);
        this.found.set(id, device);
        if (!known) {
            AppLogger.info(undefined, { message: `[${this.logName}] Found cast device "${device.name}" (${device.model}) at ${host}` });
        }
        if (!known || known.host !== host || known.name !== device.name) {
            this.onChange();
        }
    }

    private remove(service: Service) {
        const id = (service.txt as Record<string, string | undefined> | undefined)?.id;
        if (id && this.found.delete(id)) {
            AppLogger.info(undefined, { message: `[${this.logName}] Lost cast device ${id}` });
            this.onChange();
        }
    }
}
