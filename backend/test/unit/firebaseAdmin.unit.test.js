const assert = require('node:assert/strict');
const { test } = require('node:test');
const { FirebaseAdminService, emailIdentity, checkIdentity } = require('../../services/firebaseAdmin');
const service=new FirebaseAdminService();
const clean = {...process.env};
for (const key of ['FIREBASE_AUTH_EMULATOR_HOST','K_SERVICE','GOOGLE_CLOUD_PROJECT','FIREBASE_EMAIL_SYNC','GOOGLE_APPLICATION_CREDENTIALS']) delete clean[key];
test('Firebase emulator is restricted to the isolated test project on loopback', t=>{
  t.mock.property(process,'env',{...clean});
  for(const [host,project,mode] of [['127.0.0.1:9099','live','test'],['remote:9099','demo-roadrescue','test'],['127.0.0.1:9099','demo-roadrescue','production']]){
    Object.assign(process.env,{FIREBASE_AUTH_EMULATOR_HOST:host,FIREBASE_PROJECT_ID:project,NODE_ENV:mode});
    assert.throws(()=>service.getAuthClient(),{statusCode:503});
  }
});
test('missing Firebase credentials do not silently enable synchronization',async t=>{
  t.mock.property(process,'env',{...clean});
  assert.equal(service.init().success,false);
  assert.equal(await emailIdentity({}),null);
  await assert.rejects(checkIdentity({firebaseUid:'email-account'}),{statusCode:503});
});
test('email identity provisioning and rollback use matching UIDs',async t=>{
  t.mock.property(process,'env',{...clean,FIREBASE_EMAIL_SYNC:'true'});
  let payload,removed;
  t.mock.method(FirebaseAdminService.prototype,'getAuthClient',()=>({
    async createUser(input){payload=input;return input;}, async deleteUser(uid){removed=uid;},
  }));
  const result=await emailIdentity({id:'123',email:'test@example.invalid',fullName:'Demo'});
  assert.equal(payload.emailVerified,true);
  assert.equal(payload.uid,'123');
  await result.rollback();
  assert.equal(removed,'123');
});
test('identity check rejects mismatched, disabled or unverified Firebase accounts',async t=>{
  t.mock.property(process,'env',{...clean,FIREBASE_EMAIL_SYNC:'true'});
  const record={email:'me@example.invalid',emailVerified:true};
  t.mock.method(FirebaseAdminService.prototype,'getAuthClient',()=>({getUser:async()=>record}));
  const user={email:'me@example.invalid',firebaseUid:'123'};
  await checkIdentity(user);
  await assert.rejects(checkIdentity({...user,email:'other@example.invalid'}),{statusCode:403});
  record.disabled=true;
  await assert.rejects(checkIdentity(user),{statusCode:403});
  record.disabled=false;record.emailVerified=false;
  await assert.rejects(checkIdentity(user),{statusCode:403});
});
