import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import { AgentDriveSchema, AgentIdentifySchema, AgentParamsSchema, VideoAppRequestMessage } from "@vid/common";
import { agentService } from "../agent/agent.service";

export class AgentHandler {
    @WebSocketAction("agents_subscribe", { authenticate: true })
    public subscribe(wsDetails: WebSocketDetails) {
        return agentService.subscribe(wsDetails.socket);
    }

    @WebSocketAction("agent_accept", { authenticate: true, roles: ["admin"], schema: AgentParamsSchema })
    public accept(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_accept">) {
        return agentService.accept(message.payload.id);
    }

    @WebSocketAction("agent_revoke", { authenticate: true, roles: ["admin"], schema: AgentParamsSchema })
    public revoke(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_revoke">) {
        return agentService.revoke(message.payload.id);
    }

    @WebSocketAction("agent_eject", { authenticate: true, schema: AgentDriveSchema })
    public eject(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_eject">) {
        agentService.eject(message.payload.id, message.payload.drive);
        return {};
    }

    @WebSocketAction("agent_scan", { authenticate: true, schema: AgentDriveSchema })
    public scan(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_scan">) {
        agentService.scan(message.payload.id, message.payload.drive);
        return {};
    }

    @WebSocketAction("agent_identify", { authenticate: true, schema: AgentIdentifySchema })
    public async identify(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_identify">) {
        await agentService.identifyAgain(message.payload.id, message.payload.drive, message.payload.query);
        return {};
    }
}
