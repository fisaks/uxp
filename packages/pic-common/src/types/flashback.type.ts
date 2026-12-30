import { TimelinePhoto } from "./timeline.type";

/** The video is 16:9; a landscape photo that is not is cut to it. */
export const FLASHBACK_ASPECT = 16 / 9;

/**
 * How a photo is framed in the video. `fit`: the whole photo on a blurred copy of itself (nothing is cut). Otherwise the photo is cut to 16:9
 * around the focus point (`focusX`, `focusY`: fractions of the shown photo, null = the centre); the cut never leaves the photo.
 */
export type FlashbackPhotoFraming = { photoId: number; fit: boolean; focusX: number | null; focusY: number | null };

export type FlashbackFramingRequest = { fit: boolean; focusX: number | null; focusY: number | null };

/** Where the text over a photo goes in the video's frame: a 3 x 3 grid, in reading order (`h` = left / centre / right, `v` = top / middle / bottom). */
export const FLASHBACK_CAPTION_POSITIONS = [
    { id: "top-left", h: "left", v: "top" },
    { id: "top", h: "center", v: "top" },
    { id: "top-right", h: "right", v: "top" },
    { id: "left", h: "left", v: "middle" },
    { id: "middle", h: "center", v: "middle" },
    { id: "right", h: "right", v: "middle" },
    { id: "bottom-left", h: "left", v: "bottom" },
    { id: "bottom", h: "center", v: "bottom" },
    { id: "bottom-right", h: "right", v: "bottom" },
] as const;

export type FlashbackCaptionPosition = (typeof FLASHBACK_CAPTION_POSITIONS)[number]["id"];

export const DEFAULT_CAPTION_POSITION: FlashbackCaptionPosition = "bottom";

/** Text over a photo in the video (the look comes from the Flashback's style). Stored as a record so that a list of texts can come later. */
export type FlashbackCaption = { text: string; position: FlashbackCaptionPosition };

/** Only photos with a caption are listed. */
export type FlashbackPhotoCaption = { photoId: number } & FlashbackCaption;

/** An empty text takes the caption away. */
export type FlashbackCaptionRequest = FlashbackCaption;

export const FLASHBACK_CAPTION_MAX = 300;

/** The text typed so far, for the live preview of a caption. */
export type FlashbackCaptionPreviewQuery = { text: string; position: FlashbackCaptionPosition; /** The part of the frame that can be seen, as fractions of it (the text is then drawn inside it); left out = all of it. */ wx?: number; wy?: number; ww?: number; wh?: number; /** The style, only so that the browser asks again when it changes. */ v?: string };

/** The text of a card (a title card in the video). The look comes from the Flashback's style. */
export type FlashbackCard = { title: string; subline?: string };

export const FLASHBACK_CARD_TITLE_MAX = 200;

/** The look of the cards of a Flashback (fonts, background, colours). `null` on the Flashback = the default look. The drawing is in pic-bff. */
export const FLASHBACK_STYLES = [
    { id: "classic", label: "Classic" },
    { id: "elegant", label: "Elegant" },
    { id: "modern", label: "Modern" },
    { id: "clean", label: "Clean" },
    { id: "bold", label: "Bold" },
    { id: "editorial", label: "Editorial" },
    { id: "nordic", label: "Nordic" },
    { id: "film", label: "Film" },
    { id: "romantic", label: "Romantic" },
    { id: "handwritten", label: "Handwritten" },
    { id: "playful", label: "Playful" },
    { id: "script", label: "Script" },
] as const;

export type FlashbackStyleId = (typeof FLASHBACK_STYLES)[number]["id"];

export const FLASHBACK_BORDER_SHAPES = ["rectangle", "round", "oval", "oval2"] as const;
export const FLASHBACK_BORDER_MATERIALS = ["wood", "gold"] as const;

/** A picture frame laid over the whole video (a window the photos show through). `oval2` = two upright ovals side by side. `null` on the Flashback = no frame. The drawing is in pic-bff. */
export type FlashbackBorder = { shape: (typeof FLASHBACK_BORDER_SHAPES)[number]; material: (typeof FLASHBACK_BORDER_MATERIALS)[number]; mat: boolean };

