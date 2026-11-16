import type { StoryArticle } from "./biggerPicture";
import { getSourceLogo } from "./sourceLogos";

type OutletSpot = {
  name: string;
  x: number;
  y: number;
  logo?: string;
  aliases: string[];
};

export const OUTLET_SPOTS: OutletSpot[] = [
  { name: "Reuters", x: 0, y: 76, logo: "reuters", aliases: ["Reuters"] },
  {
    name: "AP",
    x: 6,
    y: 72,
    logo: "ap",
    aliases: ["Apnews", "Associated Press", "AP"],
  },
  {
    name: "BBC",
    x: -2,
    y: 64,
    logo: "bbc",
    aliases: ["The Bbc", "BBC", "BBC News"],
  },
  {
    name: "NYT",
    x: -14,
    y: 50,
    logo: "nyt",
    aliases: ["The New York Times", "New York Times"],
  },
  { name: "Politico", x: -2, y: 44, logo: "politico", aliases: ["Politico"] },
  { name: "WSJ", x: 22, y: 42, logo: "wsj", aliases: ["Wall Street Journal"] },
  { name: "CNN", x: -18, y: 34, logo: "cnn", aliases: ["Cnn", "CNN"] },
  { name: "Fox News", x: 50, y: 28, logo: "fox", aliases: ["Fox News"] },
  { name: "MSNBC", x: -50, y: 38, logo: "msnbc", aliases: ["MSNBC"] },
  { name: "Vox", x: -50, y: 24, logo: "vox", aliases: ["Vox"] },
  {
    name: "Breitbart",
    x: 60,
    y: -16,
    logo: "breitbart",
    aliases: ["Breitbart"],
  },
  {
    name: "The Atlantic",
    x: -20,
    y: -36,
    logo: "atlantic",
    aliases: ["The Atlantic"],
  },
  {
    name: "National Review",
    x: 46,
    y: -38,
    logo: "nr",
    aliases: ["National Review"],
  },
  { name: "Guardian", x: -55, y: 10, aliases: ["The Guardian"] },
  { name: "HuffPost", x: -70, y: -50, aliases: ["The Huffington Post"] },
  { name: "Wash. Post", x: -30, y: 60, aliases: ["The Washington Post"] },
  { name: "Wash. Examiner", x: 70, y: 10, aliases: ["Washington Examiner"] },
  { name: "The Hill", x: -5, y: 50, aliases: ["The Hill"] },
  { name: "ABC", x: -5, y: 70, aliases: ["Abc News", "ABC News"] },
  { name: "Al Jazeera", x: -20, y: 50, aliases: ["Al Jazeera"] },
  { name: "TIME", x: -20, y: 58, aliases: ["Time"] },
  { name: "Axios", x: 5, y: 65, aliases: ["Axios"] },
  { name: "NY Post", x: 65, y: 40, aliases: ["New York Post"] },
  { name: "NPR", x: 0, y: 70, aliases: ["NPR"] },
  { name: "New Yorker", x: -45, y: 0, aliases: ["New Yorker"] },
  { name: "Fox Business", x: 75, y: -30, aliases: ["Fox Business"] },
  { name: "SCMP", x: 1, y: 57, aliases: ["South China Morning Post"] },
  { name: "DW", x: 3, y: 58, aliases: ["Dw Akademie"] },
  { name: "CBS", x: 2, y: 63, aliases: ["Cbs News"] },
  { name: "NBC", x: 2, y: 55, aliases: ["Nbc News"] },
  { name: "Bloomberg", x: 0, y: 70, aliases: ["Bloomberg"] },
  { name: "France 24", x: 1, y: 54, aliases: ["France 24"] },
  { name: "CBC", x: 4, y: 59, aliases: ["Cbc"] },
  { name: "Globe & Mail", x: -1, y: 66, aliases: ["Theglobeandmail"] },
];

const canonical = (publisher: string) => {
  const name = publisher.toLowerCase().trim();
  return OUTLET_SPOTS.find(
    (spot) =>
      spot.name.toLowerCase() === name ||
      spot.aliases.some((alias) => alias.toLowerCase() === name),
  );
};

export function outletDisplayName(publisher: string) {
  return canonical(publisher)?.name ?? publisher.replace(/^the\s+/i, "");
}

export function shortPersonName(name: string) {
  if (/^xi\s/i.test(name)) return "Xi";
  return name.trim().split(/\s+/).at(-1) ?? name;
}

export function outletNodes(
  publishers: string[],
  articlesByOutlet: Record<string, StoryArticle[]>,
  width: number,
  height: number,
) {
  const names = [...publishers].sort((a, b) => a.localeCompare(b));
  const raw = names.map((name) => {
    const spot = canonical(name);
    return { name, sx: spot?.x ?? 0, sy: spot?.y ?? 50 };
  });
  // Most outlets in a story share a narrow band of the lean map, so stretch the
  // band that is present to fill the canvas while keeping each outlet's
  // relative spot (left stays left, top stays top).
  // Rank-based spread: keeps each outlet's relative order on both axes but
  // spaces them evenly, since real stories bunch into one band of the map.
  const rank = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return (value: number) => {
      if (values.length < 2) return 0.5;
      const first = sorted.indexOf(value);
      const last = sorted.lastIndexOf(value);
      return (first + last) / 2 / (values.length - 1);
    };
  };
  const rankX = rank(raw.map((r) => r.sx));
  const rankY = rank(raw.map((r) => r.sy));
  const spreadX = (value: number) => rankX(value);
  const spreadY = (value: number) => rankY(value);
  const placed = raw.map(({ name, sx, sy }) => {
    const displayName = outletDisplayName(name);
    const chipWidth = getSourceLogo(name)
      ? 44
      : Math.min(150, Math.max(62, displayName.length * 7 + 24));
    return {
      name,
      count: articlesByOutlet[name]?.length ?? 0,
      chipWidth,
      x: width * (0.14 + 0.72 * spreadX(sx)),
      y: height * (0.1 + 0.8 * (1 - spreadY(sy))),
    };
  });
  const obstacles = [
    { x: width / 2, y: height / 2 + 10, radius: 96 }, // story hub + label
    { x: width / 2 + 96, y: height / 2 + 40, radius: 66 }, // "You read this"
  ];
  for (let pass = 0; pass < 40; pass++) {
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i],
          b = placed[j],
          dx = b.x - a.x,
          dy = b.y - a.y;
        const distance = Math.hypot(dx, dy) || 0.01;
        const minDistance = Math.max(56, (a.chipWidth + b.chipWidth) / 2 + 8);
        if (distance < minDistance) {
          const shift = (minDistance - distance) / 2,
            ux = dx / distance,
            uy = dy / distance;
          a.x -= ux * shift;
          a.y -= uy * shift;
          b.x += ux * shift;
          b.y += uy * shift;
        }
      }
    for (const node of placed) {
      for (const hub of obstacles) {
        const hx = node.x - hub.x;
        const hy = node.y - hub.y;
        const hd = Math.hypot(hx, hy) || 0.01;
        const keep = hub.radius + node.chipWidth / 2;
        if (hd < keep) {
          node.x = hub.x + (hx / hd) * keep;
          node.y = hub.y + (hy / hd) * keep;
        }
      }
      const margin = Math.max(34, node.chipWidth / 2 + 10);
      node.x = Math.max(margin, Math.min(width - margin, node.x));
      node.y = Math.max(34, Math.min(height - 34, node.y));
    }
  }
  return placed;
}
