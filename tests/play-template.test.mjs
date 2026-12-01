import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const prepare=fileURLToPath(new URL('../launcher/google-play/scripts/prepare_release.py',import.meta.url));
const python=['python3','python'].find(command=>spawnSync(command,['--version'],{encoding:'utf8'}).status===0);

test('Play submits the signed bundle to the configured track and discards failed edits',
  {skip:!python&&'Python 3 is needed for the Google Play template'},()=>{
    const fixture=fileURLToPath(new URL('./play_submit_fixture.py',import.meta.url));
    execFileSync(python,['-B',fixture],{stdio:'pipe'});
  });

test('Play preparation checks the source hash, preserves reviewed bytes and increments the upload version on retry',
  {skip:!python&&'Python 3 is needed for the Google Play template'},t=>{
    const root=mkdtempSync(path.join(os.tmpdir(),'naoner-play-prepare-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    mkdirSync(path.join(root,'.naoner'));
    const html='<!doctype html>\n<html lang="ko"><title>내 책</title><main>📚</main></html>\n';
    const manifest={appName:'내 책 & notes',packageName:'app.naoner.test.books',track:'internal',html,
      sourceHash:createHash('sha256').update(html).digest('hex')};
    const envFile=path.join(root,'github-env');
    function run(release,overrides={}){
      writeFileSync(path.join(root,'.naoner/release.json'),JSON.stringify(release));
      return spawnSync(python,[prepare],{cwd:root,encoding:'utf8',env:{...process.env,
        GITHUB_ENV:envFile,GITHUB_RUN_NUMBER:'40',GITHUB_RUN_ATTEMPT:'1',PLAY_VERSION_BASE:'200',...overrides}});
    }
    for(const changes of [{html:html+'tampered'},{packageName:'../outside'},{track:'unknown'}]){
      assert.notEqual(run({...manifest,...changes}).status,0);
    }
    for(const overflow of [{GITHUB_RUN_ATTEMPT:'100'},{PLAY_VERSION_BASE:'2100000000'}]){
      assert.notEqual(run(manifest,overflow).status,0);
    }
    for(const attempt of ['1','2']){
      const result=run(manifest,{GITHUB_RUN_ATTEMPT:attempt});
      assert.equal(result.status,0,result.stderr);
    }
    assert.deepEqual(readFileSync(envFile,'utf8').trim().split(/\r?\n/),['ANDROID_VERSION_CODE=4201','ANDROID_VERSION_CODE=4202']);
    assert.deepEqual(readFileSync(path.join(root,'app/src/main/assets/index.html')),Buffer.from(html));
    const readLabel='from xml.etree import ElementTree as E; print(E.parse("app/src/main/res/values/strings.xml").find("string").text)';
    const label=execFileSync(python,['-X','utf8','-c',readLabel],{cwd:root,encoding:'utf8'});
    assert.equal(label.trim(),'"'+manifest.appName+'"');
  });
