/** A name that is safe as a file name on every file system. */
export const safeName = (name: string) => name.replace(/[/\\:*?"<>|]/g, " ").replace(/\s{2,}/g, " ").trim();
