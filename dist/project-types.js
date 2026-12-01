(() => {
  'use strict';
  function suggest(brief) {
    if (/프로토타입|와이어프레임|디자인 시안|prototype|wireframe/i.test(brief)) return 'app';
    if (/에이전트|에이전[트]|\bagent\b|\bMCP\b|깃허브\s*이슈|github\s*issue/i.test(brief)) return 'agent';
    if (/\bPDF\b|\bRAG\b|풀스택|백엔드|데이터베이스|full[- ]?stack|back[- ]?end|database|REST\s*API/i.test(brief)) return 'fullstack';
    return 'app';
  }
  globalThis.OfficeProjectTypes=Object.freeze({suggest,names:{app:'App Studio',fullstack:'Full-stack Studio',agent:'AI Agent Studio'}});
})();
