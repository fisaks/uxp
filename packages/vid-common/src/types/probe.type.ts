export type ProbeStream = {
    index: number;
    codec_type: string;
    codec_name?: string;
    width?: number;
    height?: number;
    channels?: number;
    /** Frames per second as a fraction, such as `25/1`. */
    r_frame_rate?: string;
    /** Transfer curve of the video, `arib-std-b67` is HLG and `smpte2084` is PQ (both HDR). */
    color_transfer?: string;
    tags?: { language?: string; creation_time?: string };
};

/** What `ffprobe -print_format json -show_streams -show_format` says about a file. */
export type ProbeResult = {
    streams: ProbeStream[];
    format: { format_name: string; duration?: string; tags?: { creation_time?: string } };
};
