import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import { AgentEjectSchema, AgentParamsSchema, VideoAppRequestMessage } from "@vid/common";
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

    @WebSocketAction("agent_eject", { authenticate: true, schema: AgentEjectSchema })
    public eject(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"agent_eject">) {
        agentService.eject(message.payload.id, message.payload.drive);
        return {};
    }
}
