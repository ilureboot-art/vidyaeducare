import {cyclePreview,QUIZCLASH_POOL_GROUPS,QUIZCLASH_PRIZE_SHARES} from './quizclash-prize-policy-v12';
import {normalizeUtr} from './payment-validation';
export const MAX_PAISA=1_000_000_000;
export type SponsorKind='IBA'|'EXTERNAL';
export type SponsorPackage={id:string;name:string;description:string;amountPaise:number;active:boolean};
export type SponsorConfig={collectionOpen:boolean;upiId:string;payeeName:string;packages:SponsorPackage[]};
export const defaultSponsorConfig:SponsorConfig={collectionOpen:false,upiId:'',payeeName:'',packages:[]};
export class SponsorError extends Error { constructor(message:string,public status=400){super(message);} }
export const safeId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
export function clean(v:unknown,max:number,required=true){
 if(typeof v!=='string'||v.length>max||/[\u0000-\u001f\u007f]/.test(v)||required&&!v.trim())throw new SponsorError('Invalid text field.');
 return v.trim();
}
export function paise(value:unknown,min=1):number{
 // Exact decimal conversion, with no floating-point rounding of money.
 if(typeof value!=='string'&&typeof value!=='number')throw new SponsorError('Enter a valid INR amount.');
 const s=String(value).trim();
 if(!/^\d{1,8}(\.\d{1,2})?$/.test(s))throw new SponsorError('Use a positive INR amount with at most two decimals.');
 const [whole,frac='']=s.split('.');
 const n=Number(whole)*100+Number(frac.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n<min||n>MAX_PAISA)throw new SponsorError('Invalid contribution amount.');
 return n;
}
export function configInput(v:any):SponsorConfig{
 if(typeof v?.collectionOpen!=='boolean'||!Array.isArray(v?.packages)||v.packages.length>15)throw new SponsorError('Invalid sponsorship settings.');
 const upiId=clean(v.upiId,100,false),payeeName=clean(v.payeeName,100,false);
 if(upiId&&!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(upiId))throw new SponsorError('Invalid sponsorship UPI ID.');
 if(v.collectionOpen&&(!upiId||!payeeName))throw new SponsorError('Configure a sponsorship payment account first.');
 const packages: SponsorPackage[]=v.packages.map((p:any)=>{
  if(!safeId(p?.id)||typeof p.active!=='boolean'||!Number.isSafeInteger(p.amountPaise)||p.amountPaise<100||p.amountPaise>MAX_PAISA)throw new SponsorError('Invalid sponsorship package.');
  return {id:p.id,name:clean(p.name,80),description:clean(p.description,200,false),amountPaise:p.amountPaise,active:p.active};
 });
 if(new Set(packages.map(p=>p.id)).size!==packages.length)throw new SponsorError('Duplicate package IDs.');
 return {collectionOpen:v.collectionOpen,upiId,payeeName,packages};
}
export function storedConfig(v:unknown):SponsorConfig{
 if(!v)return {...defaultSponsorConfig,packages:[]};
 try{return configInput(v);}catch{throw new SponsorError('Sponsorship configuration requires review.',503);}
}
export function packageAmount(config:SponsorConfig,kind:unknown,packageId:unknown,amount:unknown){
 if(kind!=='IBA'&&kind!=='EXTERNAL')throw new SponsorError('Choose the sponsor type.');
 const min=kind==='IBA'?1000:100;
 if(packageId==='custom')return {amountPaise:paise(amount,min),packageId:'custom',packageName:'Voluntary contribution'};
 const match=config.packages.find(p=>p.id===packageId&&p.active);
 if(!match||match.amountPaise<min)throw new SponsorError('This package is unavailable for your sponsor type.');
 return {amountPaise:match.amountPaise,packageId:match.id,packageName:match.name};
}
export function istDay(now=Date.now()){
 return new Date(now+19800000).toISOString().slice(0,10);
}
export function dayValid(day:unknown):day is string{
 return typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))&&new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;
}
export function cycleFor(day:string){
 if(!dayValid(day))throw new SponsorError('Invalid payment date.');
 return day.slice(0,7)+'-'+(Number(day.slice(8))<=15?'1':'2');
}
export function cycleEnd(id:string){
 if(!/^\d{4}-(0[1-9]|1[0-2])-[12]$/.test(id))throw new SponsorError('Invalid cycle.');
 const y=Number(id.slice(0,4)),m=Number(id.slice(5,7));
 if(y<2000||y>2099)throw new SponsorError('Invalid cycle.');
 return id.slice(0,7)+'-'+(id.endsWith('-1')?'15':String(new Date(Date.UTC(y,m,0)).getUTCDate()).padStart(2,'0'));
}
export function receiptReference(value:unknown){
 try{return normalizeUtr(value);}catch{throw new SponsorError('Enter a valid bank transaction reference (UTR).');}
}
export type CycleRecord={receivedPaise:number;verifiedCount:number;pendingCount:number;status:'OPEN'|'FROZEN'};
export const emptyCycle:CycleRecord={receivedPaise:0,verifiedCount:0,pendingCount:0,status:'OPEN'};
export function validateCycle(v:any):CycleRecord{
 if(!v)return {...emptyCycle};
 if(!['OPEN','FROZEN'].includes(v.status)||![v.receivedPaise,v.verifiedCount,v.pendingCount].every(n=>Number.isSafeInteger(n)&&n>=0))throw new SponsorError('Cycle accounting requires review.',409);
 return {receivedPaise:v.receivedPaise,verifiedCount:v.verifiedCount,pendingCount:v.pendingCount,status:v.status};
}
export function changeCycle(v:CycleRecord,amount:number,verifiedDelta:number,pendingDelta:number){
 if(v.status!=='OPEN')throw new SponsorError('This cycle is frozen. Finance reconciliation required.',409);
 const out=validateCycle({...v,receivedPaise:v.receivedPaise+amount,verifiedCount:v.verifiedCount+verifiedDelta,pendingCount:v.pendingCount+pendingDelta});
 if(out.receivedPaise>Number.MAX_SAFE_INTEGER/100)throw new SponsorError('Cycle exceeds accounting limit.',409);
 return out;
}
export function freezeEligible(cycle:CycleRecord,id:string,bankReconciled:unknown,now=Date.now()){
 if(bankReconciled!==true||cycle.status!=='OPEN'||cycle.pendingCount!==0||istDay(now)<=cycleEnd(id))throw new SponsorError('Freeze requires a completed cycle, no pending receipts and bank reconciliation.',409);
}
export function allocation(receivedPaise:number){
 const carry=Object.fromEntries(QUIZCLASH_POOL_GROUPS.map(g=>[g.id,0]));
 const r=cyclePreview(receivedPaise,carry);
 // Existing prize policy holds any residual paise; no rounding drift or redistribution.
 return {...r,shares:QUIZCLASH_PRIZE_SHARES,receivedPaise,unallocatedRoundingPaise:r.roundingPaise,
   groups:r.groups.map(({id,label,standard,stream,poolPaise})=>({id,label,standard,stream:stream??null,poolPaise}))};
}
export function formatINR(n:number){return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(n/100);}
