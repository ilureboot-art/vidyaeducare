import {jsPDF} from 'jspdf';
import {certificateQrImage,type LocalQrEncoder} from './certificate-qr-v12';
import {CERTIFICATE_TYPES,type CertificateType} from './recognition-certificate-v12';
type CertificatePdfInput={id:string;studentName:string;standard:number;type:CertificateType;issuedAt:string;verificationCode:string;status:'ACTIVE'|'REVOKED'};
// Render only authorized registry records. This function does not issue certificates.
export async function renderCertificatePdf(record:CertificatePdfInput,encoder:LocalQrEncoder,trustedOrigin:string){
 if(record.status!=='ACTIVE'||!/^[a-f0-9]{64}$/.test(record.id)||!record.studentName.trim()||record.studentName.length>120||!CERTIFICATE_TYPES.includes(record.type)||!Number.isInteger(record.standard)||record.standard<4||record.standard>10||!Number.isFinite(Date.parse(record.issuedAt)))throw Error('Invalid certificate record');
 if(!/^[\x20-\x7e]+$/.test(record.studentName))throw Error('Unicode certificate font required');
 const qr=await certificateQrImage(encoder,trustedOrigin,record.verificationCode);
 const pdf=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
 pdf.setDrawColor(35,55,85);pdf.setLineWidth(1);pdf.rect(8,8,281,194);
 pdf.setFontSize(28);pdf.text('VIDYA EDUCARE',148.5,32,{align:'center'});
 pdf.setFontSize(20);pdf.text(record.type.replace(/_/g,' '),148.5,49,{align:'center'});
 pdf.setFontSize(13);pdf.text('Presented to',148.5,66,{align:'center'});
 pdf.setFontSize(22);pdf.text(pdf.splitTextToSize(record.studentName,245),148.5,80,{align:'center'});
 pdf.setFontSize(13);pdf.text('Standard '+record.standard+' | Issued '+new Date(record.issuedAt).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}),148.5,108,{align:'center'});
 pdf.addImage(qr.dataUrl,'PNG',128.5,118,40,40);
 pdf.link(128.5,118,40,40,{url:qr.url});
 pdf.setFontSize(10);pdf.text('Scan to verify this academic certificate',148.5,165,{align:'center'});
 pdf.text(record.verificationCode,148.5,174,{align:'center'});
 pdf.text('Academic recognition only - no monetary value',148.5,188,{align:'center'});
 return pdf;
}
export function downloadCertificatePdf(pdf:jsPDF,id:string){
 if(!/^[a-f0-9]{64}$/.test(id))throw Error('Invalid certificate ID');
 pdf.save('Vidya-Educare-Certificate-'+id.slice(0,16)+'.pdf');
}
