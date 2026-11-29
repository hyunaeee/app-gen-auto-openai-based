import assert from 'node:assert/strict';
import test from 'node:test';
import {job} from '../bridge/jobs.mjs';
import {confirmPlaces, lookupPlaces, placeRequest, readPlaces} from '../bridge/places.mjs';

const elements=[
  {type:'node',id:1,lat:37.559409,lon:126.910112,tags:{name:'한강문고','addr:street':'월드컵로','addr:housenumber':'125','addr:subdistrict':'망원동'}},
  {type:'node',id:2,lat:37.5467433,lon:126.9123456,tags:{name:'양화진 책방'}},
  {type:'way',id:3,center:{lat:37.5561778,lon:126.92},tags:{name:'만유인력'}},
  {type:'node',id:4,lat:37.55,lon:126.93,tags:{name:'한강문고'}},
  {type:'node',id:5,lat:37.55,lon:126.93,tags:{}},
  {type:'node',id:6,tags:{name:'좌표 없는 곳'}},
];
const answer=body=>({ok:true,async text(){return JSON.stringify(body);},body:{async cancel(){}}});

test('real places are requested only for a listed kind of place in a listed district',()=>{
  assert.deepEqual(placeRequest('마포구 동네 책방을 찾아보는 사이트').region,'마포구');
  assert.equal(placeRequest('마포 동네 책방 지도').kind.id,'books');
  assert.equal(placeRequest('전주 카페 투어 앱').region,'전주시');
  assert.equal(placeRequest('부산 빵집 지도').region,'부산광역시');
  // A kind without a district, a district without a kind, and a longer word that only starts the same way ask for nothing.
  assert.equal(placeRequest('동네 책방을 찾아보는 사이트'),null);
  assert.equal(placeRequest('마포구 주민 모임 앱'),null);
  assert.equal(placeRequest('카페 스탬프 앱'),null);
  assert.equal(placeRequest('전주비빔밥 식당 메뉴판'),null);
  assert.equal(placeRequest('대구탕 맛집 메뉴'),null);
});

