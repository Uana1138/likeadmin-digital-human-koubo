import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { compilePackaging, components, cueTime } from '../src/packaging.mjs';
import { linScene, orderRelay, styleOverlays } from '../src/editing.mjs';
import { editorialTime, timedDemo } from '../src/advanced-editing.mjs';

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
  const repeated = { segs: [{ id: 's1', start: 0, end: 4, text: '点开设置，再返回设置', chars: { 2: .4, 8: 2.6 } }] };
  assert.equal(cueTime('s1:设置#2', repeated), 2.6);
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

test('screenshot-only tutorials get a callout and editorial defaults respect existing overrides', () => {
  const photographed = [{ ...scenes[0], demo: '', asset: 'media/screenshot.jpg', callout: '打开设置', calloutAt: 2.45 }, scenes[1]];
  const callout = compile('D', { scenes: photographed }).find(item => item.use === 'CalloutPill');
  assert.deepEqual([callout.text, callout.at], ['打开设置', 2.45]);
  const editorial = styleOverlays({ style: 'B', preset: presets.B, timeline, scenes: [
    { ...scenes[0], id: 's1', text: '第一段先看界面' },
    { ...scenes[1], id: 's2', text: '现在只要¥99' },
  ] });
  assert.equal(editorial.find(item => item.use === 'NumberSpike').text, '¥99');
  assert.ok(compile('B', { editorial }).some(item => item.use === 'NumberSpike'));
  assert.ok(!compile('B', { editorial, saved: { mode: 'merge', remove: ['NumberSpike'] } }).some(item => item.use === 'NumberSpike'));
  assert.deepEqual(compile('B', { editorial, edit: { pack: [] } }), []);
  const chart = linScene({ ...scenes[0], figures: [{ label: '第一组', value: 0 }, { label: '第二组', value: 8 }] }, '对比');
  assert.deepEqual([chart.type, chart.bars, chart.pip], ['bars', [['第一组', 0], ['第二组', 8]], 'rect-r']);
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

test('advanced formulas, demos and sales beats use the same aligned clock', () => {
  const scene = { ...scenes[0], id:'s1', text:'第一段先看界面' };
  const formula = linScene({ ...scene, math:{ mode:'formula', terms:[
    {text:'A',label:'起点'}, {text:'B',label:'系数',op:'×',cue:{word:'界面'}},
  ] } }, '公式', timeline);
  assert.equal(formula.type,'formula2');
  assert.deepEqual(formula.terms.map(({op,at})=>[op,at]),[[undefined,0],['×',1.6]]);
  const demo = timedDemo(scene,[{mode:'code',text:'step()',label:'示例'},
    {mode:'diagram',nodes:['输入','输出'],label:'流程',cue:{word:'界面'}}],timeline);
  assert.deepEqual(demo.map(({at,until})=>[at,until]), [[0,1.6],[1.6,5]]);
  const sale = { ...scene, saleBeats:[{kind:'question',text:'有什么不同？'},
    {kind:'offer',text:'¥9.90',original:'¥19.90',cue:{word:'界面'}}, {kind:'action',text:'查看详情'}] };
  const pack = styleOverlays({style:'B',preset:presets.B,scenes:[sale],timeline,strength:'热闹'});
  assert.deepEqual(pack.map(row=>row.use),['Danmaku','NumberSpike','GlitchInterstitial']);
  assert.deepEqual([pack[1].at,pack[1].y,pack[1].text],[1.6,.28,'¥9.90']);
  assert.ok(pack.every((row,i)=>i===0 || pack[i-1].until<=row.at));
  assert.ok(pack.at(-1).until<=scene.b);
  assert.equal(editorialTime({ id:'s1', substitutions:{'九块九':'¥9.90'} },
    { segs:[{ id:'s1',start:0,end:5,text:'现在只要¥9.90',chars:{4:2.15} }] },{word:'九块九'},0),2.15);
  const script = [{id:'a',t:'Bienvenue'},{id:'b',t:'Hello'}];
  assert.deepEqual(orderRelay({style:'E',order:['b','a']},'E',script).map(row=>row.id),['b','a']);
  assert.equal(orderRelay({style:'E',order:['b','missing']},'E',script),script);
  assert.equal(orderRelay({style:'E',order:['b','a']},'D',script),script);
});
