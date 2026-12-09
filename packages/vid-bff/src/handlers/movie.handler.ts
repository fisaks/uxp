import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import { MovieCopiesSchema, VideoAppRequestMessage } from "@vid/common";
import { movieService } from "../movie/movie.service";

export class MovieHandler {
    /** The copies of the film now. Changes are pushed to every connection as `movie_copy_state`, so there is nothing to subscribe to. */
    @WebSocketAction("movie_copies", { authenticate: true, schema: MovieCopiesSchema })
    public copies(_wsDetails: WebSocketDetails, message: VideoAppRequestMessage<"movie_copies">) {
        return movieService.copyStates(message.payload.id);
    }
}
