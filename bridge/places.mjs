// Real places for a directory-style project, read from OpenStreetMap.
// Only a kind of place and a district from the fixed lists below are sent. No project text leaves this computer.
const kinds=[
  ['books','서점',/서점|책방|북스토어/,'shop','books'],
  ['cafe','카페',/카페|커피숍|커피집/,'amenity','cafe'],
  ['bakery','빵집',/빵집|베이커리|제과점/,'shop','bakery'],
  ['library','도서관',/도서관/,'amenity','library'],
  ['pharmacy','약국',/약국/,'amenity','pharmacy'],
  ['florist','꽃집',/꽃집|꽃가게|플라워샵/,'shop','florist'],
  ['museum','박물관·미술관',/박물관|미술관/,'tourism','museum'],
  ['restaurant','식당',/식당|맛집|음식점/,'amenity','restaurant'],
];
// Districts whose name identifies one administrative area. Names shared by several cities (중구, 강서구 등) are left out.
const districts=['종로구','용산구','성동구','광진구','동대문구','중랑구','성북구','강북구','도봉구','노원구','은평구','서대문구','마포구','양천구','구로구','금천구','영등포구','동작구','관악구','서초구','강남구','송파구','강동구',
  '수원시','성남시','고양시','용인시','부천시','안양시','전주시','청주시','천안시','춘천시','강릉시','경주시','포항시','창원시','제주시','서귀포시','여수시','순천시','목포시','속초시',
  '부산광역시','대구광역시','인천광역시','대전광역시','울산광역시','세종특별자치시'];
const servers=[['https://overpass-api.de/api/interpreter',12000],['https://maps.mail.ru/osm/tools/overpass/api/interpreter',25000],['https://overpass.private.coffee/api/interpreter',15000]];
export const placeSource={id:'osm-places',name:'OpenStreetMap',url:'https://www.openstreetmap.org/copyright'};

// A project asks for real places only when it names both a kind of place and a district from the lists.
export function placeRequest(text){
  if(typeof text!=='string')return null;
  const kind=kinds.find(row=>row[2].test(text));
  // 「마포구」 and 「마포」, 「전주시」 and 「전주」, 「부산광역시」 and 「부산」 all name the same district.
  const region=districts.find(name=>text.includes(name)||new RegExp('(?<![가-힣])'+name.replace(/(광역시|특별자치시|구|시)$/,'')+'(?:의|에|에서|지역|권)?(?![가-힣])').test(text));
  return kind&&region?{kind:{id:kind[0],label:kind[1],key:kind[3],value:kind[4]},region}:null;
}

function clean(value,max){return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max).trim():'';}
export function readPlaces(elements,region){
  const seen=new Set(),rows=[];
  for(const element of Array.isArray(elements)?elements:[]){
    const tags=element?.tags||{},name=clean(tags.name,90);
    const lat=Number(element.lat??element.center?.lat),lon=Number(element.lon??element.center?.lon);
    const key=name.normalize('NFKC').toLowerCase();
    if(!name||seen.has(key)||!Number.isFinite(lat)||!Number.isFinite(lon)||!['node','way','relation'].includes(element.type)||!Number.isInteger(element.id))continue;
    seen.add(key);
    const street=clean([tags['addr:street'],tags['addr:housenumber']].filter(Boolean).join(' '),60);
    const address=clean([tags['addr:subdistrict'],street].filter(Boolean).join(' '),80);
    // The coordinates keep every description distinct and let the app place a pin without guessing.
    const detail=(address||region)+' · 좌표 '+lat.toFixed(4)+', '+lon.toFixed(4);
    rows.push({name,detail,lat,lon,ref:element.type+'/'+element.id,addressed:Boolean(address)});
  }
  return rows.sort((a,b)=>b.addressed-a.addressed).slice(0,8).map(({addressed,...row})=>row);
}

export async function lookupPlaces(text,signal,request=fetch){
  const wanted=placeRequest(text);if(!wanted)return null;
  const query='[out:json][timeout:25];area["name"="'+wanted.region+'"]["boundary"="administrative"]->.a;nwr["'+wanted.kind.key+'"="'+wanted.kind.value+'"]["name"](area.a);out center tags 60;';
  for(const [url,limit] of servers){
    try{
      const timeout=AbortSignal.timeout(limit);
      const response=await request(url,{method:'POST',redirect:'error',signal:signal?AbortSignal.any([timeout,signal]):timeout,
        headers:{'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8',Accept:'application/json','User-Agent':'naoner-launcher/1.0'},body:'data='+encodeURIComponent(query)});
      if(!response.ok){await response.body?.cancel();continue;}
      const text=await response.text();if(text.length>2*1024*1024)continue;
      const places=readPlaces(JSON.parse(text).elements,wanted.region);
      // Three is the fewest records a list in the plan can hold.
      if(places.length<3)return null;
      return {kind:{id:wanted.kind.id,label:wanted.kind.label},region:wanted.region,fetchedAt:new Date().toISOString(),places};
    }catch{if(signal?.aborted)return null;}
  }
  return null;
}

