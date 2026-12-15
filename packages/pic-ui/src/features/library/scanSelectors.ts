import type { RootState } from "../../app/store";

export const selectScanState = (root: RootState) => root.scan.state;
