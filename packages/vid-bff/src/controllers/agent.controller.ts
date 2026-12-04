import { FastifyReply } from "fastify";
import { Route } from "@uxp/bff-common";
import { agentInstallerFile } from "../agent/agent-update";

export class AgentController {
    /** The installer of the rip agent, with the address of this VID inside it. Logged in users only: the agent endpoints themselves are not served here. */
    @Route("get", "/agent-installer", { authenticate: true })
    async getInstaller(_req: unknown, reply: FastifyReply) {
        const { name, stream } = await agentInstallerFile();
        return reply.type("application/octet-stream").header("Content-Disposition", `attachment; filename="${name}"`).send(stream);
    }
}
