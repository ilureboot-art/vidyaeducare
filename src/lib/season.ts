export const streams=['Arts','Commerce','Science'];
export function summer(year:number){
  if(!Number.isInteger(year)||year<2000||year>2100) throw Error('Invalid year');
  const events=[];
  for(let i=1;i<=61;i++){
    const start=Date.UTC(year,3,i,5,30);
    if(new Date(start).getUTCDay()) continue;
    for(let grade=4;grade<=12;grade++){
      events.push({id:'gk-'+new Date(start).toISOString().slice(0,10)+'-'+grade,
        standard:grade+'th',start,end:start+3600000,latest:start+2400000,duration:20});
    }
  }
  return events;
}
export function progression(grade:number,year:number,stream:string){
  if(!Number.isInteger(grade)||grade<4||grade>12||!Number.isInteger(year)||year<2000||year>2099)
    throw Error('Invalid progression');
  if(grade===12)return {completed:true} as const;
  if(grade>=10&&!streams.includes(stream))throw Error('Verified stream required');
  return {completed:false,standard:(grade+1)+'th',academicYear:(year+1)+'-'+(year+2),stream:grade>=10?stream:''} as const;
}
export function academicOnly(row:{kind?:string;season?:string;competitionType?:string}){
  return ![row.kind,row.season,row.competitionType].some(v=>v&&/gk|summer/i.test(v));
}
export function regularWindow(start:number,end:number,exception:boolean){
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return false;
  const year=new Date(start+19800000).getUTCFullYear();
  if(end>Date.UTC(year+1,5,1))return false;
  for(const y of [year,year+1]){
    const april=Date.UTC(y,3,1)-19800000,june=Date.UTC(y,5,1)-19800000;
    if(start<june&&end>april){
      if(!exception||summer(y).some(slot=>slot.start<end&&slot.end>start))return false;
    }
  }
  return true;
}
export function timedService(flag:unknown,until:unknown,now:number){
  if(until===undefined)return flag===true;
  const ms=until instanceof Date?until.getTime():typeof until==='number'?until:
    typeof until==='string'?Date.parse(until):NaN;
  return Number.isFinite(ms)&&ms>now;
}
export function schoolYear(now:number){
  const ist=new Date(now+19800000);
  const year=ist.getUTCFullYear()-(ist.getUTCMonth()<5?1:0);
  return year+'-'+(year+1);
}
