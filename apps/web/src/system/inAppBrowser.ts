/**
 * Links opened in Instagram, Facebook, TikTok and similar apps show the page in the app's own browser. Its storage
 * is separate from Safari and Chrome and can be wiped with the app's cache, so parts saved there are easily lost.
 * Detected by the apps' own user-agent tokens; WhatsApp and Mail on the iPhone use a browser view that looks like
 * Safari and cannot be told apart.
 */
const IN_APP = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|musical_ly|BytedanceWebview|trill_|Snapchat|LinkedInApp|Pinterest|\bLine\/|MicroMessenger|; wv\)/;

export function isInAppBrowser(ua: string): boolean {
  return IN_APP.test(ua);
}
