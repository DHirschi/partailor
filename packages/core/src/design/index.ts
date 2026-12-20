/**
 * The AI design loop, shared by Partailor Server (Node) and Partailor Online (browser): Claude or an
 * OpenAI-compatible model writes OpenSCAD, the caller renders it, previews go back to the model.
 * A separate entry point, so the rest of core does not pull in the Anthropic SDK.
 */
export * from "./agent.js";
export * from "./openai.js";
export * from "./errors.js";
export * from "./preview.js";
export * from "./models.js";
export * from "./spend.js";
