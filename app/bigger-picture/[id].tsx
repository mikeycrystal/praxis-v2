import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useBiggerPictureFlag } from '../hooks/useBiggerPictureFlag';
import { loadStory } from '../lib/biggerPicture';
import { BiggerPictureGraph } from '../components/bigger-picture/BiggerPictureGraph';
import { trackEvent } from '../lib/analytics';

export default function BiggerPictureScreen() {
  const { id, preview } = useLocalSearchParams<{ id: string; preview?: string }>();
  const enabled = useBiggerPictureFlag();
  const [story,setStory]=useState<Awaited<ReturnType<typeof loadStory>>|undefined>();
  const [failed,setFailed]=useState(false);
  const isPreview=__DEV__&&preview==='1';
  useEffect(()=>{if(!id)return;let alive=true;void loadStory(id).then(value=>{if(alive){setStory(value??undefined);setFailed(!value);}}).catch(()=>{if(alive)setFailed(true);});return()=>{alive=false;};},[id]);
  useEffect(()=>{if(isPreview)return;const timer=setTimeout(()=>{if(!enabled)router.back();},800);return()=>clearTimeout(timer);},[enabled,isPreview]);
  useEffect(()=>{void trackEvent('page_view',{page:'bigger_picture'});},[]);
  if(!isPreview&&!enabled)return <View style={{flex:1,backgroundColor:'#F7F3EA'}}/>;
  const close = () => { if (router.canGoBack()) router.back(); else router.replace('/'); };
  if(!story)return <View style={{flex:1,backgroundColor:'#F7F3EA',alignItems:'center',justifyContent:'center',gap:12}}>{failed?<><Text style={{color:'#625A51'}}>Couldn't load this story map.</Text><TouchableOpacity onPress={close}><Text style={{color:'#D9802E',fontWeight:'700'}}>Close</Text></TouchableOpacity></>:<ActivityIndicator color="#D9802E"/>}</View>;
  return <BiggerPictureGraph story={story} articleId={id} onClose={close}/>;
}
