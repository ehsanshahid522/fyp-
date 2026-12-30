// Run only under the Firebase Auth emulator. No real project, SMS or user database.
const {before, after, test} = require('node:test');
const {randomUUID} = require('node:crypto');
const {once} = require('node:events');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const project = 'demo-roadrescue';
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
assert.equal(process.env.GCLOUD_PROJECT, project);
const db = 'roadrescue_test_' + randomUUID().replaceAll('-', '');
Object.assign(process.env, {
  NODE_ENV:'test', FIREBASE_PROJECT_ID:project, JWT_SECRET:randomUUID(),
  MONGODB_URI:'mongodb://127.0.0.1:27017/'+db
});
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
const app = require('../server');
const {getAuth} = require('firebase-admin/auth');
const {initFirebaseAdmin} = require('../services/firebaseAdmin');
const emailOtp = require('../services/EmailOtp');
const inbox = new Map();
emailOtp.deliver = async (address, purpose, code) => inbox.set(address + purpose, code);
async function proof(email,purpose='signup') {
  const result=await request(apiRoot+'/auth/email/send',{email,purpose});
  assert.equal(result.emailCode,undefined);
  return {email,purpose,emailChallengeId:result.emailChallengeId,emailCode:inbox.get(email+purpose)};
}
const login = {email:'firebase@example.invalid',password:randomUUID()};
let apiRoot, session;
async function request(url, body, status=200, method='POST', token) {
  const r=await fetch(url,{method,headers:{'Content-Type':'application/json',
      ...(token?{Authorization:'Bearer '+token}:{})},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
  const data=await r.json();
  assert.equal(r.status,status,[method,new URL(url).pathname,data.message||data.error?.message||''].join(' '));
  return data;
}
before(async()=>{
  await mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:5000});
  assert.ok(initFirebaseAdmin().success);
  app.httpServer.listen(0,'127.0.0.1');
  await once(app.httpServer,'listening');
  apiRoot='http://127.0.0.1:'+app.httpServer.address().port+'/api';
});
after(async()=>{
  app.httpServer.close();
  if(mongoose.connection.name===db) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
const verify=(data,status)=>request(apiRoot+'/auth/email/verify',data,status);
const register=(data,status=201)=>request(apiRoot+'/auth/email/register',data,status);
const change=(role,status=200)=>request(apiRoot+'/auth/role',{role},status,'PATCH',session.token);
let signup;
test('email verification rejects wrong code, replay and cross-address signup', async()=>{
  const code=await proof(login.email);
  const wrong=String((Number(code.emailCode)+1)%1000000).padStart(6,'0');
  await verify({...code,emailCode:wrong},401);
  const {signupTicket}=await verify(code);
  await verify(code,401);
  signup={...login,signupTicket,fullName:'Email Driver',city:'Lahore'};
  await register({...signup,email:'someone@example.invalid'},401);
  await register({...signup,role:'MECHANIC'},400);
  await register({...signup,role:'ADMIN'},400);
});
test('new account is always a driver with verified Firebase email and no phone', async()=>{
  session=await register(signup);
  assert.equal(session.user.role,'DRIVER');
  assert.equal(session.user.emailVerified,true);
  assert.equal(session.user.phone,'');
  assert.equal(session.user.firebaseUid,undefined);
  const record=await getAuth().getUserByEmail(login.email);
  assert.equal(record.emailVerified,true);
  assert.equal(record.uid,session.user.id);
  await register(signup,401);
});
test('driver cannot elevate to admin or bypass mechanic review, old token revoked', async()=>{
  await change('ADMIN',400);
  const old=session;
  session=await change('MECHANIC');
  assert.equal(session.user.verificationStatus,'PENDING');
  assert.equal(session.user.isAvailable,false);
  assert.equal(session.user.id,old.user.id);
  await request(apiRoot+'/auth/me',null,401,'GET',old.token);
  await request(apiRoot+'/requests/pending',null,403,'GET',session.token);
});
test('return to driver and back preserves documents, approval and vehicles',async()=>{
  const User=require('../models/User');
  await User.updateOne({id:session.user.id},{$set:{verificationStatus:'APPROVED','documents.cnicFront':'fixture.jpg',
    vehicles:[{make:'Honda',model:'City',plateNumber:'ABC-123'}]}});
  session=await change('DRIVER');
  assert.equal(session.user.vehicles[0].model,'City');
  session=await change('MECHANIC');
  assert.equal(session.user.verificationStatus,'APPROVED');
  assert.equal(session.user.documents.cnicFront,'fixture.jpg');
  session=await change('DRIVER');
});
test('active service blocks changing roles until cancellation', async()=>{
  const {request:job}=await request(apiRoot+'/requests',{serviceType:'Battery',location:{address:'Test'}},201,'POST',session.token);
  await change('MECHANIC',409);
  await request(apiRoot+'/requests/'+job.id+'/status',{status:'CANCELLED'},200,'PATCH',session.token);
});
test('email code sign in, recovery and revocation work without a phone',async()=>{
  const identity=await verify(await proof(login.email,'login'));
  assert.equal(identity.user.id,session.user.id);
  login.password=randomUUID();
  await verify({...await proof(login.email,'recovery'),newPassword:login.password});
  await request(apiRoot+'/auth/me',null,401,'GET',identity.token);
  session=await request(apiRoot+'/auth/login',login);
});
test('two-step login binds an email code to password validation',async()=>{
  await request(apiRoot+'/profile',{privacySettings:{twoFactorEnabled:true}},200,'PATCH',session.token);
  const challenge=await request(apiRoot+'/auth/login',login);
  assert.equal(challenge.requiresEmailVerification,true);
  assert.equal(challenge.token,undefined);
  const input={email:login.email,purpose:'second',emailCode:inbox.get(login.email+'second'),emailChallengeId:challenge.emailChallengeId};
  session=await verify(input);
  assert.ok(session.token);
  await verify(input,401);
});
test('disabled Firebase email identity cannot login',async()=>{
  await getAuth().updateUser(session.user.id,{disabled:true});
  await request(apiRoot+'/auth/login',login,403);
});
