export function applyComposition(html,composition,gap,imageLed=false){
  if(!composition&&!imageLed)return html;
  const style=composition?'<style data-mo-composition-contract="1">'+globalThis.OfficeDesignLibrary.compositionCSS(composition.layout,gap)+'</style>':'';
  // Replace only our own stylesheet in the document head. A code example or a
  // script string containing the same text is user content and must survive.
  const headTag=/<head\b[^>]*>|<!--[\s\S]*?-->|<(script|style|title|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<\/head\s*>/gi;
  let inHead=false,added=false;
  return html.replace(headTag,tag=>{
    if(added)return tag;
    if(/^<head\b/i.test(tag)){inHead=true;return tag;}
    if(!inHead)return tag;
    if(/^<style\s+data-mo-composition-contract="1">/i.test(tag))return '';
    if(/^<\/head/i.test(tag)){added=true;return style+tag;}
    return tag;
  });
}
