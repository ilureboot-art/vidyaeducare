import {certificateVerificationUrl} from './certificate-verification-url-v12';
export type LocalQrEncoder={toDataURL(value:string,options:{width:number;margin:number;errorCorrectionLevel:'M'}):Promise<string>};
export async function certificateQrImage(encoder:LocalQrEncoder,trustedOrigin:string,code:string){
 const url=certificateVerificationUrl(trustedOrigin,code);
 const dataUrl=await encoder.toDataURL(url,{width:512,margin:4,errorCorrectionLevel:'M'});
 if(!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(dataUrl))throw Error('Invalid QR image output');
 return {url,dataUrl};
}
