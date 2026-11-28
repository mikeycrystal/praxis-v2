import { useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type GestureResponderEvent } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Line } from 'react-native-svg';
import { router } from 'expo-router';
import { getSourceLogo } from '../../lib/sourceLogos';
import { trackEvent } from '../../lib/analytics';
import { shortPersonName, type BiggerPicture } from '../../lib/biggerPicture';

const corners = [[12.88, 15.08], [79.12, 12.76], [80.96, 45.24], [14.72, 45.24]];
export function BiggerPictureButton({ data, articleId, articleImage, stopFlipPropagation }: {
  data: BiggerPicture; articleId: string; articleImage: string | null | undefined;
  stopFlipPropagation: (event: GestureResponderEvent) => void;
}) {
  const outlets = data.outlets.slice(0, 4).map((name) => ({ name, logo: getSourceLogo(name) }))
    .filter((outlet) => outlet.logo != null).slice(0, 4);
  const people = data.people.slice(0, 2);
  const points = [
    ...outlets.map((_, index) => corners[index]),
    ...people.map((_, index) => [46, index === 0 ? 4.64 : 53.94]),
  ];
  // The map opens from this photo (Ayuka 11/28: "open from that point, not a slide up").
  const photoRef = useRef<View>(null);
  const subtitle = data.outlets.length + ' outlets' +
    (data.people.length ? ' · ' + data.people.map(shortPersonName).join(', ') : '');
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={'See the bigger picture. ' + subtitle}
      activeOpacity={0.85}
      style={s.button}
      onPress={(event) => {
        stopFlipPropagation(event);
        void trackEvent('bigger_picture_open', { article_id: articleId });
        const open = (origin?: { ox: string; oy: string }) =>
          router.push({ pathname: '/bigger-picture/[id]', params: { id: articleId, ...(origin ?? {}), ...(articleImage ? { img: articleImage } : {}) } } as any);
        const node = photoRef.current;
        if (!node) { open(); return; }
        let done = false;
        const fallback = setTimeout(() => { if (!done) { done = true; open(); } }, 120);
        node.measureInWindow((x, y, w, h) => {
          if (done) return;
          done = true; clearTimeout(fallback);
          open(Number.isFinite(x) && Number.isFinite(y) && w > 0 ? { ox: String(Math.round(x + w / 2)), oy: String(Math.round(y + h / 2)) } : undefined);
        });
      }}
    >
      <View style={s.graph} pointerEvents="none">
        <Svg width={92} height={58} style={StyleSheet.absoluteFillObject}>
          {points.map(([x, y], index) => (
            <Line key={index} x1={46} y1={29} x2={x} y2={y}
              stroke="rgba(217,231,255,0.35)" strokeWidth={1} />
          ))}
          <Line x1={46} y1={29} x2={64.4} y2={23.2} stroke="#F2A65A" strokeWidth={1.2} />
        </Svg>
        {outlets.map((outlet, index) => (
          <View key={outlet.name} style={[s.outlet, { left: corners[index][0] - 7.5, top: corners[index][1] - 7.5 }]}>
            <Image source={outlet.logo!} contentFit="contain" style={s.logo} />
          </View>
        ))}
        {people.map((name, index) => (
          <View key={name} style={[s.person, { left: 39, top: (index === 0 ? 4.64 : 53.94) - 7 }]}>
            <Text style={s.initials}>{name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('')}</Text>
          </View>
        ))}
        <View style={s.hub}>
          {data.image ? <Image source={{ uri: data.image }} style={s.photo} /> : null}
        </View>
        <View ref={photoRef} collapsable={false} style={s.article}>
          {articleImage ? <Image source={{ uri: articleImage }} style={s.photo} /> : null}
        </View>
      </View>
      <View style={s.text}>
        <Text style={s.title} numberOfLines={1} ellipsizeMode="tail">See the bigger picture</Text>
        <Text style={s.subtitle} numberOfLines={1} ellipsizeMode="tail">{subtitle}</Text>
      </View>
      <Text style={s.chevron}>›</Text>
    </TouchableOpacity>
  );
}
const s = StyleSheet.create({
  button: { position: 'absolute', left: 20, right: 20, bottom: 20, height: 70,
    borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10, gap: 10, flexDirection: 'row', alignItems: 'center' },
  graph: { width: 92, height: 58 },
  text: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontSize: 15, fontWeight: '800', color: '#F2F7FF' },
  subtitle: { fontSize: 12, fontWeight: '600', color: 'rgba(217,231,255,0.7)' },
  chevron: { fontSize: 26, color: 'rgba(242,247,255,0.6)' },
  outlet: { position: 'absolute', width: 15, height: 15, borderRadius: 7.5,
    backgroundColor: 'white', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  logo: { width: 11, height: 11 },
  person: { position: 'absolute', width: 14, height: 14, borderRadius: 7,
    backgroundColor: '#2E4A2A', borderWidth: 1, borderColor: '#8DAE73',
    alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#CFE3BF', fontSize: 6.5, fontWeight: '800' },
  hub: { position: 'absolute', left: 34, top: 17, width: 24, height: 24,
    borderRadius: 12, borderWidth: 2, borderColor: '#8DAE73', overflow: 'hidden', backgroundColor: '#2E4A2A' },
  article: { position: 'absolute', left: 58.4, top: 17.2, width: 12, height: 12,
    borderRadius: 6, borderWidth: 2, borderColor: '#F2A65A', overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
});