// Marks a planned list as real only when every record in it is one of the places just read, and restores each description
// from what was read. Returns the plan unchanged when the planner did not use them.
export function confirmPlaces(spec,found){
  for(const source of spec.dataSources||[])if(source.status==='verified')source.status='connection-needed';
  if(!found||!spec.sampleData)return false;
  const byName=new Map(found.places.map(place=>[place.name,place])),screens=new Set();
  for(const group of spec.sampleData.collections){
    if(!group.records.every(record=>byName.has(record.name)))continue;
    for(const record of group.records)record.detail=byName.get(record.name).detail;
    screens.add(group.screen);
  }
  if(!screens.size||!spec.featureDetails?.length)return false;
  // The day is shown to the owner, so it follows this computer's calendar.
  const day=new Date(found.fetchedAt).toLocaleDateString('sv-SE');
  spec.dataSources=(spec.dataSources||[]).filter(source=>source.id!==placeSource.id).slice(0,5);
  const kept=new Set(spec.dataSources.map(source=>source.id));
  for(const feature of spec.featureDetails)feature.sourceIds=feature.sourceIds.filter(id=>kept.has(id));
  spec.dataSources=spec.dataSources.filter(source=>spec.featureDetails.some(feature=>feature.sourceIds.includes(source.id)));
  spec.dataSources.push({...placeSource,method:'api',fields:['name','addr:street','lat','lon'],
    policy:'Open Database License. 화면에 「© OpenStreetMap 기여자」를 표시해야 합니다.',
    refresh:day+'에 실행기가 '+found.region+'의 '+found.kind.label+'을 한 번 조회했습니다. 이후 갱신은 다시 기획할 때 이뤄집니다.',
    dedup:'OpenStreetMap 요소 번호와 이름',validation:'실행기가 조회한 장소 이름과 기획한 목록을 대조했습니다.',
    fallback:'조회하지 못하면 가상의 예시 목록으로 기획하고 예시라고 표시합니다.',status:'verified'});
  const listed=spec.featureDetails.filter(feature=>screens.has(feature.screen));
  for(const feature of listed.length?listed:[spec.featureDetails[0]])feature.sourceIds=[...feature.sourceIds.slice(0,5),placeSource.id];
  return true;
}

export const placePlanBrief='이 문단은 앞의 가상의 records를 만들라는 규칙보다 우선합니다. verifiedPlaces는 실행기가 이번 요청에서 OpenStreetMap을 조회해 확인한 실제 장소입니다. 이 서비스가 그 종류의 장소를 찾아보거나 고르는 목록을 보여 준다면, 장소를 담는 모든 sampleData 목록(목록 화면과 상세 화면 모두)의 records는 verifiedPlaces.places에서만 고르고 name과 detail을 한 글자도 바꾸지 말고 그대로 쓰세요. 장소 이름을 새로 짓거나 가상의 장소를 섞으면 안 됩니다. 실제로 있는 장소가 주어졌는데 없는 장소를 보여 주면 이용자를 속이게 됩니다. 소개 글이 필요해도 detail에는 주어진 주소와 좌표만 쓰세요. 실제 장소에 대해 재고, 가격, 후기, 평점, 영업시간, 전화번호 같은 사실을 지어내지 마세요. 장소마다 다른 하위 목록이 꼭 필요하면 그 하위 항목은 가상의 예시라고 화면에 따로 밝히도록 기획하고, 필요하지 않으면 kind는 list나 detail로 두세요. 이 서비스가 장소 목록을 다루지 않으면(예: 가게 한 곳의 자체 사이트) verifiedPlaces를 쓰지 마세요. dataSources의 status에 verified는 쓰지 마세요. 실행기가 대조한 뒤 직접 기록합니다.';
export const placeBuildBrief='spec.dataSources의 osm-places(status=verified)에 연결된 목록은 실행기가 OpenStreetMap에서 확인한 실제 장소입니다. 그 목록의 안내(data-mo-sample-notice)에는 예시라고 쓰지 말고 「© OpenStreetMap 기여자 · 확인한 날짜」를 적으세요. 날짜는 그 소스의 refresh에 있는 날짜입니다. 이름과 detail은 기획안 그대로 표시하세요. detail의 좌표는 지도 핀(data-mo-map-lat, data-mo-map-lon)에 쓸 수 있습니다. 이 장소들에 대해 영업시간, 재고, 가격, 후기 같은 사실을 새로 만들지 마세요. 그런 정보가 필요한 자리에는 확인되지 않았다고 표시하세요. 다른 목록의 가상 자료는 지금처럼 예시라고 표시합니다. 실제 수집 완료라고 쓰지 말라는 규칙은 이 목록의 출처 표시에는 적용하지 않습니다. 다만 앱이 지금도 자료를 새로 받아 온다고 쓰지는 마세요.';
export const placeReviewBrief='spec.dataSources에 osm-places(status=verified)가 있으면 그 목록은 실행기가 OpenStreetMap에서 확인한 실제 장소입니다. 그 목록이 예시 대신 OpenStreetMap 출처와 확인 날짜를 표시하는 것은 지시한 동작이므로 결함으로 보지 마세요.';
