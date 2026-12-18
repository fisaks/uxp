# PIC Search

Search is optional: it needs Meilisearch (`MEILI_URL`). Without it `GET /api/photos/search` answers that search is
not available and the Search page says so; everything else works.

## What is searched

One index, `pic_photos`, one document per photo (not in the Trash), searched in this order of weight:

caption, tags, albums, folder, camera model, month name (`March`), year, date (`2015-07-12`).

The database is the truth: the index is built in full when the BFF starts and after a scan, and an edit of some photos
(caption, tags, albums, date, Delete and Restore) sends only those photos, a second after the last edit.

## The query

`GET /api/photos/search?q=...` returns the photos best match first, at most 1000.

| You type | Matches |
|---|---|
| `beach 2019` | photos that have **all** the words |
| `"summer trip"` | the words next to each other, in that order |
| `beach OR mountain`, `beach \| mountain` | either side (a capital `OR` between spaces, or `\|`). Each side is its own search: `beach 2019 \| mountain` is (beach and 2019) or mountain |
| `10.5.2006` | the photos of that day. A Finnish date (day.month.year) is turned into the `2006-05-10` the index has; so is `2006-05-10` itself. A date that is not a real day is searched as typed |
| `beach -2019` | `-` before a word or a phrase leaves out the photos that have it |

Words are typo tolerant. The OR is done by the shared `LibrarySearch` of the BFF: one query per side, merged by rank
(all the first hits, then all the second ones), a photo found twice counted once. VID's search uses the same code.
The `OR` and `|` are not quote aware: inside a phrase they still split the query.

## In the app

The Search tab has one field. As you type, it suggests tags, albums and years (with photo counts) for the **last
word**; picking one replaces only that word and searches at once, so each pick narrows the result. A name with a space
is put in quotes. With an empty field it shows the last five searches (kept in the browser). The result is a normal photo grid with
its count in the header ("1000+ photos" when the limit is reached), and the page explains OR and `-` before the first search.
