(() => {
  'use strict';
  const mint='#85dbc0';
  const valid=value=>/^#[a-f\d]{6}$/i.test(value||'');
  const names=[['톤온톤','Tone on tone'],['보색 대비','Complementary'],['차분한 이웃색','Soft neighbors'],['따뜻한 대비','Warm contrast']];
  const t=(ko,en)=>window.OfficeLocale?.lang==='en'?en:ko;
  function pick({palette='',keyColor='',defaultColors,colorMode,topicPalette,projectName},onSave){
    const previous=document.getElementById('color-dialog');
    if(previous?.open)return;
    previous?.remove();
    const E=window.OfficeEngine;
    const neutral=E.neutralColors||['#171717','#ffffff','#242424'];
    const paletteValid=colors=>Array.isArray(colors)&&colors.length===3&&colors.every(valid);
    const fallback=paletteValid(defaultColors)?defaultColors:neutral;
    const project=paletteValid(topicPalette?.colors);
    const origin=E.resolvePalette(palette,fallback,keyColor);
    const initialMode=['neutral','topic','custom'].includes(colorMode)?colorMode:undefined;
    let mode=initialMode||((palette||keyColor)?'custom':'');
    let edited=false;
    let seed=origin[2],selected=palette,accent=keyColor;
    const match=/^mix:[0-9a-f]{6}:(\d+)$/.exec(selected);
    let page=match?Math.floor(Number(match[1])/4):0;
    const modal=document.createElement('dialog');
    modal.id='color-dialog';modal.setAttribute('aria-labelledby','color-title');
    const modes=[
      ['neutral',t('흑백','Monochrome')],
      ['topic',t('주제에 맞게 추천','Match topic')],
      ['custom',t('직접 선택','Custom')]
    ];
    const modePicker=project?`<fieldset class="color-mode-picker">
      <legend>${t('색상 방식','Color mode')}</legend>
      <div class="color-modes">${modes.map(([value,label])=>`<label>
        <input type="radio" name="project-color-mode" value="${value}">
        <span class="color-mode-face"><i class="mode-symbol mode-${value}" aria-hidden="true"></i>${label}</span>
      </label>`).join('')}</div>
    </fieldset>`:'';
    modal.innerHTML=`<form class="color-panel" method="dialog">
      <header class="color-heading">
        <div class="color-heading-title"><i class="palette-mark" aria-hidden="true"><b></b><b></b><b></b><b></b></i>
        <h2 id="color-title">${t('프로젝트 색 조합','Project color palette')}</h2></div>
        <button type="button" class="color-close" data-close aria-label="${t('닫기','Close')}"><i aria-hidden="true"></i></button>
      </header>
      <div class="color-body">
        ${modePicker}
        <fieldset data-custom-colors><legend>${t('키컬러','Key color')}</legend>
          <div class="color-custom-row">
            <div class="color-seeds">${E.palettes.map(p=>`<button type="button" data-seed="${p.colors[2]}" style="--swatch:${p.colors[2]}" aria-label="${t(p.ko,p.en)}" title="${t(p.ko,p.en)}"></button>`).join('')}</div>
            <div class="custom-color">
              <input type="color" aria-label="${t('색상 선택기','Color picker')}">
              <input type="text" aria-label="${t('HEX 색상 코드','Hex color code')}" aria-describedby="palette-hex-error" maxlength="7" spellcheck="false" autocomplete="off">
            </div>
          </div>
          <p id="palette-hex-error" class="color-error" hidden>${t('#으로 시작하는 여섯 자리 색상 코드를 입력하세요.','Enter # followed by six hex digits.')}</p>
        </fieldset>
        <fieldset data-custom-colors><legend>${t('어울리는 조합','Matching palettes')}</legend>
          <div class="palette-grid"></div>
          <button class="more-palettes" type="button" data-more><i aria-hidden="true">↻</i>${t('다른 조합 보기','Show more palettes')}</button>
        </fieldset>
        <section class="palette-preview" aria-labelledby="palette-preview-title">
          <div class="palette-caption"><h3 id="palette-preview-title">${t('화면 미리보기','Screen preview')}</h3><span class="color-mode-note" role="status"></span></div>
          <div class="palette-sample">
            <div class="palette-demo">
              <div class="palette-demo-content"><strong></strong><span class="demo-cta">${t('프로젝트 열기','Open project')} <i aria-hidden="true">↗</i></span></div>
              <div class="palette-fan" aria-hidden="true"><i></i><i></i><i></i></div>
            </div>
            <dl class="palette-values"></dl>
          </div>
        </section>
      </div>
      <footer class="color-actions">
        ${project?'':`<button type="button" class="color-reset" data-reset>${t('시안 기본색','Design defaults')}</button>`}
        <button type="button" class="color-cancel" data-close>${t('취소','Cancel')}</button>
        <button type="submit" class="apply-color">${t('이 조합 적용','Apply palette')}</button>
      </footer>
      <p role="status" class="color-status"></p></form>`;
    document.body.append(modal);
    const grid=modal.querySelector('.palette-grid'), color=modal.querySelector('[type=color]'), input=modal.querySelector('[type=text]');
    const demo=modal.querySelector('.palette-demo'),values=modal.querySelector('.palette-values'),apply=modal.querySelector('[type=submit]');
    const note=modal.querySelector('.color-mode-note'),hexError=modal.querySelector('#palette-hex-error');
    demo.querySelector('strong').textContent=projectName||t('내 프로젝트','My project');
    function ids(){
      const curated=E.palettes.find(p=>p.colors[2]===seed);
      return Array.from({length:4},(_,i)=>page===0&&i===0&&curated?curated.id:'mix:'+seed.slice(1)+':'+(page*4+i));
    }
    function paint(){
      color.value=seed;input.value=seed.toUpperCase();apply.disabled=false;
      input.removeAttribute('aria-invalid');hexError.hidden=true;
      if(project){
        for(const radio of modal.querySelectorAll('[name="project-color-mode"]'))radio.checked=radio.value===mode;
        for(const controls of modal.querySelectorAll('[data-custom-colors]'))controls.hidden=mode!=='custom';
      }
      modal.querySelectorAll('[data-seed]').forEach(b=>b.setAttribute('aria-pressed',String(seed===b.dataset.seed)));
      const paletteName=(id,index)=>{
        const preset=E.palettes.find(p=>p.id===id);
        return preset?t(preset.ko,preset.en):index>=0?t(...names[index]):t('시안 기본색','Design palette');
      };
      const options=ids();
      grid.innerHTML=options.map((id,i)=>{
        const label=paletteName(id,i);
        const colors=E.resolvePalette(id,fallback,seed);
        return '<button type="button" data-palette="'+id+'" aria-pressed="'+(selected===id)+'"><span class="combo-strip" aria-hidden="true">'+colors.map(c=>'<i style="background:'+c+'"></i>').join('')+'</span><span>'+label+'</span></button>';
      }).join('');
      const colors=project&&mode==='neutral'?neutral:project&&mode==='topic'?topicPalette.colors:E.resolvePalette(selected,fallback,accent);
      const [brand,paper,highlight]=colors;
      modal.style.setProperty('--demo-brand',brand);modal.style.setProperty('--demo-paper',paper);
      modal.style.setProperty('--demo-accent',highlight);modal.style.setProperty('--demo-ink',E.contrastInk(highlight));
      const paletteTitle=project&&mode==='topic'?t(topicPalette.ko,topicPalette.en)
        :project&&mode==='neutral'?t('흑백','Monochrome'):paletteName(selected,options.indexOf(selected));
      if(note.textContent!==paletteTitle)note.textContent=paletteTitle;
      const roles=[t('제목','Heading'),t('배경','Background'),t('강조','Accent')];
      values.innerHTML=colors.map((c,i)=>`<div style="--swatch:${c}"><dt>${roles[i]}</dt><dd><code>${c.toUpperCase()}</code></dd></div>`).join('');
    }
    function changeSeed(value){
      edited=true;seed=value.toLowerCase();page=0;accent=seed;selected=ids()[0];paint();
    }
    modal.onchange=e=>{
      if(e.target.name!=='project-color-mode')return;
      const previousMode=mode;
      mode=e.target.value;edited=true;
      if(mode==='custom' && !selected && !accent){
        if(previousMode==='topic')seed=topicPalette.colors[2];
        if(previousMode==='neutral')seed=neutral[2];
        page=0;accent=seed;selected=ids()[0];
      }
      paint();
    };
    color.oninput=()=>changeSeed(color.value);
    input.oninput=()=>{
      if(valid(input.value))return changeSeed(input.value);
      input.setAttribute('aria-invalid','true');hexError.hidden=false;apply.disabled=true;
    };
    modal.onclick=e=>{
      const b=e.target.closest('button');
      if(e.target===modal||b?.hasAttribute('data-close'))return modal.close();
      if(!b)return;
      if(b.dataset.seed)changeSeed(b.dataset.seed);
      if(b.hasAttribute('data-more')){edited=true;page=(page+1)%250000;selected=ids()[0];accent=seed;paint();}
      if(b.dataset.palette){edited=true;selected=b.dataset.palette;accent=seed;paint();grid.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});}
      if(b.hasAttribute('data-reset')){selected='';accent='';seed=fallback[2];page=0;paint();}
    };
    modal.querySelector('form').onsubmit=async e=>{
      e.preventDefault();if(apply.disabled)return;
      apply.disabled=true;
      let choice={palette:selected,keyColor:accent};
      if(project){
        if(!edited)choice={colorMode,palette,keyColor};
        else if(mode==='custom')choice.colorMode=mode;
        else choice={colorMode:mode,palette:'',keyColor:''};
      }
      try{await onSave(choice);modal.close();}
      catch(error){modal.querySelector('.color-status').textContent=error.message;apply.disabled=false;}
    };
    modal.addEventListener('close',()=>modal.remove(),{once:true});
    paint();modal.showModal();
  }
  window.OfficeTheme=Object.freeze({pick,selected:mint});
})();
