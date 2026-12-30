const assert = require('node:assert/strict');
const {test,before,after} = require('node:test');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const express=require('express');
process.env.JWT_SECRET=randomUUID();
const {authRouter}=require('../routes/api');
const app=express();
app.use(express.json());
app.use('/auth',authRouter);
let server;
before(async()=>{ server=app.listen(0,'127.0.0.1'); await once(server,'listening'); });
after(()=>server.close());
for(const path of ['firebase-register','firebase-recover-password','login/verify-phone','register','forgot-password']){
  test('phone/legacy route retired: '+path,async()=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/auth/'+path,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:'untrusted',role:'MECHANIC'})});
    assert.equal(response.status,410);
    assert.equal((await response.json()).token,undefined);
  });
}
const AuthService=require('../services/AuthService');
const service=new AuthService();
test('signup requires completed email verification',async()=>{
  await assert.rejects(service.registerDriver({email:'valid@example.invalid',password:'password',fullName:'User'}),{status:401});
});
test('privileged signup is refused',async()=>{
  for(const role of ['ADMIN','MECHANIC']){
    await assert.rejects(service.registerDriver({role,email:'valid@example.invalid',password:'password',fullName:'User'}),{status:400});
  }
});
test('staff cannot switch to a user role',async()=>{
  await assert.rejects(service.switchRole({role:'ADMIN'},'DRIVER'),{status:403});
});
test('passwordless code cannot bypass two-step login or authenticate inactive users',()=>{
  const user={emailVerified:true,role:'DRIVER',isActive:true,id:'driver',privacySettings:{twoFactorEnabled:true}};
  assert.equal(service.emailBinding(user,'login'),null);
  assert.equal(service.emailBinding({...user,isActive:false},'second'),null);
  assert.equal(service.emailBinding({...user,role:'ADMIN'},'second'),null);
});
