import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Dimensions, StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useBiggerPictureFlag } from '../hooks/useBiggerPictureFlag';
import { loadStory } from '../lib/biggerPicture';
import { BiggerPictureGraph } from '../components/bigger-picture/BiggerPictureGraph';
import { trackEvent } from '../lib/analytics';

const BG = '#F7F3EA';
// Must match BiggerPictureGraph: header 64, SHEET_COLLAPSED 236, center ring 84 at 44% of the map.
const centerY = (height: number, top: number) => {
  const mapHeight = Math.max(330, height - top - 64 - 236 + 24);
  return top + 64 + mapHeight * 0.44 - 6;
};
const OPEN_MS = 340, CLOSE_MS = 260, RING = 84, START = 12;

export default function BiggerPictureScreen() {
  const { id, preview, ox, oy, img } = useLocalSearchParams<{ id: string; preview?: string; ox?: string; oy?: string; img?: string }>();
  const enabled = useBiggerPictureFlag();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { width, height } = Dimensions.get('window');
  const [story,setStory]=useState<Awaited<ReturnType<typeof loadStory>>|undefined>();
  const [failed,setFailed]=useState(false);
  const isPreview=__DEV__&&preview==='1';
  useEffect(()=>{if(!id)return;let alive=true;void loadStory(id).then(value=>{if(alive){setStory(value??undefined);setFailed(!value);}}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;};},[id]);
  useEffect(()=>{if(isPreview)return;const timer=setTimeout(()=>{if(!enabled)router.back();},800);return()=>clearTimeout(timer);},[enabled,isPreview]);
  useEffect(()=>{void trackEvent('page_view',{page:'bigger_picture'});},[]);

  // Bloom (Ayuka 11/28): a cream circle grows from the story photo on the card while the photo
  // flies to the map's center circle; the map's own burst animation then pops people and topics out.
  // Closing shrinks the whole screen back into the photo.
  const origin = ox && oy && Number.isFinite(+ox) && Number.isFinite(+oy) ? { x: +ox, y: +oy } : null;
  const target = { x: width / 2, y: centerY(height, insets.top) };
  const radius = origin ? Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y)) + 4 : 0;
  const reveal = useSharedValue(reduced ? 1 : 0);
  const overlay = useSharedValue(1);
  const shrink = useSharedValue(1);
  const [revealed, setRevealed] = useState(reduced || !origin);
  const [overlayGone, setOverlayGone] = useState(reduced || !origin);
  const closing = useRef(false);
  useEffect(() => {
    if (revealed) return;
    reveal.value = withTiming(1, { duration: OPEN_MS, easing: Easing.out(Easing.cubic) }, (finished) => { if (finished) runOnJS(setRevealed)(true); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!revealed || overlayGone || (!story && !failed)) return;
    overlay.value = withTiming(0, { duration: 160 }, (finished) => { if (finished) runOnJS(setOverlayGone)(true); });
  }, [revealed, overlayGone, story, failed, overlay]);
  const fade = useSharedValue(origin || reduced ? 1 : 0);
  useEffect(() => { if (!origin && !reduced) fade.value = withTiming(1, { duration: 180 }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = useCallback(() => { if (router.canGoBack()) router.back(); else router.replace('/'); }, []);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (!origin || reduced) { leave(); return; }
    shrink.value = withTiming(0, { duration: CLOSE_MS, easing: Easing.in(Easing.cubic) }, (finished) => { if (finished) runOnJS(leave)(); });
  }, [origin, reduced, leave, shrink]);

  const discStyle = useAnimatedStyle((): ViewStyle => ({ opacity: overlay.value, transform: [{ scale: START / 2 / radius + (1 - START / 2 / radius) * reveal.value }] }));
  const photoStyle = useAnimatedStyle((): ViewStyle => {
    const t = reveal.value;
    return { opacity: overlay.value, transform: [
      { translateX: ((origin?.x ?? 0) - target.x) * (1 - t) },
      { translateY: ((origin?.y ?? 0) - target.y) * (1 - t) },
      { scale: START / RING + (1 - START / RING) * t },
    ] };
  });
  const screenStyle = useAnimatedStyle((): ViewStyle => {
    const s = shrink.value;
    if (!origin) return { opacity: fade.value };
    const k = 0.04 + 0.96 * s;
    return {
      opacity: Math.min(1, s * 2.5),
      borderRadius: 40 * (1 - s),
      transform: [{ translateX: (origin.x - width / 2) * (1 - k) }, { translateY: (origin.y - height / 2) * (1 - k) }, { scale: k }],
    };
  });

  const body = !isPreview && !enabled
    ? <View style={{ flex: 1, backgroundColor: BG }} />
    : !story
      ? <View style={{flex:1,backgroundColor:BG,alignItems:'center',justifyContent:'center',gap:12}}>{failed?<><Text style={{color:'#625A51'}}>Couldn't load this story map.</Text><TouchableOpacity onPress={close}><Text style={{color:'#D9802E',fontWeight:'700'}}>Close</Text></TouchableOpacity></>:(revealed?<ActivityIndicator color="#D9802E"/>:null)}</View>
      : <BiggerPictureGraph story={story} articleId={id} onClose={close}/>;

  return <View style={{ flex: 1, backgroundColor: 'transparent' }}>
    <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, screenStyle]}>
      {revealed ? body : null}
    </Animated.View>
    {!overlayGone && origin ? <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[{ position: 'absolute', left: origin.x - radius, top: origin.y - radius, width: radius * 2, height: radius * 2, borderRadius: radius, backgroundColor: BG }, discStyle]} />
      <Animated.View style={[{ position: 'absolute', left: target.x - RING / 2, top: target.y - RING / 2, width: RING, height: RING, borderRadius: RING / 2, borderWidth: 4, borderColor: '#8DAE73', backgroundColor: 'white', padding: 3, overflow: 'hidden' }, photoStyle]}>
        {img ? <Image source={{ uri: img }} cachePolicy="memory-disk" contentFit="cover" style={{ width: '100%', height: '100%', borderRadius: 40 }} /> : null}
      </Animated.View>
    </View> : null}
  </View>;
}
