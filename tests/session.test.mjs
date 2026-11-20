import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { verifyProof } from '../api/site.js';

test('a session requires the registered installation, origin, purpose and bounded lifetime',()=>{
  const pair=generateKeyPairSync('ed25519'), aud='https://studio.example', now=1700000000;
  const data={aud,purpose:'little-office-session',nonce:randomBytes(32).toString('base64url'),iat:now,exp:now+7200};
  const proof=claims=>{const b=Buffer.from(JSON.stringify(claims)).toString('base64url');return b+'.'+sign(null,Buffer.from(b),pair.privateKey).toString('base64url');};
  assert.deepEqual(verifyProof(proof(data),pair.publicKey,aud,now),data);
  for(const edit of [{aud:'https://other.example'},{purpose:'other'},{exp:now},{exp:now+86400},{iat:now+100},{nonce:'short'}]){
    assert.equal(verifyProof(proof({...data,...edit}),pair.publicKey,aud,now),null);
  }
  assert.equal(verifyProof(proof(data),generateKeyPairSync('ed25519').publicKey,aud,now),null);
});
