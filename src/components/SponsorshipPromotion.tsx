'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {HeartHandshake,ArrowRight,Share2} from 'lucide-react';
import {PromotionShare} from '@/components/PromotionShare';
import {SPONSORSHIP_TITLE,SPONSORSHIP_CAPTION,SPONSORSHIP_URL} from '@/lib/sponsorship-promotion';
export function SponsorshipPromotion(){
 const [data,setData]=useState<{collectionOpen:boolean;brands:string[]}|null>(null);
 useEffect(()=>{let live=true;fetch('/api/sponsorship',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{if(live&&d)setData(d);}).catch(()=>{});return()=>{live=false;};},[]);
 return <section className="mx-auto w-full max-w-6xl rounded-3xl border bg-gradient-to-br from-indigo-950 to-emerald-900 p-6 md:p-10 text-white">
 <div className="grid gap-6 md:grid-cols-[1.5fr_1fr] items-center"><div className="space-y-4"><HeartHandshake className="h-10 w-10 text-emerald-200"/><h2 className="text-3xl md:text-4xl font-bold">QuizClash Sponsorship Program</h2><p className="text-indigo-100">Support education through voluntary IBA and external sponsorship. Help build prize funds for all 13 standard and HSC stream-wise groups.</p><p className="text-sm text-emerald-100">{data?.collectionOpen?'Sponsorship payments available after registration.':'Register your sponsorship pledge; payment instructions subject to activation.'}</p><Link href="/sponsorship" className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-bold text-indigo-950">Become a Sponsor <ArrowRight size={18}/></Link></div><div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-white/10 p-4"><p className="text-4xl font-bold">80%</p><p>Prize fund</p></div><div className="rounded-xl bg-white/10 p-4"><p className="text-4xl font-bold">20%</p><p>Platform share</p></div><p className="col-span-2 text-xs text-indigo-100">Verified receipts only. Prize settlement remains subject to existing approval controls.</p></div></div>
 <div className="mt-6 space-y-4 border-t border-white/20 pt-6">
  <div className="space-y-2"><h3 className="flex items-center gap-2 text-xl font-bold"><Share2 size={20}/> Share the Sponsorship Program</h3>
   <p className="text-sm text-indigo-100">इयत्ता 4 ते 12 मधील विद्यार्थ्यांच्या शैक्षणिक प्रगतीसाठी ऐच्छिक प्रायोजकत्व. IBA किमान ₹10; इतर प्रायोजक ₹1 पासून. 11वी व 12वी Arts, Commerce आणि Science चे स्वतंत्र गट आहेत. निधीचे कालावधी: 1–15 व 16–महिनाअखेर (IST).</p>
   <p className="text-sm text-indigo-100">Share with families, local businesses and education supporters. Enquiries: <a className="font-semibold underline" href="tel:9167992350">9167992350</a>.</p>
  </div>
  <div className="space-y-3 rounded-xl bg-background p-4 text-foreground">
   <PromotionShare title={SPONSORSHIP_TITLE} description={SPONSORSHIP_CAPTION} path="/sponsorship" canonicalUrl={SPONSORSHIP_URL} shareLabel="Share sponsorship details"/>
   <a href={SPONSORSHIP_URL} className="block break-all text-xs text-primary underline"> {SPONSORSHIP_URL}</a>
  </div>
 </div>
 {!!data?.brands?.length&&<div className="mt-6 border-t border-white/20 pt-4"><h3 className="text-sm font-semibold">Our approved sponsors</h3><div className="mt-3 flex flex-wrap gap-2">{data.brands.map(name=><span key={name} className="rounded-lg bg-white/10 px-3 py-2">{name}</span>)}</div></div>}
 </section>;
}
