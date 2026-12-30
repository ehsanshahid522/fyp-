import { useState } from 'react';
import { Image, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { documentImage } from '@/services/client';
import type { Job } from '@/services/types';
import { useAction } from '@/hooks/useResource';
import { Button } from './Button';

function Voice({uri}:{uri:string}) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  return <Button title={status.playing ? 'Pause' : 'Play voice note'} onPress={() => {
    if (status.playing) player.pause();
    else player.play();
  }} />;
}

export function RequestMedia({job}:{job:Job}) {
  const [uri, setUri] = useState('');
  const {busy,run}=useAction();
  const count=job.photoCount || 0;
  return <View>
    {Array.from({length:count+Number(!!job.voiceIncluded)},(_,index)=>
      <Button key={index} variant="text" title={index<count ? 'Photo '+(index+1) : 'Voice note'}
        loading={busy} onPress={()=>run(async()=>{
          setUri(await documentImage('/requests/'+job.id+'/attachments/'+index,index===count));
        })}/>)}
    {uri.startsWith('data:image/') && <Image source={{uri}} style={{height:210}} resizeMode="contain"/>}
    {uri.startsWith('data:audio/') && <Voice uri={uri}/>}
  </View>;
}
