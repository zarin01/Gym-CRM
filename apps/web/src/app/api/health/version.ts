/** Short commit id of this deploy, if the host provides one. Safe to show publicly. */
export const deployVersion = () => (process.env.APP_VERSION || process.env.VERCEL_GIT_COMMIT_SHA || "dev").slice(0, 12);
