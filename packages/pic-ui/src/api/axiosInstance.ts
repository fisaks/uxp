import { createRefreshingAxios } from "@uxp/ui-lib";

// No fixed baseURL: it is set in each request.
export default createRefreshingAxios();
