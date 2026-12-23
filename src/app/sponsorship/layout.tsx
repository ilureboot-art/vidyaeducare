import type {Metadata} from 'next';
import type {ReactNode} from 'react';
import {SPONSORSHIP_TITLE,SPONSORSHIP_SUMMARY,SPONSORSHIP_URL} from '@/lib/sponsorship-promotion';
// The existing root layout owns the page title. Social preview fields are route-specific.
export const metadata:Metadata={
 alternates:{canonical:SPONSORSHIP_URL},
 openGraph:{type:'website',title:SPONSORSHIP_TITLE,description:SPONSORSHIP_SUMMARY,url:SPONSORSHIP_URL,siteName:'VIDYA EDUCARE'},
 twitter:{card:'summary',title:SPONSORSHIP_TITLE,description:SPONSORSHIP_SUMMARY},
};
export default function SponsorshipLayout({children}:{children:ReactNode}){return <>{children}</>;}
