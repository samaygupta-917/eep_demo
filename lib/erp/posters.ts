// Campaign posters: a celebration picture with words on top that the owner types straight onto it.
// The pictures live in public/posters/. To add your own, drop a .jpg there and list it in PICTURES.

import type { Offer } from "./engage";

export interface Poster {
  /** picture: a file in /posters/ or an uploaded image (data URL) */
  bg: string;
  headline: string;
  sub: string;
  /** the offer in big letters; "{offer}" fills in the campaign's offer */
  badge: string;
  footer: string;
  place: "top" | "middle" | "bottom";
  ink: "light" | "dark" | "gold";
}

export interface PosterPicture {
  src: string;
  label: string;
  /** a pale picture: dark words read better on it */
  pale?: boolean;
  /** occasions it suits (occasion keys); "any" = good for every day */
  for: string[];
}

export const PICTURES: PosterPicture[] = [
  { src: "/posters/confetti.jpg", label: "Confetti", for: ["any", "newyear", "holi"] },
  { src: "/posters/balloons.jpg", label: "Balloons", for: ["any", "mothers"] },
  { src: "/posters/fireworks.jpg", label: "Fireworks", for: ["newyear", "canada", "lunar"] },
  { src: "/posters/gold-sparkle.jpg", label: "Gold sparkle", for: ["any", "newyear", "boxing"] },
  { src: "/posters/streamers.jpg", label: "Streamers", pale: true, for: ["any"] },
  { src: "/posters/party-lights.jpg", label: "Party lights", for: ["any", "christmas"] },
  { src: "/posters/gifts.jpg", label: "Gifts", for: ["any", "christmas", "boxing"] },
  { src: "/posters/christmas.jpg", label: "Christmas", for: ["christmas"] },
  { src: "/posters/snowy-night.jpg", label: "Snowy night", for: ["christmas", "newyear"] },
  { src: "/posters/lanterns.jpg", label: "Lanterns", for: ["lunar"] },
  { src: "/posters/hearts.jpg", label: "Hearts", for: ["valentine", "mothers"] },
  { src: "/posters/holi-colours.jpg", label: "Holi colours", pale: true, for: ["holi"] },
  { src: "/posters/easter-eggs.jpg", label: "Easter eggs", pale: true, for: ["easter"] },
  { src: "/posters/flowers.jpg", label: "Flowers", pale: true, for: ["mothers", "easter", "valentine"] },
  { src: "/posters/maple-red.jpg", label: "Maple leaves", pale: true, for: ["canada"] },
  { src: "/posters/autumn-leaves.jpg", label: "Autumn leaves", for: ["thanksgiving"] },
];

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** a random picture for the occasion (or any celebration), never the one already showing */
export function randomPicture(occasion?: string, not?: string) {
  const fit = PICTURES.filter((p) => p.for.includes(occasion || "any") && p.src !== not);
  return pick(fit.length ? fit : PICTURES.filter((p) => p.src !== not));
}

export const inkFor = (bg: string): Poster["ink"] =>
  PICTURES.find((p) => p.src === bg)?.pale ? "dark" : "light";

/** a ready poster for a campaign: the title big, one short line from the message, the offer and the code */
export function newPoster(c: { title: string; message: string; offer: Offer; occasion?: string }): Poster {
  const pic = randomPicture(c.occasion);
  const line =
    c.message
      .replace(/^(hi|hello|hey)?\s*\{name\}[,!:]?\s*/i, "")
      .split(/(?<=[.!?])\s/)[0]
      ?.trim() ?? "";
  const hasCode = c.offer.kind !== "none" && c.offer.kind !== "points";
  return {
    bg: pic.src,
    headline: c.title || "Something to celebrate",
    sub: line.length > 70 ? "" : line.charAt(0).toUpperCase() + line.slice(1),
    badge: c.offer.kind === "none" ? "" : "{offer}",
    footer: hasCode ? "Use code {code} · {company}" : "{company}",
    place: "middle",
    ink: pic.pale ? "dark" : "light",
  };
}

/** the words of a poster as plain text, for SMS (which can't carry a picture) */
export const posterText = (p: Poster) =>
  [p.headline, p.sub, p.badge, p.footer].filter((x) => x.trim()).join("\n");
