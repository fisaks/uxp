/** A Finnish date, `10.5.2006` (day.month.year, with or without leading zeros, an ending dot allowed). */
const FINNISH_DATE = /(?<![\w.])(\d{1,2})\.(\d{1,2})\.(\d{4})\.?(?!\w)/g;

/**
 * Writes the dates in the query as the index has them (`2006-05-10`), so `10.5.2006` finds the photos of that day.
 * A date that is not a real day (`31.2.2006`, `5.13.2006`) is left as typed.
 */
export const normalizeDates = (query: string): string =>
    query.replace(FINNISH_DATE, (text, day: string, month: string, year: string) => {
        const d = Number(day);
        const m = Number(month);
        const real = new Date(Date.UTC(Number(year), m - 1, d));
        if (m < 1 || m > 12 || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return text;
        return `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    });
