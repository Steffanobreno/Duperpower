// Talking to the website that shows the booking page in a frame (/book?embed=1).
// The messages carry nothing about the client, and only sites allowed in next.config.ts can
// frame the page, so any parent may read them. Other pages ignore all of this.

export type EmbedMessage =
  | { type: "fino:booking-ready" } // the form can be used
  | { type: "fino:booking-height"; height: number } // how tall the content is
  | { type: "fino:booking-step" }; // another screen: show its top

export const inFrame = () => window.parent !== window;

export function tellSite(message: EmbedMessage) {
  if (inFrame()) window.parent.postMessage(message, "*");
}
