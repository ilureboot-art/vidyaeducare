'use client';
import type {certificateGallery} from '@/lib/certificate-gallery-v12';
type Items=ReturnType<typeof certificateGallery>;
export function StudentCertificateGalleryV12({items,onDownload}:{items:Items;onDownload:(id:string)=>void}){
 return <section className="space-y-4" aria-label="Academic certificates"><h2 className="text-xl font-semibold">My certificates</h2>
 {items.length===0?<p>No certificates issued yet.</p>:<div className="grid gap-3 sm:grid-cols-2">{items.map(item=><article key={item.id} className="rounded-lg border p-4 space-y-2"><h3 className="font-semibold">{item.type.replace(/_/g,' ')}</h3><p>Standard {item.standard}</p><p>Issued {new Date(item.issuedAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}</p><p>Status: {item.status}</p><button type="button" disabled={!item.downloadAllowed||item.status!=='ACTIVE'} className="rounded border px-3 py-2 disabled:opacity-50" onClick={()=>{if(item.downloadAllowed&&item.status==='ACTIVE')onDownload(item.id);}}>Download certificate</button></article>)}</div>}
 </section>;
}
