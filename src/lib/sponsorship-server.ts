import {createHash} from 'node:crypto';
import {adminDb} from '@/firebase/admin-init';
import {SponsorError,defaultSponsorConfig,storedConfig,configInput,packageAmount,clean,safeId,istDay,cycleFor,cycleEnd,receiptReference,validateCycle,changeCycle,freezeEligible,allocation,paise,type SponsorConfig} from './sponsorship-management';
const cfg=()=>adminDb.collection('sponsorshipControl').doc('settings');
const pledges=()=>adminDb.collection('sponsorshipPledges');
const cycles=()=>adminDb.collection('sponsorshipCycles');
const audit=()=>adminDb.collection('sponsorshipAuditLogs');
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const stamp=()=>new Date().toISOString();
const privateConfig=(data:any)=>storedConfig(data?.settings);
const publicConfig=(s:SponsorConfig)=>({collectionOpen:s.collectionOpen,packages:s.packages.filter(p=>p.active)});
function publicPledge(id:string,d:any,s:SponsorConfig){
 const enabled=s.collectionOpen&&d.status==='PLEDGED'&&d.paymentAuthorized===true&&d.paymentUpi===s.upiId&&d.paymentName===s.payeeName;
 return {id,kind:d.kind,brandName:d.brandName,packageName:d.packageName,amountPaise:d.amountPaise,status:d.status,createdAt:d.createdAt,
  paymentAuthorized:d.paymentAuthorized===true,paymentCycle:d.paymentCycle??null,reference:d.reference??null,verifiedAt:d.verifiedAt??null,publicBrandApproved:d.publicBrandApproved===true,
  brandConsent:d.brandConsent===true,decisionReason:d.decisionReason??null, payment:enabled?{upiId:d.paymentUpi,payeeName:d.paymentName}:null};
}
async function activeAccount(uid:string){
 const data=(await adminDb.collection('users').doc(uid).get()).data();
 if(!data||![data.accountStatus,data.status].every(v=>v===undefined||v==='Active'||v==='ACTIVE'))throw new SponsorError('An active registered sponsor account is required.',403);
}
export async function sponsorPublic(){
 const s=privateConfig((await cfg().get()).data());
 const brands=await pledges().where('publicBrandApproved','==',true).limit(50).get();
 return {...publicConfig(s),brands:[...new Set(brands.docs.flatMap(d=>{const r=d.data();return r.status==='VERIFIED'&&r.brandConsent===true&&typeof r.brandName==='string'?[r.brandName]:[];}))].slice(0,20)};
}
export async function sponsorOwn(uid:string){
 await activeAccount(uid);
 const s=privateConfig((await cfg().get()).data());
 const rows=await pledges().where('owner','==',uid).limit(101).get();
 return {...publicConfig(s),pledges:rows.docs.sort((a,b)=>String(b.data().createdAt).localeCompare(String(a.data().createdAt))).slice(0,100).map(d=>publicPledge(d.id,d.data(),s)),limited:rows.size>100};
}
export async function sponsorAction(uid:string,body:any){
 await activeAccount(uid);
 if(body?.action==='pledge'){
  if(body.adultConsent!==true||!safeId(body.requestId)||typeof body.brandConsent!=='boolean')throw new SponsorError('Adult sponsor consent and request reference are required.');
  const brandName=clean(body.brandName,100),contactName=clean(body.contactName,100);
  const id=hash(uid+':'+body.requestId),ref=pledges().doc(id);
  const limiter=adminDb.collection('sponsorshipLimits').doc(hash(uid+':'+istDay()));
  return adminDb.runTransaction(async tx=>{
   const [prior,settings,limit]=await Promise.all([tx.get(ref),tx.get(cfg()),tx.get(limiter)]);
   const s=privateConfig(settings.data());
   if(prior.exists){if(prior.data()?.owner!==uid)throw new SponsorError('Forbidden',403);return publicPledge(id,prior.data(),s);}
   const count=limit.data()?.count??0;
   if(!Number.isSafeInteger(count)||count<0||count>=5)throw new SponsorError('Daily sponsorship request limit reached.',429);
   const packageInfo=packageAmount(s,body.kind,body.packageId,body.amount);
   const row={owner:uid,contactName,brandName,kind:body.kind,brandConsent:body.brandConsent,publicBrandApproved:false,...packageInfo,
    status:'PLEDGED',paymentAuthorized:s.collectionOpen,paymentUpi:s.collectionOpen?s.upiId:null,paymentName:s.collectionOpen?s.payeeName:null,
    createdAt:stamp(),policyVersion:'SP-1',adultConsent:true};
   tx.create(ref,row);tx.set(limiter,{count:count+1,day:istDay()});
   tx.create(audit().doc(),{action:'PLEDGE',entityId:id,actorUid:uid,createdAt:stamp()});
   return publicPledge(id,row,s);
  });
 }
 if(!safeId(body?.id))throw new SponsorError('Invalid pledge.');
 const ref=pledges().doc(body.id);
 return adminDb.runTransaction(async tx=>{
  const [snap,settings]=await Promise.all([tx.get(ref),tx.get(cfg())]);
  const d=snap.data(),s=privateConfig(settings.data());
  if(!d||d.owner!==uid)throw new SponsorError('Pledge not found.',404);
  if(body.action==='authorize'){
   if(!s.collectionOpen||d.status!=='PLEDGED'||d.paymentAuthorized===true)throw new SponsorError('Payment is not available for this pledge.',409);
   const patch={paymentAuthorized:true,paymentUpi:s.upiId,paymentName:s.payeeName,paymentAuthorizedAt:stamp()};
   tx.update(ref,patch);tx.create(audit().doc(),{action:'AUTHORIZE_PAYMENT',entityId:ref.id,actorUid:uid,createdAt:stamp()});
   return publicPledge(ref.id,{...d,...patch},s);
  }
  if(body.action==='proof'){
   const reference=receiptReference(body.reference);
   const date=clean(body.date,10);
   const cycle=cycleFor(date);
   if(date>istDay()||date<istDay(Date.parse(d.createdAt)))throw new SponsorError('Payment date must be between pledge creation and today.');
   if(d.status==='PENDING'&&d.reference===reference&&d.paymentDate===date)return publicPledge(ref.id,d,s);
   if(d.status!=='PLEDGED'||!d.paymentAuthorized||!d.paymentUpi)throw new SponsorError('No authorized sponsorship payment for this pledge.',409);
   const cr=cycles().doc(cycle),cs=await tx.get(cr),next=changeCycle(validateCycle(cs.data()),0,0,1);
   const patch={status:'PENDING',reference,paymentDate:date,paymentCycle:cycle,paymentSubmittedAt:stamp()};
   tx.set(cr,{...next,updatedAt:stamp()},{merge:true});tx.update(ref,patch);
   tx.create(audit().doc(),{action:'PAYMENT_PROOF',entityId:ref.id,actorUid:uid,cycle,createdAt:stamp()});
   return publicPledge(ref.id,{...d,...patch},s);
  }
  if(body.action==='withdrawBrand'){
   tx.update(ref,{brandConsent:false,publicBrandApproved:false});
   tx.create(audit().doc(),{action:'WITHDRAW_BRAND_CONSENT',entityId:ref.id,actorUid:uid,createdAt:stamp()});
   return publicPledge(ref.id,{...d,brandConsent:false,publicBrandApproved:false},s);
  }
  if(body.action==='cancel'){
   if(d.status!=='PLEDGED'||d.paymentAuthorized)throw new SponsorError('Only a pledge without payment authorization can be cancelled.',409);
   const patch={status:'CANCELLED',cancelledAt:stamp()};
   tx.update(ref,patch);tx.create(audit().doc(),{action:'CANCEL',entityId:ref.id,actorUid:uid,createdAt:stamp()});
   return publicPledge(ref.id,{...d,...patch},s);
  }
  throw new SponsorError('Unsupported action.');
 });
}
export async function sponsorAdminList(cursor?:string|null){
 const s=privateConfig((await cfg().get()).data());
 let query=pledges().orderBy('createdAt','desc').limit(51);
 if(cursor){if(!safeId(cursor))throw new SponsorError('Invalid report cursor.');const doc=await pledges().doc(cursor).get();if(!doc.exists)throw new SponsorError('Invalid report cursor.');query=pledges().orderBy('createdAt','desc').startAfter(doc).limit(51);}
 const [rows,periods]=await Promise.all([query.get(),cycles().orderBy('updatedAt','desc').limit(24).get()]);
 return {config:s,pledges:rows.docs.slice(0,50).map(d=>{const r=d.data();return {...publicPledge(d.id,r,s),contactName:r.contactName,brandConsent:r.brandConsent===true,paymentDate:r.paymentDate??null,payee:r.paymentUpi??null};}),
 nextCursor:rows.size>50?rows.docs[49].id:null,
 cycles:periods.docs.map(d=>{const c=validateCycle(d.data());return {id:d.id,...c,allocation:allocation(c.receivedPaise),frozenAt:d.data().frozenAt??null};})};
}
export async function sponsorAdminAction(uid:string,body:any,canConfigure:boolean){
 if(body?.action==='config'){
  if(!canConfigure)throw new SponsorError('Configuration permission required.',403);
  const settings=configInput(body.settings);
  if(settings.collectionOpen&&body.collectionAttestation!==true)throw new SponsorError('Confirm dedicated sponsorship account and approved collection terms.');
  return adminDb.runTransaction(async tx=>{
   const [old,methods]=await Promise.all([tx.get(cfg()),tx.get(adminDb.collection('configs').doc('paymentMethods'))]);
   const wallet=methods.data()??{};
   const prior=privateConfig(old.data());
   if(settings.collectionOpen&&[wallet.upiId,wallet.gpayUpiId,wallet.phonepeUpiId].some(x=>typeof x==='string'&&x.toLowerCase()===settings.upiId.toLowerCase()))throw new SponsorError('Use a dedicated sponsorship UPI ID, separate from wallet deposits.');
   if(prior.collectionOpen&&settings.collectionOpen&&(settings.upiId!==prior.upiId||settings.payeeName!==prior.payeeName))throw new SponsorError('Close collection before changing the payee.');
   tx.set(cfg(),{settings,updatedAt:stamp(),updatedBy:uid});
   // No UPI values in the audit entry or public payload.
   tx.create(audit().doc(),{action:'CONFIG',actorUid:uid,collectionOpen:settings.collectionOpen,packageCount:settings.packages.length,createdAt:stamp()});
   return {success:true};
  });
 }
 if(body?.action==='freeze'){
  const id=clean(body.cycle,9);cycleEnd(id);
  const ref=cycles().doc(id);
  return adminDb.runTransaction(async tx=>{
   const d=await tx.get(ref),c=validateCycle(d.data());
   if(!d.exists)throw new SponsorError('Cycle not found.',404);
   if(c.status==='FROZEN')return {success:true};
   freezeEligible(c,id,body.bankReconciled);
   const snapshot=allocation(c.receivedPaise);
   tx.update(ref,{status:'FROZEN',frozenAt:stamp(),frozenBy:uid,updatedAt:stamp(),snapshot});
   tx.create(audit().doc(),{action:'FREEZE_ACCOUNTING_ONLY',actorUid:uid,cycle:id,receivedPaise:c.receivedPaise,createdAt:stamp()});
   return {success:true};
  });
 }
 if(!safeId(body?.id))throw new SponsorError('Invalid pledge.');
 const ref=pledges().doc(body.id);
 return adminDb.runTransaction(async tx=>{
  const snap=await tx.get(ref),d=snap.data();
  if(!d)throw new SponsorError('Pledge not found.',404);
  if(body.action==='brand'){
   if(typeof body.approve!=='boolean'||d.status!=='VERIFIED'||body.approve&&!d.brandConsent)throw new SponsorError('Verified receipt and sponsor consent required.',409);
   tx.update(ref,{publicBrandApproved:body.approve,brandReviewedBy:uid,brandReviewedAt:stamp()});
   tx.create(audit().doc(),{action:'BRAND_REVIEW',actorUid:uid,entityId:ref.id,approved:body.approve,createdAt:stamp()});
   return {success:true};
  }
  if(!['verify','reject'].includes(body.action))throw new SponsorError('Unsupported action.');
  if(d.status==='VERIFIED'&&body.action==='verify')return {success:true};
  if(d.status==='REJECTED'&&body.action==='reject')return {success:true};
  if(d.status!=='PENDING'||!d.paymentCycle)throw new SponsorError('Only pending receipts can be reviewed.',409);
  const reason=clean(body.reason,500);
  const cr=cycles().doc(d.paymentCycle),cs=await tx.get(cr),c=validateCycle(cs.data());
  if(body.action==='verify'){
   if(body.bankVerified!==true||paise(body.verifiedAmount)!==d.amountPaise||body.bankDate!==d.paymentDate||receiptReference(body.bankReference)!==d.reference)throw new SponsorError('Bank amount, reference, date and independent confirmation must match.');
   if(d.owner===uid)throw new SponsorError('A sponsor cannot verify their own receipt.',403);
   const claim=adminDb.collection('paymentUtrClaims').doc(hash('incoming:'+d.reference));
   // Share the existing incoming UTR lock with wallet deposits and other payment flows.
   const [claimed,legacy]=await Promise.all([tx.get(claim),tx.get(adminDb.collection('transactions').limit(501))]);
   if(legacy.size>500)throw new SponsorError('Legacy payment inventory exceeds guarded reconciliation bound; contact finance before verifying.',409);
   if(claimed.exists||legacy.docs.some(x=>{const r=x.data();return String(r.type).toLowerCase()==='deposit'&&typeof r.referenceId==='string'&&r.referenceId.trim().toUpperCase().replace(/\s+/g,'')===d.reference;}))throw new SponsorError('Payment reference already exists in the accounting system.',409);
   const next=changeCycle(c,d.amountPaise,1,-1);
   tx.create(claim,{transactionId:'sponsorship:'+ref.id,userId:d.owner,normalizedUtr:d.reference,namespace:'incoming',source:'sponsorship',claimedAt:stamp()});
   tx.update(ref,{status:'VERIFIED',verifiedAt:stamp(),verifiedBy:uid,decisionReason:reason,bankVerified:true});
   tx.set(cr,{...next,updatedAt:stamp()},{merge:true});
   tx.create(audit().doc(),{action:'VERIFY_RECEIPT',entityId:ref.id,actorUid:uid,cycle:d.paymentCycle,amountPaise:d.amountPaise,reason,createdAt:stamp()});
  }else{
   const next=changeCycle(c,0,0,-1);
   tx.update(ref,{status:'REJECTED',decidedAt:stamp(),decidedBy:uid,decisionReason:reason,bankVerified:false});
   tx.set(cr,{...next,updatedAt:stamp()},{merge:true});
   tx.create(audit().doc(),{action:'REJECT_PROOF',entityId:ref.id,actorUid:uid,cycle:d.paymentCycle,reason,createdAt:stamp()});
  }
  return {success:true};
 });
}
