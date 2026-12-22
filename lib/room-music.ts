import type { StoryData } from './story-schema';

export type Track = NonNullable<StoryData['music']>;

const chords = {
  C:[48,55,60,64], G:[43,55,59,62], Am:[45,52,57,60], F:[41,53,57,60],
  Dm:[50,57,62,65], Em:[40,52,55,59], G7:[43,53,59,62], Fmaj:[41,52,57,60],
};

type Score = {
  title:string; mood:string; beat:number; sound:'sine'|'triangle';
  harmony:(keyof typeof chords)[]; melody:number[][];
};

// Each bar has six or eight steps. A rest lets the previous note decay.
export const scores: Record<Track, Score> = {
  walk:{
    title:'산책 가는 길',mood:'통통 튀는 실로폰',beat:.29,sound:'triangle',
    harmony:['C','G','Am','G','F','C','Dm','G7'],
    melody:[
      [72,76,79,81,79,76,74,0],[72,74,76,79,76,74,72,0],
      [69,72,76,79,81,79,76,72],[74,76,74,71,72,0,0,0],
      [77,0,76,77,81,79,77,0],[76,79,84,0,83,79,76,0],
      [74,77,81,0,79,0,77,74],[71,0,74,76,79,0,0,0]
    ],
  },
  dream:{
    title:'달빛 오르골',mood:'잠들기 전 잔잔한 종소리',beat:.5,sound:'sine',
    harmony:['C','Fmaj','C','G','Am','Em','Fmaj','G7'],
    melody:[
      [67,72,76,0,74,71,67,0],[69,72,77,76,74,0,0,0],
      [67,72,76,79,81,79,76,0],[74,71,67,71,72,0,0,0],
      [69,72,76,0,79,81,76,0],[71,74,79,0,76,0,71,0],
      [69,0,72,0,77,76,72,0],[71,0,74,0,67,0,0,0]
    ],
  },
  waltz:{
    title:'일요일의 왈츠',mood:'사뿐사뿐 세 박자',beat:.32,sound:'sine',
    harmony:['C','G','F','G','Am','Em','Dm','G7'],
    melody:[
      [72,76,79,84,83,81],[79,76,72,74,76,77],[79,77,76,74,72,69],[67,71,74,72,0,0],
      [76,0,81,79,76,72],[71,74,76,79,0,0],[77,0,81,84,81,77],[74,0,71,67,0,0]
    ],
  },
  rain:{
    title:'빗방울 우체국',mood:'창가에 떨어지는 맑은 물방울',beat:.38,sound:'sine',
    harmony:['Dm','Am','Fmaj','Em','Dm','Fmaj','C','G7'],
    melody:[
      [81,0,77,0,0,76,74,0],[72,0,69,0,76,0,0,0],
      [77,0,81,0,0,79,76,0],[71,0,67,0,64,0,0,0],
      [74,0,77,0,0,81,84,0],[83,0,81,0,79,0,76,0],
      [79,0,76,0,0,72,69,0],[67,0,71,0,74,0,0,0]
    ],
  },
  picnic:{
    title:'도토리 소풍',mood:'들썩들썩 가벼운 행진곡',beat:.23,sound:'triangle',
    harmony:['F','C','G','Am','F','C','Dm','G'],
    melody:[
      [69,0,72,0,77,77,0,79],[76,0,72,0,67,0,67,0],
      [71,0,74,0,79,79,0,81],[76,0,72,0,69,0,0,0],
      [72,0,77,0,81,81,79,77],[76,0,79,0,84,0,0,0],
      [81,81,79,77,74,0,72,0],[71,74,79,0,67,0,0,0]
    ],
  },
  night:{
    title:'별빛 기차',mood:'포근하게 번지는 밤의 화음',beat:.42,sound:'sine',
    harmony:['Am','Fmaj','C','G','Am','Em','Fmaj','G7'],
    melody:[
      [76,0,0,72,69,0],[72,0,0,69,65,0],[67,0,72,0,76,0],[74,0,0,0,0,0],
      [81,0,0,79,76,0],[79,0,0,76,71,0],[69,0,72,0,76,0],[74,0,0,71,0,0]
    ],
  },
};

export const tracks = Object.keys(scores) as Track[];

// Schedule against the audio clock, not UI render time. Limit each lookahead
// to a few steps so switching tracks never leaves a whole song queued.
export function playScore(ctx: AudioContext, output: AudioNode, track: Track, level: number) {
  const score=scores[track], bar=score.melody[0].length;
  const master=ctx.createGain();
  master.gain.value = level/100;
  master.connect(output);
  function note(pitch:number,when:number,strength:number,duration:number,tone:OscillatorType='sine'){
    const voice=ctx.createOscillator(), envelope=ctx.createGain();
    voice.type=tone;
    voice.frequency.setValueAtTime(440*2**((pitch-69)/12),when);
    envelope.gain.setValueAtTime(0,when);
    envelope.gain.linearRampToValueAtTime(strength,when+(track==='night' ? .08 : .012));
    envelope.gain.exponentialRampToValueAtTime(.0001,when+duration);
    voice.connect(envelope).connect(master);
    voice.start(when);
    voice.stop(when+duration+.02);
  }
  let step=0,next=ctx.currentTime+.025;
  function schedule(){
    if(ctx.state==='closed')return;
    next=Math.max(ctx.currentTime,next);
    while(next<ctx.currentTime+.48) {
      const i=Math.floor(step/bar)%score.melody.length,j=step%bar;
      const chord=chords[score.harmony[i]];
      const pitch=score.melody[i][j];
      const duration=score.beat*(track==='night'?8:track==='dream'?5:3);
      if(pitch){
        note(pitch,next,j%2 ? .139 : .17,duration,score.sound);
        note(pitch+12,next+.007,track==='rain' ? .044 : .019,duration*.69);
      }
      if(j===0 || j===4&&bar===8)note(chord[0]+(j===4?7:0),next,.12,score.beat*5);
      if(track==='waltz'||track==='picnic'){
        if(j%2===0 && j!==0)chord.slice(1).forEach(n=>note(n,next,.04,score.beat*2.5));
      }else if(track==='night'){
        if(j===0)chord.slice(1).forEach(n=>note(n,next,.05,score.beat*11));
      }else if(j%2===1)note(chord[1+Math.floor(j/2)%3],next,.068,score.beat*4);
      step++;next+=score.beat;
    }
  }
  schedule();
  const timer=window.setInterval(schedule,160);
  return {
    volume(value:number){master.gain.setTargetAtTime(value/100,ctx.currentTime,.03)},
    stop(){window.clearInterval(timer);master.disconnect()},
  };
}
