// Build a bounded prototype from the saved plan. The browser supplies data only.
export function draftLayout(spec,target,colors) {
  const label=(value,max=150)=>typeof value==='string'?value.trim().slice(0,max):'';
  const names=(spec?.screens||[]).map(s=>label(s,500)).filter(Boolean).slice(0,12);
  const steps=(spec?.userFlow||[]).filter(s=>names.includes(s?.screen)).slice(0,8);
  const route=steps.length?steps.slice():names.map(screen=>({screen}));
  const flowLength=route.length;
  for(const screen of names)if(!route.some(s=>s.screen===screen))route.push({screen});
  if(!route.length)return null;
  const groups=Array.isArray(spec.sampleData?.collections)?spec.sampleData.collections.slice(0,6):[];
  const groupsAt=screen=>groups.find(g=>g.screen===screen)?.records||[];
  const catalogue=new Map(groups.flatMap(group=>(group.records||[]).map(record=>[record.name,record])));
  const pages=[],seen=new Map();
  function page(index,selection){
    const step=route[index],key=JSON.stringify([index,selection?.name]);
    if(seen.has(key))return seen.get(key);
    const id=pages.length;seen.set(key,id);
    const current={title:label(step.screen,110),action:label(step.action,150),context:label(selection?.name,90),rows:[],button:null};
    pages.push(current);
    const kind=step.trigger?.kind;
    const children=(selection?.children||[]).map(name=>catalogue.get(name)||{name});
    const raw=children.length?children:groupsAt(step.screen);
    const next=index+1<flowLength&&kind!=='none';
    const choose=kind==='item',save=kind==='button'&&(children.length||/담기|저장|추가|save|add/i.test(step.trigger?.label||''));
    // Keep branching selective on larger plans while retaining each visible row's own destination.
    const rows=next&&(choose||save)?raw.slice(0,pages.length<20?3:1):raw.slice(0,3);
    for(const record of rows){
      const row={name:label(record.name,90),detail:label(record.detail,100)};
      if(next&&(choose||save)){row.to=page(index+1,record);row.cta=save?label(step.trigger?.label,40):'›';}
      current.rows.push(row);
    }
    if(!next&&selection&&!current.rows.length)current.rows.push({name:current.context,detail:label(selection.detail,100)});
    if(next&&!current.rows.some(row=>row.to!=null)){
      current.button={label:label(step.trigger?.label,65)||label(step.action,65)||'다음',to:page(index+1,selection)};
    }
    return id;
  }
  page(0);
  for(let i=flowLength;i<route.length;i++)page(i);
  const palette=Array.isArray(colors)&&colors.length===3&&colors.every(c=>/^#[a-f0-9]{6}$/i.test(c))?colors:['#202124','#FAFAF9','#404146'];
  return {name:label(spec.name,70)||'프로젝트',web:target==='web',colors:palette,pages};
}

// Runs in Figma's official plugin sandbox via use_figma. It receives only a JSON layout and its digest.
export async function composeFigma(layout,stamp){
  const sheet=figma.currentPage;
  const prior=sheet.children.find(n=>n.getPluginData('mo-draft-ready')===stamp);
  if(prior)return {moStartNode:prior.id,frames:layout.pages.length};
  const paint=hex=>[{type:'SOLID',color:{r:parseInt(hex.slice(1,3),16)/255,g:parseInt(hex.slice(3,5),16)/255,b:parseInt(hex.slice(5,7),16)/255}}];
  const [ink,paper,accent]=layout.colors;
  const contrast=hex=>{
    const v=paint(hex)[0].color;
    const channel=n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4;
    return .2126*channel(v.r)+.7152*channel(v.g)+.0722*channel(v.b)>.179?'#111111':'#FFFFFF';
  };
  const width=layout.web?1040:390,height=layout.web?760:820,margin=layout.web?72:24,bodyWidth=width-2*margin;
  const nextY=sheet.children.reduce((y,n)=>Math.max(y,n.y+n.height+100),0);
  const text=(name,value,size,bold=false,color=ink)=>$fig.text({name,characters:value,fontSize:size,fontName:{family:'Inter',style:bold?'Bold':'Regular'},fills:paint(color)});
  const component=$fig.component({name:'목록 항목 / '+layout.name,x:-bodyWidth-120,y:nextY,width:bodyWidth,height:88,cornerRadius:12,fills:paint('#FFFFFF'),strokes:paint('#D9DADC'),layoutMode:'VERTICAL',paddingLeft:16,paddingRight:16,paddingTop:12,paddingBottom:12,itemSpacing:4},[
    text('이름','항목',17,true,'#18191B').textProp('Title'),
    text('설명','설명',13,false,'#484B50').textProp('Detail')]);
  const button=$fig.component({name:'주요 동작 / '+layout.name,x:-bodyWidth-120,y:nextY+115,width:bodyWidth,height:48,cornerRadius:10,fills:paint(accent),layoutMode:'HORIZONTAL',primaryAxisAlignItems:'CENTER',counterAxisAlignItems:'CENTER'},[
    text('동작','다음',15,true,contrast(accent)).textProp('Label')]);
  const links=[],frames=[];
  for(const [i,p] of layout.pages.entries()){
    const heading=text('화면 제목',p.title,layout.web?36:26,true);
    heading.set({layoutSizingHorizontal:'FILL',textAutoResize:'HEIGHT'});
    const items=[text('프로젝트',layout.name,14,true),heading];
    if(p.action){const desc=text('사용 동작',p.action,15);desc.set({layoutSizingHorizontal:'FILL',textAutoResize:'HEIGHT'});items.push(desc);}
    if(p.context&&!p.rows.some(row=>row.name===p.context))items.push(text('선택한 항목',p.context,15,true));
    for(const row of p.rows){
      const node=$fig.instance(component,{name:row.name,props:{Title:row.name,Detail:[row.detail,row.cta].filter(Boolean).join('   ')}});
      items.push(node);if(row.to!=null)links.push([node,row.to]);
    }
    if(p.button){const node=$fig.instance(button,{name:p.button.label,props:{Label:p.button.label}});items.push(node);links.push([node,p.button.to]);}
    const frame=$fig.autoLayout({name:p.title+(p.context?' · '+p.context:''),layoutMode:'VERTICAL',layoutSizingHorizontal:'FIXED',layoutSizingVertical:'FIXED',width,height,
      x:(i%4)*(width+96),y:nextY+Math.floor(i/4)*(height+100),paddingLeft:margin,paddingRight:margin,paddingTop:layout.web?56:48,paddingBottom:32,itemSpacing:16,clipsContent:true,fills:paint(paper),layoutGrids:[{pattern:'COLUMNS',alignment:'STRETCH',count:layout.web?12:4,gutterSize:16,offset:margin,visible:false}]},items);frames.push(frame);
  }
  await $fig.done();
  for(const [node,to] of links)await node.node.setReactionsAsync([{trigger:{type:'ON_CLICK'},actions:[{type:'NODE',destinationId:frames[to].node.id,navigation:'NAVIGATE',transition:null,preserveScrollPosition:false}]}]);
  const start=frames[0].node;
  sheet.flowStartingPoints=[...sheet.flowStartingPoints.filter(point=>point.nodeId!==start.id),{nodeId:start.id,name:layout.name}];
  start.setPluginData('mo-draft-ready',stamp);
  return {moStartNode:start.id,frames:frames.length,links:links.length};
}
