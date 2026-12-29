import { PIC_END_CARD_DEFAULT, PicEndCardSettings, PicEndCardSettingsResponse } from "@pic/common";
import { picSettingsRepo } from "../db/repositories";

const ROW_ID = 1;

/** Settings of the whole install, set by an admin. */
class PicSettingsService {
    /** The text of the end card as templates; the neutral English text until an admin sets one. */
    async getEndCard(): Promise<PicEndCardSettingsResponse> {
        const row = await picSettingsRepo().findOneBy({ id: ROW_ID });
        if (row?.endCardTitle == null) return { ...PIC_END_CARD_DEFAULT, isDefault: true };
        return { title: row.endCardTitle, subline: row.endCardSubline ?? "", isDefault: false };
    }

    async setEndCard(settings: PicEndCardSettings): Promise<PicEndCardSettingsResponse> {
        await picSettingsRepo().save({ id: ROW_ID, endCardTitle: settings.title.trim(), endCardSubline: settings.subline.trim() });
        return this.getEndCard();
    }

    /** Back to the neutral English text. */
    async resetEndCard(): Promise<PicEndCardSettingsResponse> {
        await picSettingsRepo().save({ id: ROW_ID, endCardTitle: null, endCardSubline: null });
        return this.getEndCard();
    }
}

export const picSettingsService = new PicSettingsService();
