import { TagCount, TagIdParams, TagIdParamsSchema, TimelinePhoto } from "@pic/common";
import { Route, UseQueryRunner } from "@uxp/bff-common";
import { FastifyRequest } from "fastify";
import { tagService } from "../library/tag.service";

export class TagsController {
    /** Every tag in use, with the number of photos, by name. */
    @Route("get", "/tags", { authenticate: true })
    @UseQueryRunner()
    async getTags(): Promise<TagCount[]> {
        return tagService.getTags();
    }

    @Route("get", "/tags/:id/photos", { authenticate: true, schema: TagIdParamsSchema })
    @UseQueryRunner()
    async getTaggedPhotos(req: FastifyRequest<{ Params: TagIdParams }>): Promise<{ tag: { id: number; name: string }; photos: TimelinePhoto[] }> {
        return tagService.getTaggedPhotos(req.params.id);
    }
}
