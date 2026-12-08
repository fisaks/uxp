import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import { subscribeToResume } from "../resume/resume.service";

export class ResumeHandler {
    @WebSocketAction("resume_subscribe", { authenticate: true })
    public subscribe(wsDetails: WebSocketDetails) {
        return subscribeToResume(wsDetails.socket);
    }
}
