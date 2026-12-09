import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import { MovieCopiesSchema, VideoAppRequestMessage } from "@vid/common";
import { activeAudioCopies } from "../movie/audio-remux";
import { movieService } from "../movie/movie.service";

export class MovieHandler {
    /** The copies of the film now. Changes are pushed to every connection as `movie_copy_state`, so there is nothing to subscribe to. */
    @WebSocketAction("movie_copies", { authenticate: true, schema: MovieCopiesSchema })
    public copies(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"movie_copies">) {
        return movieService.copyStates(message.payload.id);
    }

    /** The copies of all films that are waiting or being made, for the queue page. Changes are pushed as `movie_copy_state`. */
    @WebSocketAction("movie_copy_jobs", { authenticate: true })
    public copyJobs() {
        return activeAudioCopies();
    }
}
