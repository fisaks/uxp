import { createSlice } from "@reduxjs/toolkit";
import { AdminAppMeta, NavigationRoute, NavigationTags, SettingsAppMeta, SystemAppMeta } from "@uxp/common";
import { fetchNavigation } from "./navigationThunk";

export type NavigationState = {
    routes: NavigationRoute[];
    tags: NavigationTags;
    system: SystemAppMeta[];
    settings: SettingsAppMeta[];
    admin: AdminAppMeta[];
    pageLookup: Record<string, NavigationRoute["page"]>;
};

const initialState: NavigationState = {
    routes: [],
    pageLookup: {},
    tags: {},
    system: [],
    settings: [],
    admin: []
};

const navigationSlice = createSlice({
    name: "navigation",
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        builder.addCase(fetchNavigation.fulfilled, (state, action) => {
            state.routes = action.payload.routes ?? [];
            state.tags = action.payload.tags ?? {};
            state.system = action.payload.system ?? [];
            state.settings = action.payload.settings ?? [];
            state.admin = action.payload.admin ?? [];
            action.payload.routes.forEach((route) => {
                if (route.page?.identifier) {
                    state.pageLookup[route.page.identifier] = route.page;
                }
            });
        });
    },
});

export default navigationSlice.reducer;
