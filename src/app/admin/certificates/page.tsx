'use client';
import {useAuth} from '@/firebase';
import {AdminCertificateManagementV12} from '@/components/admin-certificate-management-v12';
export default function AdminCertificatesPage(){
 const {user,loading,isAdmin,isResolved}=useAuth();
 if(loading||!isResolved)return <p role="status">Loading…</p>;
 if(!user||!isAdmin)return null;
 return <AdminCertificateManagementV12 key={user.uid} getToken={()=>user.getIdToken()}/>;
}
