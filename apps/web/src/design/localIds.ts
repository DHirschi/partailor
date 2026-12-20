/** Small Partailor Online constants that the always-loaded code needs without loading the in-browser AI. */

/** OpenAI-compatible services that accept requests from a web page (CORS). Others need Partailor Server. */
export const ONLINE_OPENAI_HOSTS = ["https://api.openai.com/v1", "https://openrouter.ai/api/v1"] as const;

export const LOCAL_JOB_PREFIX = "local-";

/** Design turns that run in this page (Partailor Online) rather than on a server. */
export const isLocalJob = (jobId: string) => jobId.startsWith(LOCAL_JOB_PREFIX);
