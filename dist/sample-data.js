(() => {
  'use strict';
  const label=(value,max)=>typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=max;
  const unique=values=>new Set(values.map(value=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,' '))).size===values.length;

  function valid(plan,screens){
    if(!plan||!Array.isArray(screens)||!Array.isArray(plan.collections)||plan.collections.length>6||!label(plan.reason,350))return false;
    const ids=new Set();
    for(const group of plan.collections){
      if(!group||!label(group.id,32)||!/^[a-z][a-z0-9-]*$/.test(group.id)||ids.has(group.id)||!screens.includes(group.screen)||
        !['list','detail','related'].includes(group.kind)||!['none','records','children'].includes(group.saved)||
        group.saved==='children'&&group.kind!=='related'||!Array.isArray(group.records)||group.records.length<3||group.records.length>12)return false;
      ids.add(group.id);
      const names=[],details=[],children=[];
      for(const item of group.records){
        if(!item||!label(item.name,90)||!label(item.detail,140)||!Array.isArray(item.children))return false;
        if(group.kind==='related'?(item.children.length<2||item.children.length>12):item.children.length!==0)return false;
        if(item.children.some(child=>!label(child,90)))return false;
        names.push(item.name);details.push(item.detail);children.push(...item.children);
      }
      if(!unique(names)||!unique(details)||!unique(children))return false;
    }
    return true;
  }

  // Serialized into a fresh sandbox for one collection. These actions must not
  // change the state used by the user's preview or the model's other test cases.
  function browserProbe(ticket,group){
    const text=element=>(element?.innerText||'').replace(/\s+/g,' ').trim();
    const norm=value=>value.replace(/\s+/g,' ').trim();
    const visible=el=>el.getClientRects().length>0&&(el.checkVisibility?el.checkVisibility({visibilityProperty:true,opacityProperty:true}):getComputedStyle(el).visibility!=='hidden');
    const find=(role,key,root=document)=>[...root.querySelectorAll('[data-mo-sample-'+role+'~="'+key+'"]')].find(visible);
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const assert=(condition,detail)=>{if(!condition)throw new Error(detail);};
    async function until(read,detail){
      const deadline=Date.now()+1350;
      do{const value=read();if(value)return value;await wait(35);}while(Date.now()<deadline);
      throw new Error(detail);
    }
    function click(el,detail){
      const control=el?.matches('button,a[href],[role="button"],[role="tab"]')?el:el?.querySelector('button,a[href],[role="button"],[role="tab"]');
      assert(control&&visible(control)&&!control.matches(':disabled,[aria-disabled="true"],[download]')&&
        (!control.matches('a[href]')||control.getAttribute('href').startsWith('#')),detail);
      control.click();
    }
    async function enter(role,key){
      const visited=new Set();
      for(let i=0;i<=4;i++){
        const target=await until(()=>find(role,key)||[...document.querySelectorAll('[data-mo-sample-nav~="'+key+'"]')].find(el=>visible(el)&&!visited.has(el)),
          key+' 목록을 여는 탐색을 확인하세요.');
        if(target===find(role,key))return target;
        visited.add(target);click(target,key+' 탐색을 누를 수 없습니다.');await wait(40);
      }
      throw Error(key+' 목록에 도달하지 못했습니다.');
    }
    addEventListener('load',async()=>{
      const checks=[];
      try{
        const prefix=group.id,records=group.records;
        const recordKey=i=>prefix+'-'+(i+1);
        const included=(el,label)=>text(el).includes(norm(label));
        const list=await enter('list',prefix);
        const notice=await until(()=>find('notice',prefix),group.screen+'에서 예시 데이터임을 표시해 주세요.');
        assert(/예시|샘플|가상|sample|fictional|demo|OpenStreetMap/i.test(text(notice)),group.screen+'의 예시 또는 출처 안내 문구를 확인하세요.');
        for(const [i,record] of records.entries()){
          const row=find('record',recordKey(i),list);
          assert(row&&included(row,record.name),group.screen+' 목록에서 '+record.name+'을 찾을 수 없습니다.');
        }
        const saved=[];
        for(const [i,record] of records.entries()){
          const key=recordKey(i),list=await enter('list',prefix),row=find('record',key,list);
          assert(row&&included(row,record.name),record.name+' 목록으로 돌아가지 못했습니다.');
          let item=row;
          if(group.kind!=='list'){
            click(find('select',key,row)||row,record.name+' 상세를 열 수 없습니다.');
            item=await until(()=>{const el=find('detail',key);return el&&included(el,record.name)&&included(el,record.detail)&&el;},
              record.name+' 선택 후 제목과 고유 정보('+record.detail+')가 있는 상세를 확인하세요.');
          }else assert(included(row,record.detail),record.name+'의 구분 정보가 목록에 없습니다.');
          for(const [j,name] of record.children.entries()){
            const child=find('child',key+'-'+(j+1),item);
            assert(child&&included(child,name),record.name+'의 목록에 '+name+'이 없습니다.');
          }
          if(record.children.length)assert(![...item.querySelectorAll('[data-mo-sample-child]')].some(child=>visible(child)&&!child.getAttribute('data-mo-sample-child').startsWith(key+'-')),record.name+'에 다른 부모의 항목이 섞였습니다.');
          if(group.saved!=='none'&&i<2){
            const id=group.saved==='children'?key+'-1':key;
            click(find('save',id),id+' 저장 버튼을 확인하세요.');
            saved.push({id,name:group.saved==='children'?record.children[0]:record.name});
            await wait(40);
          }
        }
        if(saved.length){
          const shelf=()=>find('shelf',prefix+'-saved');
          await enter('shelf',prefix+'-saved');
          const has=(id,name)=>{const el=find('saved',id,shelf()||document);return el&&included(el,name);};
          for(const {id,name} of saved)await until(()=>has(id,name),'보관함에 '+name+'이 없습니다.');
          for(const [i,{id,name}] of saved.entries()){
            click(find('remove',id,shelf()||document),name+'의 개별 삭제 버튼이 없습니다.');
            await until(()=>!find('saved',id,shelf()||document),name+'을 삭제한 뒤에도 보관함에 남아 있습니다.');
            if(i===0)assert(has(saved[1].id,saved[1].name),'하나를 지울 때 두 항목이 함께 사라졌습니다.');
          }
          await until(()=>{const empty=find('empty',prefix);return empty&&text(empty).length>0;},'마지막 항목을 지운 뒤 빈 보관함 안내가 보이지 않습니다.');
        }
        const count=records.reduce((n,r)=>n+r.children.length,0);
        checks.push({label:'예시 데이터 · '+group.screen,ok:true,severity:'block',detail:records.length+'개 항목'+(count?'과 하위 항목 '+count+'개':'')+' 확인'+(saved.length?' · 두 항목 보관, 개별 삭제, 빈 상태 확인':'')});
      }catch(e){checks.push({label:'예시 데이터 · '+group.screen,ok:false,severity:'block',detail:String(e.message||e).slice(0,500)});}
      parent.postMessage({officeProbe:ticket,checks:checks.map(row=>({...row,sampleId:group.id}))},'*');
    },{once:true});
  }
  globalThis.OfficeSampleData=Object.freeze({valid,browserProbe});
})();