export const FLASHBACK_BACKDROP_IDS = ["snow", "aurora", "petals", "dapple", "fireflies", "leaves", "rain", "bokeh", "wall-plaster", "wall-green", "wall-stripes"] as const;
export type FlashbackBackdropId = (typeof FLASHBACK_BACKDROP_IDS)[number];
export type FlashbackSeason = "winter" | "spring" | "summer" | "autumn" | "any";

/** What fills the area outside the frame (only used when the Flashback has a frame). `front`: the falling ones (snow, leaves, petals) also fall over the frame and the photo. `null` on the Flashback = none. The drawing is in pic-bff. */
export type FlashbackBackdrop = { id: FlashbackBackdropId; front: boolean };

/**
 * One slot of the video, in order: a photo (by its photo id; the same photo is there once) or a card. `id` is the id of the item, it stays when the
 * item is moved. Photos in the trash are not listed.
 */
export type FlashbackItem =
    | { id: number; kind: "photo"; photoId: number }
    /** `version` goes in the `?v=` of the card's picture (it changes with the text, the style and the photo behind it). */
    | { id: number; kind: "card"; card: FlashbackCard; version: string };

/** The sizes of a card's picture (all 16:9): the tiles, the viewer, and the video's. */
export type FlashbackCardImageSize = "thumb" | "preview" | "full";

export type FlashbackCardImageParams = { itemId: number; size: FlashbackCardImageSize };

export type FlashbackStylePreviewParams = { id: number; style: FlashbackStyleId };

/** hw/hh = half size of the window; mat = width of the inner border; band = width of the frame itself; all in design units (see `FLASHBACK_BORDER_DESIGN`). */
export type FlashbackBorderLayout = { hw: number; hh: number; mat: number; band: number; ellipse: boolean; centres: number[] };

export type FlashbackBorderPreviewParams = { id: number; key: string };
export type FlashbackBackdropPreviewParams = { id: number; key: string };

/** A song in a Flashback. `source` says which music source `id` belongs to (only the AUD library for now). */
export type FlashbackSong = {
    source: string;
    id: string;
    title: string;
    artist: string;
    durationSec: number;
    gainDb?: number;
    /** Set by the server when the source no longer has the song. */
    missing?: boolean;
};

/** How the music meets the end of the video: not at all (no songs), ends with the last photo, the song list loops and is cut, or is longer and is cut. */
export type FlashbackMusicMode = "none" | "ends-together" | "loops" | "fades";

/** The timing of a project, as the page shows it. All times are seconds in the video. */
export type FlashbackTiming = {
    /** What gets one slot each: the items (photos and cards), or with two ovals the screens (two items each). */
    photoCount: number;
    /** The time one photo gets (start to start): the chosen one, else `autoSlotSec`. */
    slotSec: number;
    /** What the slot is when the music decides it (music length / photos), 4 s without songs. Null without photos. */
    autoSlotSec: number | null;
    /** True when the slot was chosen by hand. */
    manualSlot: boolean;
    /** Video length, photos times slot. */
    lengthSec: number;
    /** Length of the song list with its crossfades (one pass). 0 without songs. */
    musicSec: number;
    music: FlashbackMusicMode;
    /** Where the song list starts over (video time); only for "loops". */
    loopPoints: number[];
    /** Where the music fades out; null when it ends by itself. Set for "fades" and "loops". */
    fadeStartSec: number | null;
};

/** A project (the active one, or one asked for by id) with its photos in order. `trashedCount` photos are in the project but in the trash, they are not in `photos` and not in the timing. */
export type FlashbackDetail = {
    id: number;
    name: string | null;
    /** The project "Add to Flashback" puts photos in. */
    active: boolean;
    /** Null: automatic. */
    slotSec: number | null;
    seed: number;
    outputHeight: FlashbackOutputHeight;
    vidClipId: string | null;
    /** The video the last render put in VID Home videos. Null when there is none (never rendered, or removed in VID). */
    video: FlashbackVideoInfo | null;
    photos: TimelinePhoto[];
    /** Photos and cards in video order (the photos of `photos`, with the cards between). */
    items: FlashbackItem[];
    /** The look of the cards; null = the default. */
    style: FlashbackStyleId | null;
    /** The picture frame over the video; null = none. */
    border: FlashbackBorder | null;
    /** What fills the area outside the frame, as set (it may not count: see `flashbackBackdropFor`); null = none. */
    backdrop: FlashbackBackdrop | null;
    /** The photos that are not framed the usual way (cropped around the centre); the others are not listed. */
    framing: FlashbackPhotoFraming[];
    /** The photos that have text over them; the others are not listed. */
    captions: FlashbackPhotoCaption[];
    trashedCount: number;
    songs: FlashbackSong[];
    timing: FlashbackTiming;
    preview: FlashbackPreviewInfo;
};

