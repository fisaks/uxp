import { DateTime } from "luxon";
import { ValueTransformer } from "typeorm";
import { picConfig } from "../pic.config";

// Transformer for a DATETIME column that holds a photo's takenAt: the clock reading in PIC_TIMEZONE (Helsinki), no zone in the column.
//
// In code takenAt is a DateTime in PIC_TIMEZONE, so it is a real instant and luxon compares it correctly with now(), file mtimes and
// times from other zones. In the database only the clock reading is stored.
//
// TypeORM hands a DATETIME over as a JS Date (it parses the text itself, even with mysql2 dateStrings), and mysql2 writes a Date in
// the process's local zone. Both directions use the local zone, so reading and writing the Date's LOCAL parts gives back the clock
// reading that was written, whatever TZ the process runs in (these parts are only a carrier, the Date is never used as an instant).
//
// Known gaps, both one hour a year and harmless for photos: a reading inside the skipped spring DST hour comes back an hour later,
// and one inside the repeated autumn hour is taken as the first of the two.
export const naiveDateTimeTransformer: ValueTransformer = {
    from: (value: Date | string | null | undefined): DateTime | null => {
        if (!value) return null;
        if (typeof value === "string") return DateTime.fromSQL(value, { zone: picConfig.timezone });
        return DateTime.fromObject(
            { year: value.getFullYear(), month: value.getMonth() + 1, day: value.getDate(), hour: value.getHours(), minute: value.getMinutes(), second: value.getSeconds() },
            { zone: picConfig.timezone },
        );
    },
    // A DateTime in another zone is converted to the clock reading in PIC_TIMEZONE; other values pass through (for query conditions)
    to: (value: DateTime | Date | string | null | undefined): Date | string | null | undefined => {
        if (!(value instanceof DateTime)) return value;
        const local = value.setZone(picConfig.timezone);
        return new Date(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
    },
};
