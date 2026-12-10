'use client';
import {useEffect,useState} from 'react';
export function CertificatePdfActionsV12({pdfBlob,certificateId}:{pdfBlob:Blob;certificateId:string}){
 const [url,setUrl]=useState('');
 useEffect(()=>{
 if(pdfBlob.type!=='application/pdf'||!/^[a-f0-9]{64}$/.test(certificateId)){setUrl('');return;}
 const objectUrl=URL.createObjectURL(pdfBlob);
 setUrl(objectUrl);
 return ()=>URL.revokeObjectURL(objectUrl);
 },[pdfBlob,certificateId]);
 if(!url)return <p role="status">Certificate PDF unavailable.</p>;
 return <div className="flex flex-wrap gap-3">
 <a className="rounded border px-4 py-2" href={url} download={'Vidya-Educare-Certificate-'+certificateId.slice(0,16)+'.pdf'}>Download PDF</a>
 <a className="rounded border px-4 py-2" href={url} target="_blank" rel="noopener noreferrer">Open PDF / Print</a>
 <p className="w-full text-sm">Use the PDF viewer print command or your device print menu.</p>
 </div>;
}
