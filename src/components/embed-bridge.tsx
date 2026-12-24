"use client";
import { useEffect } from "react";
import { tellSite } from "@/lib/embed";

/** Tells the website around the booking page when it can be used and how tall it is. */
export function EmbedBridge({ contentId }: { contentId: string }) {
  useEffect(() => {
    // The content, not the page: the page is never shorter than its frame, so it couldn't shrink.
    const content = document.getElementById(contentId)!;
    const sendHeight = () => tellSite({ type: "fino:booking-height", height: Math.ceil(content.getBoundingClientRect().height) });
    const sendAll = () => {
      tellSite({ type: "fino:booking-ready" });
      sendHeight();
    };
    // The website's code may start after this page did: it asks, and hears it all again.
    const onMessage = (e: MessageEvent) => {
      if (e.source === window.parent && e.data?.type === "fino:booking-hello") sendAll();
    };
    window.addEventListener("message", onMessage);
    const sizes = new ResizeObserver(sendHeight);
    sizes.observe(content);
    sendAll();
    return () => {
      window.removeEventListener("message", onMessage);
      sizes.disconnect();
    };
  }, [contentId]);
  return null;
}
