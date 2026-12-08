import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import { SubtitleCuesSchema, SubtitleDownloadSchema, SubtitleEditSchema, SubtitleLinesSchema, SubtitleRemoveSchema, SubtitleRetimeSchema, SubtitleQueueSchema, SubtitleSearchSchema, VideoAppRequestMessage } from "@vid/common";
import { subscribeToSubtitles, subtitleDownloadService } from "../subtitle/subtitle-download.service";

export class SubtitleHandler {
    @WebSocketAction("subtitles_subscribe", { authenticate: true })
    public subscribe(wsDetails: WebSocketDetails) {
        return subscribeToSubtitles(wsDetails.socket);
    }

    @WebSocketAction("subtitle_search", { authenticate: true, schema: SubtitleSearchSchema })
    public search(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"subtitle_search">) {
        return subtitleDownloadService.search(message.payload.item, message.payload.language);
    }

    @WebSocketAction("subtitle_queue", { authenticate: true, schema: SubtitleQueueSchema })
    public queue(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"subtitle_queue">) {
        return subtitleDownloadService.queue(message.payload.entries);
    }

    @WebSocketAction("subtitle_cancel", { authenticate: true, schema: SubtitleDownloadSchema })
    public cancel(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"subtitle_cancel">) {
        subtitleDownloadService.cancel(message.payload.id);
        return {};
    }

    @WebSocketAction("subtitle_retry", { authenticate: true, schema: SubtitleDownloadSchema })
    public retry(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"subtitle_retry">) {
        subtitleDownloadService.retry(message.payload.id);
        return {};
    }

    @WebSocketAction("subtitle_clear_done", { authenticate: true })
    public clearDone() {
        subtitleDownloadService.clearDone();
        return {};
    }

    @WebSocketAction("subtitle_lines", { authenticate: true, schema: SubtitleLinesSchema })
    public lines(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"subtitle_lines">) {
        return subtitleDownloadService.lines(message.payload.item, message.payload.language);
    }

    @WebSocketAction("subtitle_retime", { authenticate: true, schema: SubtitleRetimeSchema })
    public async retime(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"subtitle_retime">) {
        await subtitleDownloadService.retime(message.payload);
        return {};
    }

    @WebSocketAction("subtitle_remove", { authenticate: true, schema: SubtitleRemoveSchema })
    public async remove(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"subtitle_remove">) {
        await subtitleDownloadService.remove(message.payload.item, message.payload.language);
        return {};
    }

    @WebSocketAction("subtitle_cues", { authenticate: true, schema: SubtitleCuesSchema })
    public cues(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"subtitle_cues">) {
        return subtitleDownloadService.cues(message.payload.item, message.payload.language);
    }

    @WebSocketAction("subtitle_edit", { authenticate: true, schema: SubtitleEditSchema })
    public async edit(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"subtitle_edit">) {
        await subtitleDownloadService.edit(message.payload);
        return {};
    }
}
