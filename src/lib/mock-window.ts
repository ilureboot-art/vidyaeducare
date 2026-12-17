type Window={dateTime:string;duration:number;closesAt?:string};
export function mockClose(test:Window){
  const start=Date.parse(test.dateTime);
  const minEnd=start+(test.duration||30)*60000;
  const end=test.closesAt?Date.parse(test.closesAt):minEnd;
  return new Date(Number.isFinite(end)&&end>=minEnd?end:minEnd);
}
export function mockOverride(dateTime:string,closesAt:string,duration:number,now:number){
  const start=Date.parse(dateTime),end=Date.parse(closesAt);
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<=now||
    !Number.isInteger(duration)||duration<1||duration>300||end-start<duration*60000)
    throw Error('Provide a future start and enough time for a complete attempt.');
  return {dateTime:new Date(start).toISOString(),closesAt:new Date(end).toISOString(),duration};
}
