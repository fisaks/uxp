import { Route, Token } from "@uxp/bff-common";
import { ResumeReportParams, ResumeReportRequest, ResumeReportSchema, ResumeState } from "@vid/common";
import { FastifyReply, FastifyRequest } from "fastify";
import { resumeService } from "../resume/resume.service";

export class ResumeController {
    /** Where the logged in user stopped, for the continue. */
    @Route("get", "/resume", { authenticate: true })
    async state(req: FastifyRequest): Promise<ResumeState> {
        return resumeService.state((req.user as Token).username);
    }

    /** The browser tells where the logged in user is in a film or episode: from the inline player, or from the player tab. */
    @Route("put", "/resume/:itemId", { authenticate: true, schema: ResumeReportSchema })
    async report(req: FastifyRequest<{ Params: ResumeReportParams; Body: ResumeReportRequest }>, reply: FastifyReply) {
        resumeService.report((req.user as Token).username, req.params.itemId, req.body);
        return reply.code(204).send();
    }
}