/** The clip of the last full render. `outOfDate` when the project changed after it was made. `checked` is false when VID could not be reached: the link is then shown as it was stored. */
export type FlashbackVideoInfo = { clipId: string; outOfDate: boolean; checked: boolean };

/** The page of a VID Home videos clip, relative to the VID app (the page puts the app's own base path in front). */
export const flashbackVidClipPath = (clipId: string): string => `/home-videos/clips/${clipId}`;

/** The draft video of the project: `outOfDate` when the project changed after it was made. */
/** `restorable`: the project changed and "Undo changes" can put it back to what the preview was made from. */
export type FlashbackPreviewInfo = { available: boolean; outOfDate: boolean; restorable: boolean };

export type FlashbackOutputHeight = 1080 | 2160;

export type FlashbackSummary = {
    id: number;
    name: string | null;
    photoCount: number;
    cardCount: number;
    lengthSec: number;
    vidClipId: string | null;
    /** With a video: the project changed since it was made. Not asked of Video, so a clip deleted there still counts until the project is opened. Null without a video. */
    videoOutOfDate: boolean | null;
    updatedAt: string;
    /** The project new photos go to. */
    active: boolean;
    /** The first photo, for the tile. Null when the project has none. */
    cover: TimelinePhoto | null;
};

/** A new project; without a name the server makes one from the date. */
export type FlashbackCreateRequest = { name?: string };

/** Photos to add at the end, by id (the page looks up the ids of an album, a day, a tag or a search itself). */
export type AddFlashbackPhotosRequest = { photoIds: number[] };

/** `skipped`: photos that do not exist or are in the trash. `alreadyThere`: photos that were in the project. `addedPhotoIds`: what was added (for Undo). */
export type AddFlashbackPhotosResult = { flashbackName: string; added: number; skipped: number; alreadyThere: number; addedPhotoIds: number[] };

export type FlashbackPhotoParams = { photoId: number };
export type FlashbackIdParams = { id: number };
export type FlashbackSongQuery = { source: string; id: string };

export type FlashbackPhotoOrderRequest = { photoIds: number[] };

/** The order of all items. Must be exactly the items in the project (photos and cards, the ones in the trash left out). */
export type FlashbackItemOrderRequest = { itemIds: number[] };

export type FlashbackItemParams = { itemId: number };

/** A new card; it goes before the item `beforeItemId`, null = at the end. */
export type AddFlashbackCardRequest = { card: FlashbackCard; beforeItemId: number | null };

/** Several cards at once (chapter cards): each goes before the item it names, null = at the end; the order given is kept for equal places. */
export type AddFlashbackCardsRequest = { cards: AddFlashbackCardRequest[] };

/** The ids of the cards made, in the order of the request (for Undo). */
export type AddFlashbackCardsResult = { itemIds: number[] };

export type RemoveFlashbackCardsRequest = { itemIds: number[] };

/**
 * "Add chapter cards": chapter cards from the dates and album names, in the language of the user (`locale`, a BCP 47 tag; the texts are
 * made once and stored). `name` is the name of the person for the end card. Only gaps are filled: a second press adds nothing.
 */
export type AddFlashbackChapterCardsRequest = { locale: string; name: string; opening?: boolean; end?: boolean };

/** The text a card for some photos would get (a shared album name, else their date), in the language `locale`. `itemIds` are items of the Flashback; cards among them are ignored. */
export type FlashbackCardSuggestionRequest = { itemIds: number[]; locale: string; /** The end card text of the install instead (`name` is the user's name); `itemIds` is then empty. */ end?: boolean; name?: string };

