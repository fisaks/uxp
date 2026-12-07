import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import {
    DiscChooseSchema,
    AgentDriveSchema,
    DiscIdentifySchema,
    DiscPlanSchema,
    AgentParamsSchema,
    RipItemEditionSchema,
    RipItemSchema,
    RipJobSchema,
    VideoAppRequestMessage,
} from "@vid/common";
import { agentService } from "../agent/agent.service";
import { ripUploadService } from "../agent/rip-upload.service";

export class AgentHandler {
    @WebSocketAction("agents_subscribe", { authenticate: true })
    public subscribe(wsDetails: WebSocketDetails) {
        return agentService.subscribe(wsDetails.socket);
    }

    @WebSocketAction("agent_accept", { authenticate: true, schema: AgentParamsSchema })
    public accept(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_accept">) {
        return agentService.accept(message.payload.id);
    }

    @WebSocketAction("agent_revoke", { authenticate: true, schema: AgentParamsSchema })
    public revoke(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_revoke">) {
        return agentService.revoke(message.payload.id);
    }

    @WebSocketAction("agent_remove", { authenticate: true, schema: AgentParamsSchema })
    public remove(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_remove">) {
        agentService.remove(message.payload.id);
        return {};
    }

    @WebSocketAction("agent_clear_temp", { authenticate: true, schema: AgentParamsSchema })
    public clearTemp(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_clear_temp">) {
        agentService.clearTemp(message.payload.id);
        return {};
    }

    @WebSocketAction("agent_eject", { authenticate: true, schema: AgentDriveSchema })
    public eject(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_eject">) {
        agentService.eject(message.payload.id, message.payload.drive);
        return {};
    }

    @WebSocketAction("agent_close_tray", { authenticate: true, schema: AgentDriveSchema })
    public closeTray(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_close_tray">) {
        agentService.closeTray(message.payload.id, message.payload.drive);
        return {};
    }

    @WebSocketAction("agent_stop", { authenticate: true, schema: AgentParamsSchema })
    public stop(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_stop">) {
        agentService.stopAgent(message.payload.id);
        return {};
    }

    @WebSocketAction("agent_update", { authenticate: true, schema: AgentParamsSchema })
    public update(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_update">) {
        agentService.updateNow(message.payload.id);
        return {};
    }

    @WebSocketAction("disc_scan", { authenticate: true, schema: AgentDriveSchema })
    public scan(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"disc_scan">) {
        agentService.scan(message.payload.id, message.payload.drive);
        return {};
    }

    @WebSocketAction("disc_identify", { authenticate: true, schema: DiscIdentifySchema })
    public async identify(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"disc_identify">) {
        await agentService.identifyAgain(message.payload.id, message.payload.drive, message.payload.query);
        return {};
    }

    @WebSocketAction("disc_choose", { authenticate: true, schema: DiscChooseSchema })
    public async choose(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"disc_choose">) {
        const { id, drive, tmdbId, kind, season } = message.payload;
        await agentService.choose(id, drive, tmdbId, kind, season);
        return {};
    }

    @WebSocketAction("disc_plan", { authenticate: true, schema: DiscPlanSchema })
    public plan(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"disc_plan">) {
        const { id, drive, ...change } = message.payload;
        agentService.updatePlan(id, drive, change);
        return {};
    }

    @WebSocketAction("disc_confirm", { authenticate: true, schema: AgentDriveSchema })
    public confirm(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"disc_confirm">) {
        agentService.confirm(message.payload.id, message.payload.drive);
        return {};
    }

    @WebSocketAction("disc_rip", { authenticate: true, schema: AgentDriveSchema })
    public rip(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"disc_rip">) {
        agentService.rip(message.payload.id, message.payload.drive);
        return {};
    }

    @WebSocketAction("disc_rip_cancel", { authenticate: true, schema: AgentDriveSchema })
    public cancelRip(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"disc_rip_cancel">) {
        agentService.cancelRip(message.payload.id, message.payload.drive);
        return {};
    }

    @WebSocketAction("rip_job_retry", { authenticate: true, schema: RipJobSchema })
    public retryJob(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"rip_job_retry">) {
        agentService.retryJob(message.payload.job);
        return {};
    }

    @WebSocketAction("rip_item_discard", { authenticate: true, schema: RipItemSchema })
    public async discardItem(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"rip_item_discard">) {
        agentService.discardItem(message.payload.job, message.payload.title);
        await ripUploadService.removeItem(message.payload.job, message.payload.title);
        return {};
    }

    @WebSocketAction("rip_item_replace", { authenticate: true, schema: RipItemSchema })
    public async replaceItem(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"rip_item_replace">) {
        agentService.replaceItem(message.payload.job, message.payload.title);
        return {};
    }

    @WebSocketAction("rip_item_add_edition", { authenticate: true, schema: RipItemEditionSchema })
    public async addEditionToItem(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"rip_item_add_edition">) {
        agentService.addEditionToItem(message.payload.job, message.payload.title, message.payload.edition);
        return {};
    }

    @WebSocketAction("rip_item_stop_convert", { authenticate: true, schema: RipItemSchema })
    public stopConvertItem(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"rip_item_stop_convert">) {
        agentService.stopConvertItem(message.payload.job, message.payload.title);
        return {};
    }

    @WebSocketAction("rip_item_reconvert", { authenticate: true, schema: RipItemSchema })
    public async reconvertItem(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"rip_item_reconvert">) {
        agentService.reconvertItem(message.payload.job, message.payload.title);
        await ripUploadService.removeItem(message.payload.job, message.payload.title);
        return {};
    }
}
