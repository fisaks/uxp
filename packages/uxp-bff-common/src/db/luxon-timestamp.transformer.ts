import { DateTime } from "luxon";
import { ValueTransformer } from "typeorm";

// TypeORM transformer for a luxon DateTime in a TIMESTAMP or DATETIME column.
//
// from() gets three kinds of value: a Date from mysql2 (these columns come back as Dates, not strings), a string, and the DateTime
// itself when TypeORM merges generated columns (createdAt, updatedAt) back into the entity after a save. Anything but a Date or a
// string given to DateTime.fromJSDate()/fromSQL() is an invalid DateTime whose toJSDate() is an Invalid Date, so the next save of the
// same instance failed with "Column 'updatedAt' cannot be null".
//
// to() only converts: null and undefined pass through, so a query can ask for NULL and an insert leaves the column to its DEFAULT.
//
// On an @UpdateDateColumn also set `update: false`: otherwise TypeORM writes the loaded value back in every UPDATE and overrides the
// column's ON UPDATE CURRENT_TIMESTAMP, so updatedAt never advances.
export const luxonTransformer: ValueTransformer = {
    from: (value: Date | string | DateTime | null | undefined): DateTime | null => {
        if (!value) return null;
        if (value instanceof DateTime) return value;
        return value instanceof Date ? DateTime.fromJSDate(value) : DateTime.fromSQL(value);
    },
    to: (value: DateTime | Date | string | null | undefined): Date | string | null | undefined =>
        value instanceof DateTime ? value.toJSDate() : value,
};