/** The card text typed so far, drawn at once (the live preview of the card editor). */
export type FlashbackCardDraftQuery = { title: string; subline?: string };

/** The text of the end card of every Flashback as templates: `{name}` is the user's name, `{date}` the month and year in the user's language. */
export type PicEndCardSettings = { title: string; subline: string };
export type PicEndCardSettingsResponse = PicEndCardSettings & {
    /** True while an admin has not set the text (the neutral English text is used). */
    isDefault: boolean;
};
export const PIC_END_CARD_DEFAULT: PicEndCardSettings = { title: "Thank you", subline: "Made by {name}, {date}" };

/** The default end card text in each language of `USER_LOCALES`: what the admin page fills in when a language is picked (the admin then saves it; there is still only one text). */
export const PIC_END_CARD_TRANSLATIONS: Record<string, PicEndCardSettings> = {
    en: PIC_END_CARD_DEFAULT,
    sv: { title: "Tack!", subline: "Skapad av {name}, {date}" },
    fi: { title: "Kiitos!", subline: "Tekijä: {name}, {date}" },
    nb: { title: "Takk!", subline: "Laget av {name}, {date}" },
    da: { title: "Tak!", subline: "Lavet af {name}, {date}" },
    de: { title: "Danke!", subline: "Erstellt von {name}, {date}" },
    fr: { title: "Merci !", subline: "Réalisé par {name}, {date}" },
    es: { title: "Gracias", subline: "Hecho por {name}, {date}" },
    nl: { title: "Bedankt!", subline: "Gemaakt door {name}, {date}" },
    it: { title: "Grazie", subline: "Realizzato da {name}, {date}" },
};
export type FlashbackSongOrderRequest = { songs: FlashbackSongQuery[] };

/** `slotSec`: a number sets it, null goes back to automatic, left out keeps it. `reshuffle` draws a new seed (new effects and transitions); `seed` sets one (Undo of a reshuffle). */
export type FlashbackSettingsRequest = { slotSec?: number | null; reshuffle?: boolean; seed?: number; outputHeight?: FlashbackOutputHeight; style?: FlashbackStyleId | null; border?: FlashbackBorder | null; backdrop?: FlashbackBackdrop | null };

export type FlashbackNameRequest = { name: string };

/** A place songs can come from (only the AUD library for now). */
export type FlashbackMusicSource = { id: string; label: string };

/** A song a music source found. Becomes a `FlashbackSong` when the user adds it. */
export type FlashbackMusicTrack = {
    source: string;
    id: string;
    title: string;
    artist: string;
    albumTitle: string;
    durationSec: number;
    gainDb?: number;
};

export type FlashbackMusicSearchQuery = { source: string; q: string; limit?: number };

/** `checkMusic`: ask the music sources whether the songs of the project still exist (sets `missing` on the ones that do not). */
export type FlashbackWorkbenchQuery = { checkMusic?: boolean };

export type FlashbackRenderMode = "full" | "draft";

/** `queued` waits for the render before it, `preparing` fetches songs and makes the photo frames, `rendering` runs ffmpeg, `uploading` sends the video to VID, `cancelled` was stopped by the user. */
export type FlashbackRenderStatus = "queued" | "preparing" | "rendering" | "uploading" | "done" | "failed" | "cancelled";

/** A photo that could not be read: its frame is gray in the video. */
export type FlashbackRenderWarning = { code: "PHOTO_UNREADABLE"; photoId: number };

/** The state of the latest render of a project, as pushed on `flashback_render`. */
export type FlashbackRenderState = {
    flashbackId: number;
    mode: FlashbackRenderMode;
    state: FlashbackRenderStatus;
    /** 0-100. */
    percent: number;
    /** Set when `state` is `failed`. */
    errorCode?: string;
    warnings?: FlashbackRenderWarning[];
    /** While `queued`: how many renders run before this one (the running one counts). */
    ahead?: number;
    /** While `queued`, for a preview: a full render holds the turn, and the preview goes in at the end of its step (a photo or a chunk). */
    afterStep?: boolean;
    /** Cancel was pressed: the render stops after the step it is in. */
    cancelling?: boolean;
};