test('only the fixed kind and district reach the map service, and unusable or repeated entries are dropped',async()=>{
  const calls=[];
  const found=await lookupPlaces('마포구 동네 책방을 찾는 사이트. 내 전화번호는 010-0000-0000',undefined,async(url,init)=>{calls.push([url,decodeURIComponent(init.body)]);return answer({elements});});
  assert.equal(calls.length,1);
  assert.match(calls[0][0],/^https:\/\/overpass-api\.de\//);
  assert.match(calls[0][1],/"name"="마포구"/);assert.match(calls[0][1],/"shop"="books"/);
  assert.doesNotMatch(calls[0][1],/전화|010|사이트/);
  assert.deepEqual(found.places.map(place=>place.name),['한강문고','양화진 책방','만유인력']);
  assert.equal(found.places[0].detail,'망원동 월드컵로 125 · 좌표 37.5594, 126.9101');
  assert.equal(found.places[1].detail,'마포구 · 좌표 37.5467, 126.9123');
  assert.equal(found.places[2].ref,'way/3');
  // A server that fails is skipped. Fewer than three places is not enough for a list, and no request means no lookup.
  let n=0;
  const second=await lookupPlaces('마포구 책방',undefined,async()=>{if(!n++)throw Error('busy');return answer({elements});});
  assert.equal(n,2);assert.equal(second.places.length,3);
  assert.equal(await lookupPlaces('마포구 책방',undefined,async()=>answer({elements:elements.slice(0,2)})),null);
  assert.equal(await lookupPlaces('동네 책방',undefined,async()=>{throw Error('must not be called');}),null);
  assert.equal(readPlaces(null,'마포구').length,0);
});

const screen='책방 목록',name='책방 찾아보기';
const feature={name,screen,actor:'동네 주민',action:'책방을 고른다.',precondition:'목록이 보인다.',outcome:'책방의 위치가 표시된다.',acceptance:['고른 책방의 위치가 보인다.'],sourceIds:[]};
const spec=records=>({name:'마포 책방',audience:'동네 주민',description:'마포구 책방 찾기',screens:[screen],features:[name],userFlow:[{screen,action:'책방을 고른다'},{screen,action:'위치를 확인한다'}],
  featureDetails:[structuredClone(feature)],dataSources:[],sampleData:{reason:'책방 목록과 상세를 확인한다.',collections:[{id:'shops',screen,kind:'detail',saved:'none',records}]}});
const found={kind:{id:'books',label:'서점'},region:'마포구',fetchedAt:'2026-11-30T06:00:00.000Z',places:readPlaces(elements,'마포구')};

test('a planned list is marked real only when every record is a place the launcher read',async()=>{
  const plan=(records,sources=[])=>job('plan',{brief:'마포구 동네 책방을 찾아보는 사이트',sampleDataVersion:1},{findPlaces:async()=>found,
    runModel:async({input,instructions})=>{
      assert.equal(input.verifiedPlaces.places.length,3);assert.equal(input.verifiedPlaces.places[0].lat,undefined);
      assert.match(instructions,/verifiedPlaces/);
      const value=spec(records);value.dataSources=sources;if(sources.length)value.featureDetails[0].sourceIds=sources.map(s=>s.id);
      return {value:{spec:value,questions:[]}};
    }});
  // The planner changed a description. The launcher puts back what it read.
  const real=await plan(found.places.map(({name},i)=>({name,detail:'좋은 책방 '+i,children:[]})));
  assert.deepEqual(real.spec.sampleData.collections[0].records.map(r=>r.detail),found.places.map(p=>p.detail));
  const source=real.spec.dataSources.find(s=>s.id==='osm-places');
  assert.equal(source.status,'verified');assert.match(source.refresh,/^2026-11-30/);assert.match(source.policy,/OpenStreetMap 기여자/);
  assert.deepEqual(real.spec.featureDetails[0].sourceIds,['osm-places']);
  // One invented shop among them leaves the whole list as examples, and a planner cannot claim verification itself.
  const claimed={id:'city-data',name:'구청 자료',url:'',method:'unresolved',fields:['이름'],policy:'확인 필요',refresh:'미정',dedup:'이름',validation:'이름 확인',fallback:'예시 표시',status:'verified'};
  const mixed=await plan([...found.places.slice(0,2).map(({name,detail})=>({name,detail,children:[]})),{name:'지어낸 책방',detail:'없는 곳',children:[]}],[claimed]);
  assert.equal(mixed.spec.dataSources.some(s=>s.id==='osm-places'),false);
  assert.equal(mixed.spec.dataSources[0].status,'connection-needed');
  assert.equal(mixed.spec.sampleData.collections[0].records[2].detail,'없는 곳');
  // Later stages are told which list is real, and a plan without a lookup is told nothing about places.
  for(const kind of ['build','supervise']){
    await job(kind,{brief:'마포구 책방',sampleDataVersion:1,phase:'final',handoffStage:1,html:'<!doctype html><html><head><title>t</title></head><body>t</body></html>',spec:real.spec},{runModel:async({instructions})=>{
      assert.match(instructions,/OpenStreetMap에서 확인한 실제 장소/);
      return {value:kind==='build'?{html:'<!doctype html><html><head><title>t</title></head><body>t</body></html>',acceptanceTests:[{label:'보기',steps:[{action:'click',selector:'#a',value:''},{action:'assertPresent',selector:'#b',value:''}]}]}:{passed:true,summary:'확인',findings:[]}};
    }});
  }
  await job('plan',{brief:'마포구 책방',sampleDataVersion:1},{findPlaces:async()=>null,runModel:async({input,instructions})=>{
    assert.equal(input.verifiedPlaces,undefined);assert.doesNotMatch(instructions,/verifiedPlaces/);
    return {value:{spec:spec(found.places.map(({name,detail})=>({name,detail,children:[]}))),questions:[]}};
  }});
  assert.equal(confirmPlaces(spec([]),null),false);
});
