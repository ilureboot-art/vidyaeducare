"use client";

import {SeasonalControls} from './SeasonalControls';
import { useEffect, useMemo, useRef, useState } from 'react';
import { calendar, annualMockRows } from '@/lib/academic-v122';
import { ChampionshipDraft } from './ChampionshipDraft';
import { MixedImport } from './MixedImport';
import Papa from 'papaparse';
import { collection, doc, runTransaction, serverTimestamp, Timestamp, writeBatch, type Firestore } from 'firebase/firestore';
import { useAuth } from '@/firebase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import type { TestSet } from '@/lib/question-bank';
import type { ScheduledTest } from '@/lib/test-schedule';
import { buildScheduleReuseRows, istParts, parseIstDateTime, RESCHEDULE_HEADERS, SCHEDULE_HEADERS, validateConfirmableDrafts, validateScheduleRows, type ScheduleDraft } from '@/lib/bulk-test-schedule';

type Mode = 'schedule' | 'reschedule';
type Props = { db: Firestore; uid?: string; sets: TestSet[]; schedules: ScheduledTest[]; onComplete: () => Promise<void> | void };

function downloadCsv(filename: string, records: Record<string, string>[], columns: readonly string[]) {
  const csv = '\uFEFF' + Papa.unparse({ fields: [...columns], data: records.map(record => columns.map(column => record[column] || '')) });
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BulkTestSchedule({ db, uid, sets, schedules, onComplete }: Props) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [mode, setMode] = useState<Mode>('schedule');
  const [selected, setSelected] = useState<string[]>([]);
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current || !sets.length) return;
    initialized.current = true;
    const ids = new URLSearchParams(window.location.search).get('testSetIds')?.split(',') || [];
    if (ids.length) setSelected(ids.filter(id => sets.some(set => set.id === id)));
  }, [sets]);
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('11:00');
  const [interval, setInterval] = useState('1440');
  const [duration, setDuration] = useState('20');
  const [drafts, setDrafts] = useState<ScheduleDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const options = useMemo(() => mode === 'schedule' ? sets.map(set => ({ id: set.id, label: `${set.name} (${set.id})` })) : schedules.filter(schedule => new Date(schedule.dateTime) > new Date()).map(schedule => ({ id: schedule.id, label: `${schedule.testSetName} (${schedule.id})` })), [mode, sets, schedules]);

  const toggle = (id: string) => setSelected(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]);
  const switchMode = (next: Mode) => { setMode(next); setSelected([]); setDrafts([]); };
  const parseRows = (rows: Record<string, string>[], nextMode: Mode) => {
    const result = validateScheduleRows(rows, nextMode, sets, schedules);
    setDrafts(result);
    setRawRows(rows);
    toast({ title: 'CSV validated', description: `${result.length} rows; ${result.filter(item => item.errors.length).length} with errors.` });
  };

  const downloadTemplate = () => {
    const rows = mode === 'schedule'
      ? (selected.length ? sets.filter(set => selected.includes(set.id)) : sets).map(set => ({
        test_set_id: set.id, test_set_name: set.name, standard: set.standard,
        subject_name: set.subject, date: '', time: '', duration_minutes: '20',
      }))
      : schedules.filter(schedule => selected.includes(schedule.id)).map(schedule => {
        const current = istParts(new Date(schedule.dateTime));
        const set = sets.find(item => item.id === schedule.testSetId);
        return {
          schedule_id: schedule.id, test_set_id: schedule.testSetId,
          test_set_name: set?.name || schedule.testSetName,
          standard: set?.standard || schedule.standard || '',
          subject_name: set?.subject || schedule.subject || '',
          current_date: current.date, current_time: current.time,
          date: '', time: '', duration_minutes: String(schedule.duration),
        };
      });
    downloadCsv(`mcq-${mode}-template.csv`, rows, mode === 'schedule' ? SCHEDULE_HEADERS : RESCHEDULE_HEADERS);
  };

  const downloadScheduledForReuse = () => {
    const { rows, skippedScheduleIds } = buildScheduleReuseRows(schedules, sets);
    if (!rows.length) {
      toast({ variant: 'destructive', title: 'No reusable scheduled tests found' });
      return;
    }
    downloadCsv('mcq-scheduled-tests-for-next-schedule.csv', rows, SCHEDULE_HEADERS);
    toast({
      title: 'Scheduled tests downloaded',
      description: `${rows.length} rows ready for date/time editing and new scheduling.${skippedScheduleIds.length ? ` ${skippedScheduleIds.length} rows skipped because their test set no longer exists.` : ''}`,
    });
  };

  const upload = (file?: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') || file.size > 2_000_000) {
      toast({ variant: 'destructive', title: 'Use a CSV smaller than 2 MB' }); return;
    }
    Papa.parse<Record<string, string>>(file, {
      header: true, skipEmptyLines: 'greedy', complete: result => {
        const headers = mode === 'schedule' ? SCHEDULE_HEADERS : RESCHEDULE_HEADERS;
        const fields = (result.meta.fields || []).map(field => field.replace(/^\uFEFF/, '').trim());
        if (result.errors.length || headers.some(header => !fields.includes(header)) || result.data.length === 0) {
          setDrafts([]);
          toast({ variant: 'destructive', title: 'Invalid CSV', description: `Required columns: ${headers.join(', ')}. ${result.errors[0]?.message || ''}` }); return;
        }
        parseRows(result.data.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key.replace(/^\uFEFF/, '').trim(), value]))), mode);
      }, error: error => toast({ variant: 'destructive', title: 'CSV read failed', description: error.message }),
    });
  };

  const autoSchedule = () => {
    const minutes = Number(interval);
    if (!startDate || !/^\d+$/.test(interval) || minutes < 1 || !selected.length) {
      toast({ variant: 'destructive', title: 'Select test sets, a start date and a positive interval' }); return;
    }
    const first = parseIstDateTime(startDate, startTime);
    if (!first) { toast({ variant: 'destructive', title: 'Invalid start date or time' }); return; }
    const rows = selected.map((id, index) => {
      const next = istParts(new Date(new Date(first).getTime() + index * minutes * 60_000));
      const set = sets.find(item => item.id === id)!;
      return {
        test_set_id: id, test_set_name: set.name, standard: set.standard,
        subject_name: set.subject, date: next.date, time: next.time,
        duration_minutes: duration,
      };
    });
    parseRows(rows, 'schedule');
  };

  const confirm = async () => {
    if (!drafts.length || drafts.some(item => item.errors.length) || !user || busy) return;
    setBusy(true);
    try {
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` };
      const response = await fetch('/api/admin/schedules/bulk', { method: 'POST', headers, body: JSON.stringify({ mode, rows: rawRows }) });
      const preview = await response.json();
      if (!response.ok) throw new Error(preview.error || preview.errors?.join('\n') || 'Preview failed.');
      if (!window.confirm(`Server preview: ${preview.affected} sessions will be ${mode === 'schedule' ? 'created' : 'rescheduled'}, ${preview.blocked} blocked. All changes commit together and are audited. Confirm?`)) return;
      const commit = await fetch('/api/admin/schedules/bulk', { method: 'POST', headers, body: JSON.stringify({ previewId: preview.previewId }) });
      const result = await commit.json();
      if (!commit.ok) throw new Error(result.error);
      toast({ title: 'Bulk operation completed', description: `${result.affected} sessions saved. Audit trail recorded.` });
      setDrafts([]); setSelected([]); await onComplete();
    } catch (error) {
      toast({ variant: 'destructive', title: 'Bulk operation stopped', description: error instanceof Error ? error.message : 'Refresh and try again.' });
      await onComplete();
    } finally { setBusy(false); }
  };

  const [year,setYear] = useState(()=>{
    const [y,m]=istParts(new Date()).date.split('-').map(Number);
    return y - Number(m<6);
  });
  const [competition,setCompetition]=useState('');
  const [preview,setPreview]=useState<{digest:string;review:unknown;frozen:boolean;published?:boolean}|null>(null);
  const [revision,setRevision]=useState('');
  async function saveCompetition(action:'approve'|'cancel',form?:FormData){
    if(!user||busy) return;
    setBusy(true);
    try{
      const fields=Object.fromEntries(form?.entries()??[]);
      const response=await fetch('/api/admin/schedules/competition',{method:'POST',
        headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
        body:JSON.stringify({...fields,id:competition,year,revision:revision||undefined,action,
          subjectIds:String(fields.subjects??'').split(',').map(s=>s.trim()),
          allocation:fields.allocation?JSON.parse(String(fields.allocation)):undefined,
          chapterQuotas:fields.quotas?JSON.parse(String(fields.quotas)):undefined})});
      const result=await response.json();
      if(!response.ok) throw Error(result.error);
      setRevision(result.revision??'');setPreview(null);
      toast({title:result.status==='DRAFT'?'Approved draft saved':'Competition cancelled'});
    }catch(e){toast({variant:'destructive',title:e instanceof Error?e.message:'Invalid competition'});}
    finally{setBusy(false);}
  }
  async function reviewMixed(confirm?:string,action?:string){
    if(!user||busy) return;
    setBusy(true);
    try{
      const res=await fetch('/api/admin/schedules/mixed',{method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+await user.getIdToken()},
        body:JSON.stringify({id:competition,confirm,action})});
      const data=await res.json();
      if(!res.ok) throw Error(data.error);
      setPreview(data);
    }catch(e){
      setPreview(null);
      toast({variant:'destructive',title:e instanceof Error?e.message:'Unable to review competition'});
    }finally{setBusy(false);}
  }
  const [subjectId,setSubjectId]=useState('');
  const [medium,setMedium]=useState('');
  const [shared,setShared]=useState(false);
  const [close,setClose]=useState('');
  const [mapping,setMapping]=useState<{digest:string;changes:unknown;dryRun:boolean}>();
  async function reconcile(confirm?:string){
    if(!user||busy) return;
    setBusy(true);
    try{
      const response=await fetch('/api/admin/schedules/reconcile',{method:'POST',
        headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},
        body:JSON.stringify({ids:selected,year,medium,subjectId,start:startTime,close,confirm,shared})});
      const data=await response.json();
      if(!response.ok) throw Error(data.error);
      setMapping(data);
      if(!data.dryRun) await onComplete();
    }catch(e){setMapping(undefined);toast({variant:'destructive',title:e instanceof Error?e.message:'Invalid mapping'});}
    finally{setBusy(false);}
  }
  useEffect(()=>setMapping(undefined),[selected,year,medium,subjectId,startTime,close,shared]);
  function downloadYear(){
    try{
      const ordered=selected.map(id=>sets.find(s=>s.id===id)).filter((s):s is TestSet=>!!s);
      const rows=annualMockRows(year,ordered,startTime);
      downloadCsv('annual-mock-review-'+year+'.csv',rows,SCHEDULE_HEADERS);
    }catch(error){
      toast({variant:'destructive',title:error instanceof Error?error.message:'Invalid annual allocation'});
    }
  }
  async function downloadInventory(){
    if(!user) return;
    setBusy(true);
    try {
      const response=await fetch('/api/admin/schedules/inventory?year='+year,{
        headers:{Authorization:'Bearer '+await user.getIdToken()}
      });
      if(!response.ok) throw Error('Inventory unavailable');
      const link=document.createElement('a');
      link.href=URL.createObjectURL(await response.blob());
      link.download='academic-dry-run-'+year+'.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    } catch {toast({variant:'destructive', title:'Inventory unavailable. Check academic permissions and connection.'});}
    finally {setBusy(false);}
  }

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <label>Academic year starting June
        <Input type="number" min={2000} max={2099} value={year} onChange={e=>setYear(Number(e.target.value))}/>
      </label>
      <Button variant="outline" disabled={busy||!user} onClick={downloadInventory}>Download inventory and Sunday dry run</Button>
    </div>
    <ChampionshipDraft/>
    <SeasonalControls/>
    <MixedImport/>
    <details className="rounded border p-3">
      <summary>Mixed QuizClash curriculum</summary>
      <label>Approved draft competition ID<Input disabled={busy} value={competition}
        onChange={e=>{setCompetition(e.target.value);setPreview(null);setRevision('');}}/></label>
      <details className="my-3">
        <summary>Schedule, revise or cancel a competition</summary>
        <label>Current revision for changes<Input value={revision} onChange={e=>setRevision(e.target.value)}/></label>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void saveCompetition('approve',new FormData(e.currentTarget));}}>
          <label>Standard<select name="standard" className="block w-full border p-2">{[4,5,6,7,8,9,10].map(n=><option key={n}>{n}th</option>)}</select></label>
          <label>Competition date (IST)<Input required type="date" name="date" list="sundays"/></label>
          <datalist id="sundays">{Number.isInteger(year)&&year>=2000&&year<=2099&&calendar(year).filter(s=>s.kind==='quiz').map(s=><option key={s.date} value={s.date}/>)}</datalist>
          <label>Start (IST)<Input required type="time" name="start" defaultValue="11:00"/></label>
          <label>End (IST)<Input required type="time" name="end" defaultValue="12:00"/></label>
          <label>All subject IDs, comma separated<Input required name="subjects"/></label>
          <label>Exception reason<Input name="exception"/></label>
          <label>Optional subject counts (JSON)<Input name="allocation" placeholder='{"math":13,"science":12}'/></label>
          <label>Optional chapter quotas (JSON)<Input name="quotas" placeholder='[{"subjectId":"math","part":"I","number":"1","count":13}]'/></label>
          <Button disabled={busy||!competition}>Approve scope and save draft</Button>
        </form>
        <Button type="button" variant="outline" disabled={!revision||busy} onClick={()=>{if(window.confirm('Cancel this future competition?')) void saveCompetition('cancel');}}>Cancel competition</Button>
      </details>
      <Button disabled={!competition||busy} onClick={()=>reviewMixed()}>Check sources and quotas</Button>
      {preview&&<><pre className="max-h-72 overflow-auto text-xs">{JSON.stringify(preview.review,null,2)}</pre>
        {preview.published?<p>Competition published</p>:preview.frozen?<Button disabled={busy} onClick={()=>reviewMixed(preview.digest,'publish')}>Publish frozen revision</Button>:
          <Button disabled={busy} onClick={()=>reviewMixed(preview.digest)}>Freeze reviewed revision</Button>}</>}
    </details>
    {mode==='schedule' && <div className="space-y-2">
      <details>
        <summary>Reconcile 20 selected sets with the academic year</summary>
        <label>Official subject ID<Input value={subjectId} onChange={e=>setSubjectId(e.target.value)}/></label>
        <label><input type="checkbox" checked={shared} onChange={e=>{setShared(e.target.checked);if(e.target.checked)setMedium('Marathi');}}/> Shared Marathi / English / Semi-English (reviewed Std 4/5 paid, 2027-28 only)</label>
        <label>Canonical bank medium<select value={medium} disabled={shared} onChange={e=>setMedium(e.target.value)}>
          <option value="">Select</option><option>Marathi</option><option>English</option><option>Semi-English</option>
        </select></label>
        <label>Closing time (IST)<Input type="time" value={close} onChange={e=>setClose(e.target.value)}/></label>
        <Button disabled={busy||!close||!medium||!subjectId||selected.length!==20} onClick={()=>reconcile()}>Review annual mapping</Button>
        {mapping&&<><pre className="max-h-64 overflow-auto">{JSON.stringify(mapping.changes,null,2)}</pre>
          {mapping.dryRun?<Button disabled={busy} onClick={()=>{if(window.confirm('Apply the reviewed future sessions?')) void reconcile(mapping.digest);}}>Apply reviewed dates</Button>:<p>Mapping committed</p>}</>}
      </details>
      <p className="text-sm">Select 20 approved sets for one subject in delivery order. Review the Sunday dates, IST start and subject windows before importing.</p>
      <Button variant="outline" disabled={busy} onClick={downloadYear}>Download annual mock CSV ({selected.length}/20)</Button>
    </div>}
    <div className="flex flex-wrap gap-2"><Button variant={mode === 'schedule' ? 'default' : 'outline'} onClick={() => switchMode('schedule')}>New schedules</Button><Button variant={mode === 'reschedule' ? 'default' : 'outline'} onClick={() => switchMode('reschedule')}>Reschedule existing</Button></div>
    <p className="text-sm text-muted-foreground">CSV includes Test Set ID, Test Set Name, Std, Subject Name, Date, Time and Duration. Times use Asia/Kolkata (IST), YYYY-MM-DD and 24-hour HH:mm. Select sessions for the reschedule template.</p>
    <div className="max-h-40 overflow-y-auto rounded-md border p-2 space-y-1">
      {options.map(option => <label key={option.id} className="flex items-center gap-2 text-sm p-1"><Checkbox checked={selected.includes(option.id)} onCheckedChange={() => toggle(option.id)} />{option.label}</label>)}
    </div>
    {mode === 'schedule' && <div className="grid grid-cols-2 md:grid-cols-4 gap-2"><Input aria-label="Start date" type="date" value={startDate} onChange={event => setStartDate(event.target.value)} /><Input aria-label="Start time" type="time" value={startTime} onChange={event => setStartTime(event.target.value)} /><Input aria-label="Interval minutes" type="number" min="1" value={interval} onChange={event => setInterval(event.target.value)} placeholder="Interval (minutes)" /><Input aria-label="Duration minutes" type="number" min="1" max="300" value={duration} onChange={event => setDuration(event.target.value)} placeholder="Duration (minutes)" /></div>}
    <div className="flex flex-wrap gap-2">
      {mode === 'schedule' && <Button variant="secondary" onClick={autoSchedule}>Bulk Auto Schedule → Preview</Button>}
      <Button variant="outline" onClick={downloadTemplate} disabled={mode === 'reschedule' && !selected.length}>Download CSV Template</Button>
      {mode === 'schedule' && <Button variant="outline" onClick={downloadScheduledForReuse} disabled={!schedules.length}>Download Scheduled Tests for Reuse</Button>}
      <Input aria-label="Upload schedule CSV" className="max-w-xs" type="file" accept=".csv,text/csv" onChange={event => { upload(event.target.files?.[0]); event.target.value = ''; }} />
    </div>
    {mode === 'schedule' && <p className="text-xs text-muted-foreground">Reuse download contains existing dates and times. Edit them before upload; unchanged rows are rejected as duplicate schedules.</p>}
    {drafts.length > 0 && <div className="space-y-2"><p className="font-medium">Preview: {drafts.length} rows, {drafts.filter(item => item.errors.length).length} errors</p><div className="max-h-60 overflow-auto border rounded-md text-sm">{drafts.map(item => <div className="border-b p-2" key={item.row}>Row {item.row}: {item.testSet?.name || 'Unknown set'} · {item.schedule?.id || 'New session'} · {item.dateTime || 'Invalid time'} · {item.duration} min {item.errors.length ? <span className="text-destructive">— {item.errors.join('; ')}</span> : null}</div>)}</div><Button disabled={busy || !uid || drafts.some(item => item.errors.length)} onClick={confirm}>{busy ? 'Saving…' : `Confirm ${mode} (${drafts.length})`}</Button></div>}
  </div>;
}

