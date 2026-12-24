import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { compilePackaging, components, cueTime } from '../src/packaging.mjs';

const file = relative => new URL('../skills/digital-human-koubo/' + relative, import.meta.url);
const presets = JSON.parse(await readFile(file('references/packaging-presets.json'),'utf8'));
const timeline = {
  total: 10,
  segs: [
    { id:'s1', start:0, end:5, text:'第一段先看界面', chars:{0:0,1:.15,5:1.6,6:2} },
    { id:'s2', start:5, end:10, text:'😀 Hello, world.', chars:{2:5.25,3:5.34,9:6.2} },
  ],
};
const scenes = [
  { a:0,b:5,heading:'打开工作台',bullets:['查看进度'],language:'zh',host:'林青',demo:'open()',asset:'' },
  { a:5,b:10,heading:'确认设置',bullets:['保存'],language:'en',host:'Alex',demo:'save()',asset:'' },
];
const compile = (style, options = {}) => compilePackaging({ preset:presets[style].default_overlays, timeline, title:'工作台演示', scenes, edit:{}, ...options });

test('keywords resolve against the aligned transcript including character offsets in bilingual scripts', () => {
  assert.equal(cueTime('s2:hello',timeline),5.25);
  assert.equal(cueTime('2:world',timeline),6.2);
  assert.equal(cueTime('s2:',timeline),5);
  assert.equal(cueTime('@s2:end',timeline),10);
  assert.throws(()=>cueTime('s2:missing',timeline),/找不到/);
  assert.throws(()=>cueTime('s4:hello',timeline),/不存在/);
  const pack=compile('D',{saved:{mode:'replace',components:[{use:'ProgressTracker',at:'s1:',until:'s2:end',stepAt:['s1:界面','s2:Hello']}] }});
  assert.deepEqual(pack,[{use:'ProgressTracker',at:0,until:10,stepAt:[1.6,5.25]}]);
});

test('styles pick distinct opening and recurring options and retain explicit legacy packaging', () => {
  assert.ok(compile('A').some(row=>row.use==='ProgressChapters'));
  assert.ok(compile('B').some(row=>row.use==='TiltLine'));
  assert.ok(compile('C').some(row=>row.use==='SpecCard'));
  assert.ok(compile('D').some(row=>row.use==='CalloutPill'));
  assert.ok(!compile('D').some(row=>row.use==='ProgressTracker'));
  assert.ok(compile('E').some(row=>row.use==='TypedNameTag'&&row.name==='Alex'&&row.x>650));
  assert.deepEqual(compile('C',{edit:{pack:[]}}),[]);
  assert.ok(!compile('D',{saved:{mode:'merge',remove:['SearchTyping']}}).some(row=>row.use==='SearchTyping'));
  assert.throws(()=>compile('D',{saved:{mode:'replace',components:[{use:'SlamText',at:'s2:end',until:'s2:'}]}}),/结束时间/);
});

test('a manually added chapter can specify only its start and stays inside the segment', () => {
  const scene = { a: 0, b: 3, heading: 'Setup' };
  const timeline = { total: 3, segs: [{ id: 's1', start: 0, end: 3, text: 'Setup' }] };
  const [chapter] = compilePackaging({ preset: {}, timeline, title: 'Setup', scenes: [scene], edit: {},
    saved: { mode: 'replace', components: [{ use: 'ChapterCard', at: 's1:', title: 'Setup' }] } });
  assert.deepEqual([chapter.at, chapter.until], [0, 2.2]);
});

test('every component has a viewable example in the bundled gallery', async () => {
  const catalog=JSON.parse(await readFile(file('assets/packaging/index.json'),'utf8'));
  for(const name of components){
    const entry=catalog.entries[name];
    assert.ok(entry,name);
    const image=await readFile(file('assets/packaging/each/'+entry.sample+'.jpg'));
    assert.deepEqual(image.subarray(0,3),Buffer.from([255,216,255]),name);
  }
});
