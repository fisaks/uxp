import path from "path";
import { homeVideoConfig } from "../home-video/home-video.config";

export const resumeConfig = {
    /** Where each user stopped in the films and episodes. */
    file: path.join(homeVideoConfig.cacheDir, "resume.json"),
};
