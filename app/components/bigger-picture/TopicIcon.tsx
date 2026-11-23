import React, { memo } from "react";
import { Text } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

// Simple line icon picked from the topic name (Ayuka chose option B, 2026-11-22). Unknown topics fall back to "#".
type IconKey = "ballot" | "capitol" | "map" | "scales" | "chart" | "shield" | "globe" | "health" | "leaf" | "chip" | "border" | "badge" | "school" | "ball" | "home" | "news";

const RULES: Array<[IconKey, RegExp]> = [
  ["map", /redistrict|gerrymander|district map/],
  ["ballot", /election|\bvot(e|es|ing|ers?)\b|ballot|campaign|\bprimar(y|ies)\b|midterm|\bpoll(s|ing)?\b|referendum/],
  ["border", /immigra|border|migrant|asylum|deport|refugee|\bvisas?\b|\bice\b/],
  ["chart", /econom|market|\bstocks?\b|inflation|tariff|\btrade\b|\bjobs\b|\blabou?r market|budget|\btax(es)?\b|\bbank|\bfed\b|federal reserve|\bdebt|price|business|\bipo\b|credit|interest rate|monetary|treasury|retail|brand|industry|fashion|luxury|consumer/],
  ["home", /housing|real estate|\brent(s|al|ers)?\b|mortgage|homeless/],
  ["scales", /court|judge|justice|legal|lawsuit|\btrials?\b|indict|ruling|supreme|\bdoj\b|prosecut|prison|death penalty|clemency|pardon|commutation|\blaws?\b/],
  ["badge", /crime|police|policing|shooting|murder|homicide|stabbing|arrest|\bguns?\b|hit-and-run|offen[cs]e|investigation|security|safety/],
  ["shield", /\bwars?\b|warfare|military|defen[cs]e|\barmy\b|troop|conflict|ceasefire|missile|nato|attack|terror/],
  ["globe", /diploma(c|t)|summit|foreign|international|relations|treaty|sanction|alliance|china|russia|ukraine|israel|gaza|iran|europe|pacific|\bun\b|united nations/],
  ["capitol", /congress|senate|\bhouse\b|legislat|lawmaker|parliament|government|white house|administration|cabinet|speaker|politic|\bpart(y|ies)\b|leadership|governor|mayor|executive|bipartisan|progressive|conservative|democrat|republican/],
  ["health", /health|medic|vaccine|disease|hospital|\bdrugs?\b|covid|outbreak|abortion|insurance|cancer|clinical/],
  ["leaf", /climate|environment|energy|weather|\bstorms?\b|hurricane|wildfire|bushfire|flood|emission|\boil\b|\bgas\b|fossil|\bfuel|renewable|habitat|land clearing|wilderness|cop\d/],
  ["chip", /\bai\b|artificial intelligence|\btech|cyber|software|\bchips?\b|semiconductor|internet|social media|\bdata\b|prediction market/],
  ["news", /\bmedia\b|\bpress\b|newspaper|journalis|broadcast|news\b/],
  ["school", /educat|school|universit|college|student/],
  ["ball", /\bsports?\b|sportsbook|\bnfl\b|\bnba\b|\bmlb\b|soccer|football|olympic|championship|world cup|betting/],
];

export function topicIconFor(label: string): IconKey | null {
  const text = label.toLowerCase();
  for (const [key, re] of RULES) if (re.test(text)) return key;
  return null;
}

const P = { fill: "none", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const TopicIcon = memo(function TopicIcon({ label, color = "#B8762C", size = 24 }: { label: string; color?: string; size?: number }) {
  const key = topicIconFor(label);
  if (!key) return <Text style={{ color, fontSize: size * 0.85, fontWeight: "800" }}>#</Text>;
  const s = { ...P, stroke: color };
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    {key === "ballot" && <><Path d="M4 13h16v7H4z" {...s} /><Path d="M8 13V5h8v8" {...s} /><Path d="M10 9l1.5 1.5L14 7.5" {...s} /></>}
    {key === "capitol" && <Path d="M3 20h18M5 20v-7M9 20v-7M15 20v-7M19 20v-7M4 13h16M6 13a6 6 0 0 1 12 0M12 7V4" {...s} />}
    {key === "map" && <><Path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" {...s} /><Path d="M9 4v14M15 6v14" {...s} /></>}
    {key === "scales" && <Path d="M12 4v16M8 20h8M5 8h14M5 8l-2.5 6a2.5 2.5 0 0 0 5 0zM19 8l-2.5 6a2.5 2.5 0 0 0 5 0z" {...s} />}
    {key === "chart" && <Path d="M4 20V4M4 20h16M7 15l4-4 3 3 5-6M16 8h3v3" {...s} />}
    {key === "shield" && <Path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" {...s} />}
    {key === "globe" && <><Circle cx={12} cy={12} r={8.5} {...s} /><Path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z" {...s} /></>}
    {key === "health" && <Path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z" {...s} />}
    {key === "leaf" && <Path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7" {...s} />}
    {key === "chip" && <><Path d="M7 7h10v10H7z" {...s} /><Path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" {...s} /></>}
    {key === "border" && <Path d="M12 3v18M12 6h6l2 2-2 2h-6M12 12H6l-2 2 2 2h6" {...s} />}
    {key === "badge" && <Path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8z" {...s} />}
    {key === "school" && <Path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5M22 9v5" {...s} />}
    {key === "home" && <Path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6" {...s} />}
    {key === "news" && <><Path d="M4 5h13v14H6a2 2 0 0 1-2-2z" {...s} /><Path d="M17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 12h7M7 15h4" {...s} /></>}
    {key === "ball" && <><Circle cx={12} cy={12} r={8.5} {...s} /><Path d="M12 3.5v17M3.5 12h17M6 6c3 3 3 9 0 12M18 6c-3 3-3 9 0 12" {...s} /></>}
  </Svg>;
});
