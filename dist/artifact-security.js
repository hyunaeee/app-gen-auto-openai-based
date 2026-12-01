(() => {
  'use strict';
  // Recognizable provider formats only. Never include matched values in reports.
  const token=/\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{25,}|(?:sk|rk)_live_[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{24,}|github_pat_[A-Za-z0-9_]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{20,})\b/g;
  const privateKey=/-----BEGIN ((?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY)-----[\s\S]*?(?:-----END \1-----|$)/g;
  const replacement='[REDACTED_CREDENTIAL]';
  function redact(text){
    return text.replace(privateKey,replacement).replace(token,replacement);
  }
  function safeAuthorizationPolicy(value) {
    if(typeof value!=='string' || !value.trim() || value.length>700 || redact(value)!==value)return false;
    // Only policy prose is portable. Header values, opaque tokens and assigned
    // secrets do not belong in an architecture description.
    return !/\b(?:basic|bearer)\s+(?!tokens?\b|authentication\b|credentials?\b)[A-Za-z\d+/_~.=-]{4,}/i.test(value) &&
      !/\b(?:password|api[_-]?key|token|secret)\s*[:=]\s*["']?[A-Za-z\d+/_~.=-]{4,}/i.test(value) &&
      !/^[A-Za-z\d+/_~.=-]{16,}$/.test(value.trim());
  }
  function redactInput(value){
    if(typeof value==='string')return redact(value);
    if(Array.isArray(value))return value.map(redactInput);
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[redact(key),redactInput(item)]));
    return value;
  }

  // Limit checks to recognizable direct flows. Keep string offsets to inspect literal
  // storage keys without interpreting quoted documentation as executable JavaScript.
  function executableMask(source){
    return source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|'(?:\\[\s\S]|[^'\\\r\n])*'|"(?:\\[\s\S]|[^"\\\r\n])*"|\x60(?:\\[\s\S]|[^\x60\\])*\x60/g,
      match=>' '.repeat(match.length));
  }
  const inputExpression=String.raw`(?:\b(?:location\.(?:hash|search)|(?:event|e|ev)\.target\.value|(?:input|field|textarea|userInput|searchInput|queryInput)\.value)|\bdocument\.(?:querySelector|getElementById)\s*\(\s*["'][^"'\r\n]{1,120}["']\s*\)\.value)`;
  const directInput=new RegExp('^\\s*'+inputExpression+'\\b');
  const credentialKey=/^\s*["'](?:access[_-]?token|refresh[_-]?token|api[_-]?key|client[_-]?secret|private[_-]?key|password|passwd|authorization)["']\s*,/i;
  function risks(markup,source){
    const mask=executableMask(source);
    const argumentAt=(pattern,argument)=>[...mask.matchAll(pattern)].some(match=>argument.test(source.slice(match.index+match[0].length,match.index+match[0].length+240)));
    const credentialStorage=argumentAt(/\b(?:localStorage|sessionStorage)\.setItem\s*\(/g,credentialKey);
    const rawMarkup=argumentAt(/\.(?:innerHTML|outerHTML)\s*\+?=/g,directInput);
    const dynamicCode=argumentAt(/\b(?:eval|Function)\s*\(/g,directInput);
    const outboundForm=(markup.match(/<(?:form|button|input)\b[^>]*>/gi)||[])
      .some(tag=>/\s(?:action|formaction)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(tag));
    const beacon=/\bnavigator\.sendBeacon\s*\(/.test(mask);
    return [
      {label:'브라우저 자격증명 보관',blocked:credentialStorage,issue:'인증 정보 이름으로 브라우저 저장소에 값을 기록합니다. 공개 클라이언트에서 비밀을 저장하는 부분을 제거하세요.'},
      {label:'사용자 입력 처리',blocked:rawMarkup||dynamicCode,issue:'사용자 입력을 HTML 또는 실행 코드로 직접 전달합니다. 일반 텍스트는 textContent로 출력하고 입력을 코드로 실행하지 마세요.'},
      {label:'폼 및 비콘 전송',blocked:outboundForm||beacon,issue:'외부 폼 전송 주소 또는 비콘 전송을 발견했습니다. 독립 실행 앱의 저장·제출 동작을 확인하세요.'}
    ].map(({label,blocked,issue})=>({label,ok:!blocked,severity:blocked?'block':'note',detail:blocked?issue:'해당 정적 패턴이 발견되지 않았습니다.'}));
  }
  globalThis.OfficeArtifactSecurity=Object.freeze({redact,redactInput,risks,safeAuthorizationPolicy});
})();
