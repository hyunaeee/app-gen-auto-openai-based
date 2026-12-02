import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, posix, resolve, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { authenticatedAccount, serveBridge } from './run.mjs';
import {loginPersonalHiggsfield} from './higgsfield-image.mjs';
import { enroll, fingerprint, getOwner, loadOwnerRecord } from './owner.mjs';
import { exportWithPassword, password, readRecovery, restoreInstallation } from './recovery.mjs';
import { StudioError } from './codex.mjs';

export const productionOrigin='https://me-owner.vercel.app';
const portableId=/^[A-Za-z0-9_-]{43}$/;
export function storageBase(platform=process.platform,localAppData=process.env.LOCALAPPDATA,home=homedir()){
  if(platform==='darwin' && posix.isAbsolute(home))return posix.join(home,'Library','Application Support');
  if(platform==='win32' && localAppData && win32.isAbsolute(localAppData))return localAppData;
  throw new StudioError(400,'storage_unavailable','Windows 또는 macOS 사용자의 앱 데이터 폴더를 확인할 수 없습니다.');
}
export const accountRoot=(base,account)=>join(base,'Naoner','accounts',fingerprint(account));
async function selected(root){
  try{const name=(await readFile(join(root,'selected.txt'),'utf8')).trim();if(name==='primary'||portableId.test(name))return join(root,name);throw Error('Invalid installation');}
  catch(e){if(e.code==='ENOENT')return join(root,'primary');throw e;}
}
async function select(root,id){
  const temp=join(root,randomUUID()+'.tmp');
  await writeFile(temp,id,{flag:'wx',mode:0o600});await rename(temp,join(root,'selected.txt'));
}
// A workspace password restores the key of another device into its own folder and selects it.
export async function adoptInstallation(home,record,account){
  const id=loadOwnerRecord(record).installationId,target=join(home,id);
  await enroll(target,account,record);await select(home,id);
  return target;
}
async function main(args){
  if(Number(process.versions.node.split('.')[0])<22)throw new StudioError(400,'node_version','Node.js 22 이상을 설치한 뒤 실행하세요.');
  const base=storageBase(), launcher=process.platform==='darwin'?'./start-naoner.command':'start-naoner.cmd';
  const [option,arg,...extra]=args;
  if(extra.length||(!['--export','--import','--use','--higgsfield-login'].includes(option)&&arg)||(![undefined,'--public-key','--list','--export','--import','--use','--higgsfield-login'].includes(option))||(['--export','--import','--use'].includes(option)&&!arg))throw new StudioError(400,'usage',launcher+' [--public-key | --export 파일 | --import 파일 | --list | --use 설치ID | --higgsfield-login [개인공간ID]]');
  const account=await authenticatedAccount(), home=accountRoot(base,account);
  await mkdir(home,{recursive:true,mode:0o700});
  let folder=await selected(home);
  if(option==='--list'||option==='--use'){
    if(option==='--use'&&!portableId.test(arg))throw new StudioError(400,'invalid_id','설치 ID를 확인하세요.');
    let found=false;
    for(const name of await readdir(home)){
      if(name!=='primary'&&!portableId.test(name))continue;
      const owner=await getOwner(join(home,name));owner.assertAccount(account);
      if(option==='--list')console.log(owner.installationId+(folder===join(home,name)?' · 선택됨':''));
      if(option==='--use'&&owner.installationId===arg){
        await select(home,name);
        found=true;
      }
    }
    if(option==='--use'&&!found)throw new StudioError(404,'install_missing','등록된 설치 ID를 찾지 못했습니다.');
    return;
  }
  if(option==='--import'){
    const {bundle,installationId}=await readRecovery(resolve(arg),account,await password('복구 암호: '));
    // Import to its own signing-key directory so trying a backup never replaces another installation.
    let active;
    try {active=await getOwner(folder);}catch(e){if(e.code!=='not_enrolled')throw e;}
    if(active?.installationId!==installationId)folder=join(home,installationId);
    await restoreInstallation(folder,account,bundle);
    if(folder!==join(home,'primary'))await select(home,installationId);
    console.log('복구를 마쳤습니다. '+launcher+' 실행기를 열어 주세요.');return;
  }
  const owner=await enroll(folder,account);
  if(option==='--higgsfield-login'){
    await loginPersonalHiggsfield(folder,undefined,arg);console.log('Higgsfield 개인 워크스페이스에 연결했습니다. 작업실에 다시 연결하세요.');return;
  }
  if(option==='--export'){
    await exportWithPassword(folder,account,resolve(arg));return;
  }
  if(option==='--public-key'){console.log(owner.publicPem);return;}
  console.log(productionOrigin+' 에서 내 PC 계정으로 작업실 열기를 누르세요. 실행기 창을 열어 두세요.\n\n처음이라면 버튼을 누를 때 가입되고, 운영자의 멤버 목록에 내 ChatGPT 이메일이나 닉네임이 표시됩니다. 초대받은 사람만 가입할 수 있다는 안내가 나오면 운영자에게 받은 초대 링크를 먼저 여세요. 다른 기기에서 쓰던 계정이면 작업실 암호를 한 번 입력합니다.\n운영자가 공개키를 요청하면 아래 파일을 보내세요.\n'+join(folder,'config','owner-public.pem')+'\n\n'+owner.publicPem);
  serveBridge({folder,origins:new Set([productionOrigin]),adopt:(record,current)=>adoptInstallation(home,record,current)});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(e=>{
  console.error(e instanceof StudioError?e.message:e.code==='EEXIST'?'대상 파일이 이미 있습니다. 새 파일 이름을 입력하세요.':'나오너 실행기를 시작하지 못했습니다. 설치 안내를 확인하세요.');
  process.exitCode=1;
});
