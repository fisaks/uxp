import { TimelineDay, TimelinePhoto } from "@pic/common";
import { DateTime } from "luxon";
import { Between } from "typeorm";
import { photoRepo } from "../db/photo-repository";
import { picConfig } from "../pic.config";

class TimelineService {
    /** Every day that has photos, newest first, with the photo count. */
    async getDays(): Promise<TimelineDay[]> {
        // takenAt is stored as the camera's clock reading, so the date part is the local day.
        const rows: { date: string; count: string }[] = await photoRepo()
            .createQueryBuilder("p")
            .select("DATE_FORMAT(p.takenAt, '%Y-%m-%d')", "date")
            .addSelect("COUNT(*)", "count")
            .groupBy("date")
            .orderBy("date", "DESC")
            .getRawMany();
        return rows.map((r) => ({ date: r.date, count: Number(r.count) }));
    }

    /** The photos of one day (`YYYY-MM-DD`), oldest first; null when the date is not a real date. */
    async getDay(date: string): Promise<TimelinePhoto[] | null> {
        const start = DateTime.fromISO(date, { zone: picConfig.timezone });
        if (!start.isValid) return null;
        const photos = await photoRepo().find({
            where: { takenAt: Between(start, start.endOf("day")) },
            order: { takenAt: "ASC", id: "ASC" },
        });
        return photos.map((p) => ({ id: p.id, sha256: p.sha256, width: p.width, height: p.height, takenAt: p.takenAt.toISO()! }));
    }
}

export const timelineService = new TimelineService();
