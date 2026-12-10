import {describe,it,expect} from 'vitest';
import {adminPermissions,permissionForAdminPath} from './admin-permissions';
const path='/api/admin/certificates/issue';
const allowed=(role:unknown,status:unknown,master=false)=>adminPermissions(role,status,master).includes(permissionForAdminPath(path));
describe('certificate issuance role policy',()=>{
 it('requires academic permission',()=>expect(permissionForAdminPath(path)).toBe('academic'));
 it.each(['Head Admin','Sub-admin','Academic Admin'])('allows active %s',role=>expect(allowed(role,'Active')).toBe(true));
 it.each(['Finance Admin','Support Admin','Student','unknown'])('denies %s',role=>expect(allowed(role,'Active')).toBe(false));
 it.each(['Inactive','Suspended',undefined])('denies inactive status %s',status=>expect(allowed('Academic Admin',status)).toBe(false));
 it('denies absent admin record',()=>expect(allowed(undefined,undefined)).toBe(false));
 it('allows verified master flag supplied by server auth',()=>expect(allowed(undefined,undefined,true)).toBe(true));
});
