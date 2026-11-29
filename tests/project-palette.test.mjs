import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const context=vm.createContext({});
context.window=context;
for(const filename of ['ui-kit-data.js','ui-kits.js','gallery-references.js','engine.js']){
  vm.runInContext(await readFile(new URL('../dist/'+filename,import.meta.url),'utf8'),context,{filename});
}
const engine=context.OfficeEngine;
const rgb=hex=>hex.slice(1).match(/../g);
const neutral=hex=>new Set(rgb(hex)).size===1;
const palette=p=>Array.from(engine.designs(p,0)[0].colors);

test('guided projects use the same achromatic palette across layouts and in the HTML preview',()=>{
  const project=engine.createProject('카페 메뉴','guided','android');
  assert.equal(project.colorMode,'neutral');
  project.recommendations={topicKeyColor:'#cf310e'};
  for(const batch of [0,1,17]){
    for(const design of engine.designs(project,batch)){
      assert.equal(design.colorMode,'neutral');
      assert.deepEqual(Array.from(design.colors),Array.from(engine.neutralColors));
      assert.ok(design.colors.every(neutral));
    }
  }
  const source=engine.renderArtifact(project);
  assert.ok(source.includes('--accent:'+engine.neutralColors[2]));
  assert.doesNotMatch(source,/#85dbc0|#202523|#7a847e/i);
});

test('each batch presents Flow first and keeps saved IDs and planner slots stable',()=>{
  const project=engine.createProject('책방','guided','web');
  assert.equal(engine.chosenDesign(project).layout,'focus');
  assert.equal(engine.chosenDesign({...project,designIndex:0}).layout,'grid');
  for(const batch of [0,1,19,20,23,499,10000000]){
    const designs=Array.from(engine.designs(project,batch));
    assert.equal(new Set(designs.map(design=>design.layout)).size,5);
    const choices=Array.from(engine.designCandidates(project,batch));
    assert.equal(choices[0].layout,'focus');
    assert.deepEqual(choices.slice(1).map(d=>d.id),designs.filter(d=>d.layout!=='focus').map(d=>d.id));
    for(const choice of choices)assert.equal(engine.chosenDesign({...project,designIndex:choice.id}).layout,choice.layout);
  }
});

test('topic color follows an explicit brief, then the plan, then offline topic evidence',()=>{
  const project=engine.createProject('가계부 지출 내역','auto','web');
  assert.equal(project.colorMode,'topic');
  const finance=palette(project);
  assert.notEqual(finance[2],palette({...project,brief:'텃밭 식물 정원'})[2]);
  assert.deepEqual(palette(JSON.parse(JSON.stringify(project))),finance);
  project.recommendations={topicKeyColor:'#A36DD3'};
  // New automatic projects take a deep brand colour and a tinted page from the accent; earlier ones keep black on white.
  assert.equal(project.paletteVersion,2);
  assert.ok(!neutral(finance[0])&&!neutral(finance[1]));
  const earlier=palette({...project,paletteVersion:undefined});
  assert.ok(earlier.slice(0,2).every(neutral));assert.equal(earlier[2],'#a36dd3');
  const suggested=palette(project);
  assert.equal(suggested[2],'#a36dd3');
  assert.ok(!neutral(suggested[0])&&suggested[0]!==finance[0]);
  assert.equal(palette({...project,brief:'배경은 #fff, 키컬러는 #DE5500으로'})[2],'#de5500');
  assert.equal(palette({...project,brief:'배경은 #fff, 키컬러는 자동으로 골라줘'})[2],'#a36dd3');
  assert.equal(palette({...project,brief:'accent color: #3aF'})[2],'#33aaff');
  assert.equal(palette({...project,brief:'키컬러는 파란색으로'})[2],'#3668c9');
  assert.equal(palette({...project,brief:'키컬러는 초록 말고 기획자가 정해 주세요'})[2],'#a36dd3');
  const unknown=engine.topicPalette({brief:'XYZ',recommendations:{topicKeyColor:'invalid'}});
  assert.ok(unknown.colors.slice(0,2).every(neutral));
  assert.equal(unknown.colors[2],'#576981');
});

test('manual color combinations and earlier saved designs survive selection, render and reload',()=>{
  const old={brief:'프로젝트',mode:'guided',designIndex:0,keyColor:'#85dbc0',generatedHtml:'<!doctype html><html><head><title>기존</title></head><body style="color:tomato">기존 화면</body></html>'};
  assert.deepEqual(palette(old),['#254e45','#eff4ee','#85dbc0']);
  assert.ok(engine.renderArtifact(old).includes('<body style="color:tomato">기존 화면</body>'));
  const project=engine.createProject('메모','guided','ios');
  project.keyColor='#0444bb'; // The original palette API accepts direct explicit overrides.
  assert.equal(palette(project)[2],project.keyColor);
  Object.assign(project,{colorMode:'custom',colorPalette:'mix:0444bb:9'});
  const colors=palette(project);
  assert.deepEqual(colors,Array.from(engine.resolvePalette(project.colorPalette,engine.neutralColors,project.keyColor)));
  assert.deepEqual(palette(JSON.parse(JSON.stringify(project))),colors);
  const cleared={...project,keyColor:null,colorPalette:null,colorMode:'neutral'};
  assert.deepEqual(palette(cleared),Array.from(engine.neutralColors));
});
