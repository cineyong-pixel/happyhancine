import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function load(name) {
  const source = await readFile(new URL('./' + name + '.ts', import.meta.url), 'utf8');
  const module = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText.replace("from 'zod'", "from '" + import.meta.resolve('zod') + "'");
  return import('data:text/javascript;base64,' + Buffer.from(module).toString('base64'));
}
const { storySchema } = await load('story-schema');
const { scores, tracks, playScore } = await load('room-music');

test('legacy stories and favorites coexist with shared room decorations', () => {
  const old = { theme:'sunny',music:'walk',cover:'p',photos:[{id:'p',members:['mom']}] };
  assert.deepEqual(storySchema.parse(old),old);
  const changed = { ...old,theme:'snow',frame:'mint',music:'night',
    ornaments:[{ kind:'kitty',x:8,y:12 },{ kind:'gift',x:92,y:88 }],
    photos:[{...old.photos[0],favorite:true}] };
  assert.deepEqual(storySchema.parse(changed),changed);
  for (const patch of [
    {ornaments:[changed.ornaments[0],changed.ornaments[0]]},
    {ornaments:[{kind:'kitty',x:93,y:22}]},
    {ornaments:[{kind:'gift',x:21,y:10}]},
    {ornaments:[{kind:'gift',x:22,y:30.1}]},
    {ornaments:[{kind:'html',x:30,y:50}]},
    {music:'external'}, {photos:[{id:'p',favorite:'yes'}]}
  ]) assert.equal(storySchema.safeParse({...changed,...patch}).success,false);
});

test('every selectable track is playable and schedules a complete repeating score without leaked timers', t => {
  let tick, running = 0;
  t.after(()=>{delete globalThis.window});
  globalThis.window={
    setInterval(fn) { running++;tick=fn;return 1 },
    clearInterval() { running-- }
  };
  assert.ok(tracks.length>=6);
  for(const track of tracks){
    assert.equal(storySchema.safeParse({music:track}).success,true);
    const {melody,beat,harmony}=scores[track];
    assert.equal(melody.length,harmony.length);
    assert.ok(melody.every(row=>row.length===melody[0].length));
    const duration=melody.length*melody[0].length*beat;
    const notes=[];
    const ctx={
      currentTime:0,state:'running',
      createGain(){
        return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}},
          connect(){},disconnect(){}};
      },
      createOscillator(){
        return {frequency:{setValueAtTime(hz){assert.ok(hz>30 && hz<5000)}},
          connect(dest){return dest},start(time){notes.push(time)},stop(){}};
      },
    };
    const player=playScore(ctx,{},track,55);
    player.volume(23);
    while(ctx.currentTime<duration+.1){ctx.currentTime+=.15;tick()}
    assert.ok(notes.length>50);
    assert.ok(notes.some(time=>time>duration));
    player.stop();
    assert.equal(running,0);
  }
});
