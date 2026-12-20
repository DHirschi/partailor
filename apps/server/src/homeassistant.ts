/**
 * Running as a Home Assistant add-on (`PARTAILOR_HOME_ASSISTANT=true`, set by the add-on's config.yaml).
 * Home Assistant shows the app in its sidebar through Ingress: its proxy forwards requests from one fixed
 * address after Home Assistant has logged the user in, so those need no Partailor password. Updates come
 * from Home Assistant, not from the update button.
 */
export const INGRESS_ADDRESS = "172.30.32.2";

export const homeAssistant = (env: NodeJS.ProcessEnv = process.env) => env.PARTAILOR_HOME_ASSISTANT === "true";

/** Whether a request came through Home Assistant's Ingress proxy (and so from a logged-in Home Assistant user). */
export function viaIngress(remoteAddress: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return homeAssistant(env) && remoteAddress?.replace(/^::ffff:/, "") === INGRESS_ADDRESS;
}
