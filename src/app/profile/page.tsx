"use client";
import {visibleMockForMedium} from '@/lib/shared-mock-scope';
import {isS6Scope} from '@/lib/s6-english-scope';
import {schoolYear} from '@/lib/season';
import {Progression} from '@/components/Progression';
import {AnnualResult} from '@/components/AnnualResult';
import {mockClose} from '@/lib/mock-window';
import { chapterTitle } from '@/lib/academic-v122';
import { PageInstructions } from "@/components/PageInstructions";

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { User, Mail, Calendar, Phone, GraduationCap, Trash2, PlusCircle, BookOpen, Loader2, BarChart2, Users, BrainCircuit, Sparkles, ScrollText, ArrowRight, Trophy, Award, IndianRupee, Star, Target, Search, AlertCircle, Clock, Info, History, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { ResponsiveContainer, BarChart, XAxis, YAxis, Tooltip, Bar, CartesianGrid, Cell } from "recharts";
import { format, addMinutes, isAfter, isBefore } from "date-fns";
import type { StudentProfile } from "@/lib/student-data";
import type { ScheduledTest } from "@/lib/test-schedule";
import { useAuth, useDb } from "@/firebase";
import { doc, collection, getDocs, query, where, DocumentData, onSnapshot } from "firebase/firestore";
import ProtectedRoute from "@/components/ProtectedRoute";
import UserLayout from "@/components/UserLayout";
import { cn } from "@/lib/utils";
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { Checkbox } from "@/components/ui/checkbox";
import { type AcademicConfig, defaultAcademicConfig } from "@/lib/academic-config";
import { type StoreConfig, defaultStoreConfig } from "@/lib/store-config";
import { getMockTestAccess, isFreeMonthMockTest } from "@/lib/mock-test-access";
import { getMockTestRewardEligibility } from "@/lib/mock-test-rewards";
import { getMistakeNotebookSummary, getProfileAccessSummary, normalizeStudyGoals, sortProfileTestHistory, type ProfileTestResult } from "@/lib/profile-insights";

const BADGE_COLORS = {
    'Platinum': 'text-slate-400 fill-slate-100',
    'Gold': 'text-yellow-500 fill-yellow-100',
    'Silver': 'text-gray-400 fill-gray-100',
    'Bronze': 'text-amber-600 fill-amber-100',
};

function ProfilePageContent() {
    const { toast } = useToast();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, isResolved } = useAuth();
    const db = useDb();
    
    const [parentProfile, setParentProfile] = useState<DocumentData | null>(null);
    const [students, setStudents] = useState<StudentProfile[]>([]);
    const [accessTime,setAccessTime]=useState(Date.now);
    useEffect(()=>{
        const times=students.flatMap(s=>s.mockTestEntitlement?[Date.parse(s.mockTestEntitlement.startsAt),Date.parse(s.mockTestEntitlement.expiresAt)]:[]);
        const next=Math.min(...times.filter(t=>t>accessTime));
        if(!Number.isFinite(next))return;
        const timer=setTimeout(()=>setAccessTime(Date.now()),Math.min(2147483647,Math.max(1,next-Date.now())));
        return ()=>clearTimeout(timer);
    },[students,accessTime]);
    const paidNow=(profile?:StudentProfile|null)=>{
        const grant=profile?.mockTestEntitlement;
        return grant?.status==='ACTIVE'&&grant.accessType==='PAID_SUBSCRIPTION'&&grant.verifiedPaid===true&&
          Date.parse(grant.startsAt)<=accessTime&&accessTime<Date.parse(grant.expiresAt);
    };

    const [validCodes, setValidCodes] = useState<string[]>([]);
    const registrationRequest = useRef<{ payload: string; id: string } | null>(null);
    const studentAction = async (body: Record<string, unknown>) => {
        if (!user) throw new Error("Please sign in.");
        const response = await fetch("/api/students", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify(body) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Student update failed.");
        return data;
    };
    const [isLoading, setIsLoading] = useState(true);
    const [studentSearchTerm, setStudentSearchTerm] = useState("");
    
    const [isAddStudentOpen, setIsAddStudentOpen] = useState(false);
    const [activationCode, setActivationCode] = useState("");
    const [isCodeVerified, setIsCodeVerified] = useState(false);
    const [isTrialSignup, setIsTrialSignup] = useState(false);
    
    const [isTestDialogOpen, setIsTestDialogOpen] = useState(false);
    const [selectedStudentForTest, setSelectedStudentForTest] = useState<StudentProfile | null>(null);
    const [availableTests, setAvailableTests] = useState<ScheduledTest[]>([]);
    const [isLoadingTests, setIsLoadingTests] = useState(false);

    const [academicConfig, setAcademicConfig] = useState<AcademicConfig>(defaultAcademicConfig);
    const [storeConfig, setStoreConfig] = useState<StoreConfig | null>(null);
    const [selectedSubject, setSelectedSubject] = useState<string | null>(null);
    const [selectedSubjectsForNewStudent, setSelectedSubjectsForNewStudent] = useState<string[]>([]);
    const [isManageSubjectsOpen, setIsManageSubjectsOpen] = useState(false);
    const [selectedStudentForManageSubjects, setSelectedStudentForManageSubjects] = useState<StudentProfile | null>(null);
    const [selectedSubjectsForManage, setSelectedSubjectsForManage] = useState<string[]>([]);
    const [testHistoryByStudent, setTestHistoryByStudent] = useState<Record<string, ProfileTestResult[]>>({});
    const [selectedStudentForHistory, setSelectedStudentForHistory] = useState<StudentProfile | null>(null);
    const [isHistoryLoading, setIsHistoryLoading] = useState(false);
    const [selectedStudentForMistakes, setSelectedStudentForMistakes] = useState<StudentProfile | null>(null);
    const [selectedStudentForGoals, setSelectedStudentForGoals] = useState<StudentProfile | null>(null);
    const [goalAccuracy, setGoalAccuracy] = useState(80);
    const [goalWeeklyTests, setGoalWeeklyTests] = useState(3);
    const [goalFocusSubject, setGoalFocusSubject] = useState("");
    const [isSavingGoals, setIsSavingGoals] = useState(false);

    const [newStudentStandard, setNewStudentStandard] = useState<string>("");
    const [subjectsByStandard, setSubjectsByStandard] = useState<Record<string, string[]>>({});

    useEffect(() => {
        if (!db) return;
        const fetchAdminSubjects = async () => {
            try {
                const mapping: Record<string, Set<string>> = {};
                
                // Only allowlisted metadata is returned by the authenticated server.
                if(user){
                    const response=await fetch('/api/student/mock-metadata',{headers:{Authorization:'Bearer '+await user.getIdToken()},cache:'no-store'});
                    if(response.ok){
                        const {metadata}=await response.json() as {metadata:{standard:string;subject:string}[]};
                        for(const data of metadata){
                            if(!mapping[data.standard]) mapping[data.standard]=new Set();
                            mapping[data.standard].add(data.subject);
                        }
                    }
                }

                // Query scheduled tests
                const scheduledCol = collection(db, "scheduledTests");
                const scheduledSnap = await getDocs(scheduledCol).catch(() => null);
                if (scheduledSnap) {
                    scheduledSnap.docs.forEach(docSnap => {
                        const data = docSnap.data();
                        if (data.standard && data.subject) {
                            if (!mapping[data.standard]) {
                                mapping[data.standard] = new Set();
                            }
                            mapping[data.standard].add(data.subject);
                        }
                    });
                }

                // Convert Sets to arrays
                const finalMapping: Record<string, string[]> = {};
                for (const std in mapping) {
                    finalMapping[std] = Array.from(mapping[std]);
                }
                setSubjectsByStandard(finalMapping);
            } catch (e) {
                console.error("Error building standard-to-subject map:", e);
            }
        };
        fetchAdminSubjects();
    }, [db,user]);

    const [isActivateDialogOpen, setIsActivateDialogOpen] = useState(false);
    const [studentToActivate, setStudentToActivate] = useState<StudentProfile | null>(null);
    const [activationCodeForExisting, setActivationCodeForExisting] = useState("");
    const [isPurchasePopupOpen, setIsPurchasePopupOpen] = useState(false);

    useEffect(() => {
        if (!isResolved || !db || !user) {
            if (isResolved) setIsLoading(false);
            return;
        }

        setIsLoading(true);
        
        const parentDocRef = doc(db, "users", user.uid);
        const unsubParent = onSnapshot(parentDocRef, (docSnap) => {
            if (docSnap.exists()) setParentProfile(docSnap.data());
            setIsLoading(false);
        }, async (error) => {
            console.error("Parent sync error:", error);
            setIsLoading(false);
        });

        const studentsColRef = collection(db, "students");
        const q = query(studentsColRef, where("parentId", "==", user.uid));
        const unsubStudents = onSnapshot(q, (snapshot) => {
            const studentList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as StudentProfile));
            setStudents(studentList.filter(s => !(s as StudentProfile & { archived?: boolean }).archived));
            setIsLoading(false);
        }, async (error) => {
            console.warn("Student fetch sync delay.");
            setIsLoading(false);
        });

        const codesDocRef = doc(db, "activationCodes", user.uid);
        const unsubCodes = onSnapshot(codesDocRef, (docSnap) => {
            setValidCodes(docSnap.exists() ? docSnap.data().codes : []);
        }, async (error) => {
             setValidCodes([]);
             setIsLoading(false);
        });

        const academicDocRef = doc(db, "configs", "academic");
        const unsubAcademic = onSnapshot(academicDocRef, (docSnap) => {
            if (docSnap.exists()) {
                setAcademicConfig(docSnap.data() as AcademicConfig);
            } else {
                setAcademicConfig(defaultAcademicConfig);
            }
        }, async (error) => {
            console.warn("Academic config fetch error, falling back:", error);
            setAcademicConfig(defaultAcademicConfig);
        });

        const storeDocRef = doc(db, "configs", "store");
        const unsubStore = onSnapshot(storeDocRef, (docSnap) => {
            if (docSnap.exists()) {
                setStoreConfig(docSnap.data() as StoreConfig);
            } else {
                setStoreConfig(defaultStoreConfig);
            }
        }, async (error) => {
            console.warn("Store config fetch error, falling back:", error);
            setStoreConfig(defaultStoreConfig);
        });
        
        const timeout = setTimeout(() => setIsLoading(false), 3000);

        return () => {
            unsubParent();
            unsubStudents();
            unsubCodes();
            unsubAcademic();
            unsubStore();
            clearTimeout(timeout);
        };
    }, [user, db, isResolved]);

    useEffect(() => {
        if (!db || students.length === 0) {
            setTestHistoryByStudent({});
            return;
        }

        let active = true;
        setIsHistoryLoading(true);

        Promise.all(students.map(async student => {
            const resultsQuery = query(collection(db, "testResults"), where("studentId", "==", student.id));
            const snapshot = await getDocs(resultsQuery);
            const results = snapshot.docs.map(resultDoc => ({ id: resultDoc.id, ...resultDoc.data() } as ProfileTestResult));
            return [student.id, sortProfileTestHistory(results).slice(0, 25)] as const;
        }))
            .then(entries => {
                if (active) setTestHistoryByStudent(Object.fromEntries(entries));
            })
            .catch(error => {
                console.error("Test history sync failed:", error);
                if (active) setTestHistoryByStudent({});
            })
            .finally(() => {
                if (active) setIsHistoryLoading(false);
            });

        return () => {
            active = false;
        };
    }, [db, students]);

    useEffect(() => {
        const expiredStudentId = searchParams?.get('expiredStudentId');
        if (expiredStudentId && students.length > 0) {
            const student = students.find(s => s.id === expiredStudentId);
            if (student) {
                setStudentToActivate(student);
                setIsPurchasePopupOpen(true);
                router.replace('/profile');
            }
        }
    }, [searchParams, students, router]);

    const filteredStudents = useMemo(() => {
        return students.filter(s => s.name.toLowerCase().includes(studentSearchTerm.toLowerCase()));
    }, [students, studentSearchTerm]);

    const handleVerifyCode = async () => {
        try {
            await studentAction({ action: 'verify-code', code: activationCode });
            setIsCodeVerified(true);
            toast({ title: "Code Verified!", description: "You can now add the student's details." });
        } catch (error) {
            setIsCodeVerified(false);
            toast({ variant: 'destructive', title: "Code verification failed", description: error instanceof Error ? error.message : "Please retry." });
        }
    };

    const handleActivateStudent = async () => {
        if (!studentToActivate || !user) return;
        try {
            await studentAction({ action: 'activate', studentId: studentToActivate.id, code: activationCodeForExisting });
            toast({ title: "Student Activated!", description: `${studentToActivate.name}'s subscription is active.` });
            setIsActivateDialogOpen(false); setIsPurchasePopupOpen(false);
            setActivationCodeForExisting(""); setStudentToActivate(null);
        } catch (error) {
            toast({ variant: 'destructive', title: "Activation Failed", description: error instanceof Error ? error.message : "Please retry." });
        }
    };

    const handleAddStudent = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!user) return;
        const formData = new FormData(e.currentTarget);
        const student = { name: formData.get('name'), dob: formData.get('dob'), academic: {
            standard: formData.get('standard'), board: formData.get('board'), stream: formData.get('stream') || '',
            language: 'English', academicYear: schoolYear(Date.now()),
            subjects: selectedSubjectsForNewStudent.length ? selectedSubjectsForNewStudent : ['Maths', 'Science', 'English', 'History', 'General Knowledge'],
        } };
        const code = isTrialSignup ? '' : activationCode;
        const payload = JSON.stringify({ student, code });
        if (!registrationRequest.current || registrationRequest.current.payload !== payload) registrationRequest.current = { payload, id: crypto.randomUUID() };
        try {
            await studentAction({ action: 'create', student, code, requestId: registrationRequest.current.id });
            toast({ title: isTrialSignup ? "Trial Workspace Created!" : "Student Added!", description: `${student.name}'s profile has been created.` });
            registrationRequest.current = null;
            setIsAddStudentOpen(false); setActivationCode(""); setIsCodeVerified(false); setIsTrialSignup(false);
            setSelectedSubjectsForNewStudent([]); setNewStudentStandard("");
        } catch (error) {
            toast({ variant: 'destructive', title: "Student creation failed", description: error instanceof Error ? error.message : "Please retry." });
        }
    };

    const handleUpdateSubjects = async (studentId: string, updatedSubjects: string[]) => {
        try {
            await studentAction({ action: 'subjects', studentId, subjects: updatedSubjects });
            toast({ title: "Subjects Updated", description: "The student's subjects have been saved." });
            setIsManageSubjectsOpen(false);
        } catch (error) {
            toast({ variant: 'destructive', title: "Unable to save subjects", description: error instanceof Error ? error.message : "Please retry." });
        }
    };

    const openManageSubjectsDialog = (student: StudentProfile) => {
        setSelectedStudentForManageSubjects(student);
        setSelectedSubjectsForManage(student.academic.subjects || []);
        setIsManageSubjectsOpen(true);
    };

    const openStudyGoals = (student: StudentProfile) => {
        setSelectedStudentForGoals(student);
        setGoalAccuracy(student.studyGoals?.targetAccuracy || 80);
        setGoalWeeklyTests(student.studyGoals?.weeklyTests || 3);
        setGoalFocusSubject(student.studyGoals?.focusSubject || "");
    };

    const handleSaveStudyGoals = async () => {
        if (!db || !selectedStudentForGoals) return;
        const goals = {
            ...normalizeStudyGoals(goalAccuracy, goalWeeklyTests, goalFocusSubject),
            updatedAt: new Date().toISOString(),
        };

        setIsSavingGoals(true);
        try {
            await studentAction({ action: "goals", studentId: selectedStudentForGoals.id, goals });
            toast({ title: "Study Goals Saved", description: `${selectedStudentForGoals.name}'s learning targets were updated.` });
            setSelectedStudentForGoals(null);
        } catch (error) {
            console.error("Study goals update failed:", error);
            toast({ variant: "destructive", title: "Unable to Save Goals", description: "Please try again." });
        } finally {
            setIsSavingGoals(false);
        }
    };
    
    const handleDeleteStudent = async (studentId: string) => {
        if (!confirm("Remove this student profile from your workspace?")) return;
        try {
            await studentAction({ action: 'delete', studentId });
            toast({ title: "Student Removed", description: "The profile was archived and its access revoked." });
        } catch (error) {
            toast({ variant: 'destructive', title: "Unable to remove student", description: error instanceof Error ? error.message : "Please retry." });
        }
    };

    const openTestDialog = async (student: StudentProfile) => {
        if (!db) return;
        setSelectedStudentForTest(student);
        setIsTestDialogOpen(true);
        setIsLoadingTests(true);
        try {
            const scheduledColRef = collection(db, "scheduledTests");
            const q = query(
                scheduledColRef, 
                where("board", "==", student.academic.board),
                where("standard", "==", student.academic.standard)
            );
            const snapshot = await getDocs(q).catch(async (serverError) => {
                if (serverError.code === 'permission-denied') {
                    errorEmitter.emit('permission-error', new FirestorePermissionError({ path: scheduledColRef.path, operation: 'list' }));
                }
                throw serverError;
            });
            const tests = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ScheduledTest));
            setAvailableTests(tests.filter(test=>visibleMockForMedium(test,student.academic.language)).sort((a,b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime()));
        } catch (e) {
            setAvailableTests([]);
        } finally {
            setIsLoadingTests(false);
        }
    };
    
    const handleStartTest = (test: ScheduledTest) => {
        if (!selectedStudentForTest) return;
        
        const scopedEnglish = isS6Scope(test);
        const access = getMockTestAccess(!scopedEnglish&&paidNow(selectedStudentForTest), test, scopedEnglish?undefined:selectedStudentForTest.mockTestEntitlement);
        if (!access.hasAccess) {
            setStudentToActivate(selectedStudentForTest);
            setIsPurchasePopupOpen(true);
            return;
        }

        const now = new Date();
        const testDate = new Date(test.dateTime);
        const duration = test.duration || 30;
        const expiryDate = mockClose(test);
        
        // Upcoming tests cannot be attempted early. Paid students enter the
        // competitive leaderboard only when they submit inside the live window.
        const isLive = isAfter(now, testDate) && isBefore(now, expiryDate);
        if(scopedEnglish&&(!isLive||now.getTime()+duration*60000>expiryDate.getTime()))return;
        
        router.push(`/mock-test?studentId=${selectedStudentForTest.id}&testId=${test.id}&isLive=${isLive}`);
    }

  if (isLoading) {
    return (
        <div className="w-full max-w-5xl mx-auto flex flex-col items-center justify-center h-96 space-y-4">
            <Loader2 className="animate-spin text-primary" size={40} />
            <p className="text-muted-foreground animate-pulse font-medium">Syncing Academic Workspace...</p>
        </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto space-y-8">
        {parentProfile && (
            <Card className="border-primary/10 shadow-sm overflow-hidden">
                <div className="h-2 bg-primary w-full" />
                <CardHeader>
                    <CardTitle className="text-2xl flex items-center gap-2"><User className="text-primary" /> Parent Account</CardTitle>
                    <CardDescription>Primary profile for managing student subscriptions and wallet.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
                        <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-xl border border-transparent hover:border-primary/10 transition-colors">
                            <div className="p-2 bg-primary/10 rounded-lg text-primary"><User className="w-4 h-4"/></div>
                            <div>
                                <p className="text-[10px] uppercase font-black text-muted-foreground tracking-widest">Account Holder</p>
                                <p className="font-bold">{parentProfile.name}</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-xl border border-transparent hover:border-primary/10 transition-colors">
                             <div className="p-2 bg-primary/10 rounded-lg text-primary"><Mail className="w-4 h-4"/></div>
                            <div>
                                <p className="text-[10px] uppercase font-black text-muted-foreground tracking-widest">Registered Email</p>
                                <p className="font-bold truncate max-w-[150px]">{parentProfile.email}</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-xl border border-transparent hover:border-primary/10 transition-colors">
                             <div className="p-2 bg-primary/10 rounded-lg text-primary"><Phone className="w-4 h-4"/></div>
                            <div>
                                <p className="text-[10px] uppercase font-black text-muted-foreground tracking-widest">Contact</p>
                                <p className="font-bold">{parentProfile.phone || 'N/A'}</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-xl border border-transparent hover:border-primary/10 transition-colors">
                             <div className="p-2 bg-primary/10 rounded-lg text-primary"><Calendar className="w-4 h-4"/></div>
                            <div>
                                <p className="text-[10px] uppercase font-black text-muted-foreground tracking-widest">Member Since</p>
                                <p className="font-bold">{parentProfile.joinDate ? format(new Date(parentProfile.joinDate), 'PP') : 'N/A'}</p>
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>
        )}

        <Card className="bg-primary/5 border-primary/20 relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-5 rotate-12"><BrainCircuit size={80}/></div>
            <CardHeader className="pb-3">
                <CardTitle className="text-lg font-black text-primary flex items-center gap-2">
                    <Sparkles className="w-5 h-5" /> AI ACADEMIC SUITE ACTIVE
                </CardTitle>
                <CardDescription>Premium bilingual AI tools available for all your students.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex items-center justify-between gap-4 p-4 bg-background rounded-xl border group hover:border-accent/50 transition-all hover:shadow-md">
                    <div className="flex items-center gap-4">
                        <div className="p-2 bg-accent/10 rounded-lg"><BrainCircuit className="w-6 h-6 text-accent" /></div>
                        <div>
                            <p className="font-bold text-sm">Vidya AI Doubt Solver</p>
                            <p className="text-[10px] text-muted-foreground font-medium">Instant bilingual explanations.</p>
                        </div>
                    </div>
                    <Button variant="ghost" size="icon" asChild className="group-hover:translate-x-1 transition-transform">
                        <Link href="/ai-tutor"><ArrowRight size={18}/></Link>
                    </Button>
                </div>
                <div className="flex items-center justify-between gap-4 p-4 bg-background rounded-xl border group hover:border-primary/50 transition-all hover:shadow-md">
                    <div className="flex items-center gap-4">
                        <div className="p-2 bg-primary/10 rounded-lg"><ScrollText className="w-6 h-6 text-primary" /></div>
                        <div>
                            <p className="font-bold text-sm">Vidya QuickNotes</p>
                            <p className="text-[10px] text-muted-foreground font-medium">Auto-summaries from textbooks.</p>
                        </div>
                    </div>
                    <Button variant="ghost" size="icon" asChild className="group-hover:translate-x-1 transition-transform">
                        <Link href="/ai-notes"><ArrowRight size={18}/></Link>
                    </Button>
                </div>
            </CardContent>
        </Card>

        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
             <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 flex-1 w-full">
                <h1 className="text-3xl font-black tracking-tighter text-primary italic uppercase">STUDENT WORKSPACE</h1>
                <div className="relative flex-1 max-w-sm w-full">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input 
                        placeholder="Search students..." 
                        className="pl-9 bg-background border-primary/20 rounded-2xl h-11 focus-visible:ring-primary shadow-sm"
                        value={studentSearchTerm}
                        onChange={(e) => setStudentSearchTerm(e.target.value)}
                    />
                </div>
             </div>
             <Dialog open={isAddStudentOpen} onOpenChange={(isOpen) => {
                 setIsAddStudentOpen(isOpen);
                 if (!isOpen) {
                     setActivationCode("");
                     setIsCodeVerified(false);
                     setNewStudentStandard("");
                     setSelectedSubjectsForNewStudent([]);
                 }
             }}>
                <DialogTrigger asChild>
                    <Button size="lg" className="shadow-xl font-black uppercase tracking-tight h-11 px-8 rounded-2xl">
                        <PlusCircle className="mr-2 h-5 w-5"/> Add Student
                    </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{isCodeVerified ? "Add Student Details" : "Enter Activation Code"}</DialogTitle>
                        <DialogDescription>
                            {isCodeVerified 
                                ? "Fill in the details for the new student profile." 
                                : "A product activation code is required to create a student workspace."}
                        </DialogDescription>
                    </DialogHeader>
                    <PageInstructions kind="registration" />
                    {!isCodeVerified ? (
                        <div className="space-y-4 pt-4">
                            <div className="space-y-2">
                                <Label htmlFor="activationCode">Product Activation Code</Label>
                                <Input 
                                    id="activationCode" 
                                    value={activationCode} 
                                    onChange={(e) => setActivationCode(e.target.value)}
                                    placeholder="e.g., PROD-123456"
                                    className="font-mono text-center text-lg tracking-widest"
                                />
                                <p className="text-[10px] text-center text-muted-foreground">Found in your purchase receipt or activation card.</p>
                            </div>

                            {validCodes.length > 0 && (
                                <div className="p-4 bg-muted/50 rounded-2xl border border-dashed border-primary/20 space-y-2">
                                    <p className="text-[10px] font-black text-primary uppercase tracking-widest">Your Purchased Unused Activation Codes:</p>
                                    <div className="flex flex-wrap gap-2">
                                        {validCodes.map(code => (
                                            <Button 
                                                key={code}
                                                type="button"
                                                variant="outline" 
                                                size="sm" 
                                                className="font-mono text-xs font-bold bg-background hover:bg-primary/10 hover:border-primary/30"
                                                onClick={() => setActivationCode(code)}
                                            >
                                                {code}
                                            </Button>
                                        ))}
                                    </div>
                                </div>
                            )}

                             <Button className="w-full font-bold" onClick={handleVerifyCode} disabled={!activationCode.trim()}>Verify Product Code</Button>
                             <div className="flex items-center justify-center pt-2">
                                 <Button 
                                     type="button" 
                                     variant="link" 
                                     className="text-xs font-black text-accent hover:text-accent/80" 
                                     onClick={() => {
                                         setIsTrialSignup(true);
                                         setIsCodeVerified(true);
                                     }}
                                 >
                                     Skip & Start {storeConfig?.freeTrialDays ?? 30}-Day Free Trial
                                 </Button>
                             </div>
                         </div>
                    ) : (
                       <form className="space-y-4" onSubmit={handleAddStudent}>
                           <div className="space-y-2">
                               <Label htmlFor="name">Student's Full Name</Label>
                               <Input id="name" name="name" required placeholder="Enter student's name"/>
                           </div>
                           <div className="space-y-2">
                               <Label htmlFor="dob">Date of Birth</Label>
                               <Input id="dob" name="dob" type="date" required/>
                           </div>
                           <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="standard">Standard</Label>
                                    <Select name="standard" value={newStudentStandard} onValueChange={(val) => {
                                         setNewStudentStandard(val);
                                         setSelectedSubjectsForNewStudent([]); // Reset selected subjects when standard changes
                                     }} required>
                                        <SelectTrigger><SelectValue placeholder="Select..."/></SelectTrigger>
                                        <SelectContent>
                                            {academicConfig.standards.map((s) => (
                                                 <SelectItem key={s} value={s}>{s}</SelectItem>
                                             ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="board">Board</Label>
                                    <Select name="board" required>
                                        <SelectTrigger><SelectValue placeholder="Select..."/></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="CBSE">CBSE</SelectItem>
                                            <SelectItem value="ICSE">ICSE</SelectItem>
                                            <SelectItem value="SSC">SSC</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                           </div>
                            {["11th","12th"].includes(newStudentStandard)&&<label>HSC stream <select name="stream" required><option value="">Select stream</option>{["Arts","Commerce","Science"].map(s=><option key={s}>{s}</option>)}</select></label>}
                            <div className="space-y-2">
                                <Label>Subjects Enrolled</Label>
                                <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto border p-3 rounded-xl bg-background">
                                    {(subjectsByStandard[newStudentStandard] && subjectsByStandard[newStudentStandard].length > 0
                                         ? subjectsByStandard[newStudentStandard]
                                         : academicConfig.subjects
                                     ).map((subj) => (
                                        <div key={subj} className="flex items-center space-x-2">
                                            <Checkbox 
                                                id={`add-subj-${subj}`}
                                                checked={selectedSubjectsForNewStudent.includes(subj)}
                                                onCheckedChange={(checked) => {
                                                    if (checked) {
                                                        setSelectedSubjectsForNewStudent(prev => [...prev, subj]);
                                                    } else {
                                                        setSelectedSubjectsForNewStudent(prev => prev.filter(s => s !== subj));
                                                    }
                                                }}
                                            />
                                            <Label htmlFor={`add-subj-${subj}`} className="text-sm font-medium cursor-pointer">{subj}</Label>
                                        </div>
                                    ))}
                                </div>
                            </div>
                           <DialogFooter>
                               <Button type="submit" className="w-full sm:w-auto font-black">ACTIVATE STUDENT WORKSPACE</Button>
                           </DialogFooter>
                       </form>
                    )}
                </DialogContent>
             </Dialog>
        </div>

       <div className="grid gap-8">
        {filteredStudents.length > 0 ? filteredStudents.map(student => (
            <Card key={student.id} className="shadow-2xl relative group overflow-hidden border-none ring-1 ring-primary/10 transition-all hover:ring-primary/30">
                <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 bg-primary/[0.03] p-8 border-b">
                    <div className="flex items-center gap-6">
                        <Avatar className="w-24 h-24 border-4 border-background shadow-xl">
                            <AvatarImage src={student.avatarUrl} alt={student.name} />
                            <AvatarFallback className="bg-primary/10 text-primary text-3xl font-black">{student.name.charAt(0)}</AvatarFallback>
                        </Avatar>
                        <div className="space-y-1">
                            <div className="flex items-center gap-3">
                                <CardTitle className="text-3xl font-black text-primary tracking-tighter uppercase italic">
                                    {student.name}
                                </CardTitle>
                                 <Badge variant="outline" className="bg-white/50 text-[10px] font-black uppercase tracking-widest">{student.academic.board}</Badge>
                                 {paidNow(student) ? (
                                     <Badge className="bg-green-100 hover:bg-green-100 text-green-700 border-green-200 text-[10px] font-bold">MockArena Active</Badge>
                                 ) : (
                                     <div className="flex items-center gap-1.5">
                                         <Badge className="bg-blue-100 hover:bg-blue-100 text-blue-700 border-blue-200 text-[10px] font-bold">June Tests Free</Badge>
                                         <Button
                                             variant="outline"
                                             size="sm"
                                             type="button"
                                             className="h-5 px-1.5 text-[9px] font-black text-accent border-accent/20 bg-accent/5 hover:bg-accent/10"
                                             onClick={(e) => {
                                                 e.stopPropagation();
                                                 setStudentToActivate(student);
                                                 setIsActivateDialogOpen(true);
                                             }}
                                         >
                                             {student.mockTestEntitlement?'RENEW':'ACTIVATE'}
                                         </Button>
                                     </div>
                                 )}
                            </div>
                            <div className="flex items-center gap-4 mt-1">
                            <Progression studentId={student.id} year={student.academic.academicYear} standard={student.academic.standard}/>
                                <p className="text-sm font-bold text-muted-foreground flex items-center gap-1.5">
                                    <GraduationCap size={16} className="text-primary"/> {student.academic.standard} Standard
                                </p>
                                <p className="text-sm font-bold text-muted-foreground flex items-center gap-1.5">
                                    <Star size={16} className={paidNow(student) ? "text-yellow-500 fill-yellow-500" : "text-muted-foreground"}/>
                                    {paidNow(student) ? "Paid Ranking Eligible" : "Free Practice • Not Ranked"}
                                </p>
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-4 items-center">
                        <div className="text-center px-6 py-2 bg-green-500/10 rounded-2xl border border-green-500/20">
                            <p className="text-[10px] font-black text-green-600 uppercase tracking-widest">Total Earnings</p>
                            <p className="text-2xl font-black text-green-600 flex items-center justify-center gap-1">
                                <IndianRupee size={18}/>{student.stats?.totalEarnings?.toLocaleString() || '0'}
                            </p>
                        </div>
                        <Button variant="ghost" size="icon" className="h-10 w-10 text-destructive hover:bg-destructive/10" onClick={() => handleDeleteStudent(student.id)}>
                            <Trash2 className="w-5 h-5"/>
                        </Button>
                    </div>
                </CardHeader>

                <CardContent className="p-8 grid grid-cols-1 lg:grid-cols-3 gap-12">
                    <div className="space-y-6">
                        <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                            <BarChart2 size={14} className="text-primary"/> Academic Performance
                        </h3>
                        <div className="h-48 w-full">
                            {student.stats?.performance && student.stats.performance.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={student.stats.performance}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.05} />
                                    <XAxis dataKey="name" hide />
                                    <YAxis fontSize={10} domain={[0, 100]} axisLine={false} tickLine={false} />
                                    <Tooltip 
                                        cursor={{ fill: 'rgba(63, 81, 181, 0.05)' }}
                                        contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)' }} 
                                        formatter={(value) => [`${value}%`, "Score"]} 
                                    />
                                    <Bar dataKey="score" radius={[4, 4, 0, 0]}>
                                        {student.stats.performance.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.score >= 70 ? 'hsl(var(--primary))' : 'hsl(var(--accent))'} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                            ) : (
                                <div className="flex flex-col items-center justify-center h-full text-xs text-muted-foreground bg-muted/20 rounded-2xl border-2 border-dashed border-primary/10 p-6 text-center">
                                    <Target className="w-8 h-8 mb-2 opacity-20" />
                                    <p className="font-bold">No Records Yet</p>
                                    <p className="mt-1 opacity-70">Complete your first MockArena test to see your progress chart.</p>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="space-y-6">
                        <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                            <Award size={14} className="text-accent"/> Winning Badges
                        </h3>
                        <div className="grid grid-cols-4 gap-3">
                            {['Platinum', 'Gold', 'Silver', 'Bronze'].map((bType) => {
                                const isEarned = student.badges?.includes(bType as any);
                                return (
                                    <div key={bType} className={cn(
                                        "flex flex-col items-center gap-2 p-3 rounded-xl border transition-all",
                                        isEarned ? "bg-white shadow-md border-primary/10" : "bg-muted/50 border-transparent opacity-30 grayscale"
                                    )}>
                                        <Trophy className={cn("w-8 h-8", isEarned ? BADGE_COLORS[bType as keyof typeof BADGE_COLORS] : "text-muted-foreground")} />
                                        <span className="text-[8px] font-black uppercase tracking-tighter">{bType}</span>
                                    </div>
                                )
                            })}
                        </div>
                        <div className="p-4 bg-accent/5 rounded-xl border border-accent/10">
                            <p className="text-[10px] font-black text-accent uppercase tracking-widest mb-1">Consistency Streak</p>
                            <div className="flex items-center gap-2">
                                <div className="flex-1 h-1.5 bg-accent/10 rounded-full overflow-hidden">
                                    <div className="h-full bg-accent w-[75%]" />
                                </div>
                                <span className="text-xs font-black text-accent">12 Days</span>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-6">
                        <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                            <Info size={14} className="text-primary"/> Student Insight
                        </h3>
                        <div className="space-y-4">
                            <div className="flex justify-between items-center p-3 bg-muted/20 rounded-xl border border-primary/5">
                                <span className="text-xs font-bold text-muted-foreground">Average Accuracy</span>
                                <span className="text-sm font-black text-primary">{student.stats?.avgScore || 0}%</span>
                            </div>
                            <div className="flex justify-between items-center p-3 bg-muted/20 rounded-xl border border-primary/5">
                                <span className="text-xs font-bold text-muted-foreground">MockArena Sessions</span>
                                <span className="text-sm font-black text-primary">{student.stats?.testsTaken || 0}</span>
                            </div>
                             <div className="flex justify-between items-center p-3 bg-primary/10 rounded-xl border border-primary/10">
                                <span className="text-xs font-black text-primary uppercase">Competition Access</span>
                                <span className="text-sm font-black text-primary">{paidNow(student) ? "PAID • ELIGIBLE" : "FREE • PRACTICE"}</span>
                             </div>
                        </div>
                    </div>

                    <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t">
                        <div className="p-5 rounded-2xl border bg-card space-y-3">
                            <h3 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                                <Trophy size={15}/> Reward Eligibility Centre
                            </h3>
                            <Badge className={paidNow(student) ? "bg-green-600" : "bg-slate-500"}>
                                {paidNow(student) ? "Paid Competition Access" : "June Free Practice Access"}
                            </Badge>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                {paidNow(student)
                                    ? "Your paid access includes scheduled practice and score reports. New rankings and rewards are paused."
                                    : "Free promotional attempts provide scores and analytics only. They never enter per-test or monthly rankings and receive no cash prize."}
                            </p>
                        </div>

                        <div className="p-5 rounded-2xl border bg-card space-y-3">
                            <h3 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                                <Target size={15}/> Personal Study Insights
                            </h3>
                            <div className="grid grid-cols-2 gap-2 text-xs">
                                <div className="rounded-xl bg-muted/40 p-3"><p className="text-muted-foreground">Accuracy</p><p className="font-black text-lg">{student.stats?.avgScore || 0}%</p></div>
                                <div className="rounded-xl bg-muted/40 p-3"><p className="text-muted-foreground">Tests</p><p className="font-black text-lg">{student.stats?.testsTaken || 0}</p></div>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                {(student.stats?.avgScore || 0) >= 80
                                    ? "Strong accuracy. Focus next on speed and consistency."
                                    : "Recommended goal: revise weak subjects and reach 80% accuracy."}
                            </p>
                        </div>

                        <div className="p-5 rounded-2xl border bg-card space-y-3">
                            <h3 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                                <ShieldCheck size={15}/> Subscription & Access
                            </h3>
                            {(() => {
                                const access = getProfileAccessSummary(paidNow(student) === true);
                                return (
                                    <div className="space-y-2 text-xs">
                                        <Badge className={access.tone === "active" ? "bg-green-600" : "bg-slate-500"}>{access.plan}</Badge>
                                        <p className="text-muted-foreground"><b>Ranking:</b> {access.ranking}</p>
                                        <p className="text-muted-foreground"><b>Rewards:</b> {access.rewards}</p>
                                    </div>
                                );
                            })()}
                            <Button variant="outline" size="sm" className="w-full font-black" onClick={() => setSelectedStudentForHistory(student)}>
                                <History className="mr-2 h-4 w-4" /> View Test History ({testHistoryByStudent[student.id]?.length || 0})
                            </Button>
                            {paidNow(student) && <Button asChild size="sm" className="w-full font-bold"><Link href={"/premium-learning?studentId="+encodeURIComponent(student.id)}><Sparkles className="mr-2 h-4 w-4"/> Premium Learning Hub</Link></Button>}
                            <div className="grid grid-cols-2 gap-2">
                                <Button variant="outline" size="sm" className="font-black text-[10px]" onClick={() => setSelectedStudentForMistakes(student)}>
                                    Mistake Notebook
                                </Button>
                                <Button variant="outline" size="sm" className="font-black text-[10px]" onClick={() => openStudyGoals(student)}>
                                    Study Goals
                                </Button>
                            </div>
                        </div>
                    </div>
                </CardContent>

                <CardFooter className="p-8 bg-primary/[0.03] border-t gap-4">
                    <Button className="flex-grow py-8 text-xl font-black shadow-2xl hover:scale-[1.02] transition-transform" onClick={() => openTestDialog(student)}>
                        <BookOpen className="mr-3 h-6 w-6"/>
                        OPEN MOCKARENA HUB
                    </Button>
                    <Button variant="outline" className="py-8 font-black uppercase tracking-tight border-2 hover:bg-muted text-xs px-6" onClick={() => openManageSubjectsDialog(student)}>
                        Manage Subjects
                    </Button>
                </CardFooter>
            </Card>
        )) : studentSearchTerm ? (
            <Card className="border-dashed border-2 border-primary/20 bg-muted/5">
                <CardContent className="text-center p-20 space-y-4">
                    <Search className="text-muted-foreground/30 w-12 h-12 mx-auto" />
                    <p className="text-xl font-black text-muted-foreground uppercase">No match for "{studentSearchTerm}"</p>
                    <Button variant="outline" onClick={() => setStudentSearchTerm("")}>Clear Search</Button>
                </CardContent>
            </Card>
        ) : (
            <Card className="border-dashed border-2 border-primary/20 bg-muted/5">
                <CardContent className="text-center p-20 space-y-6">
                    <div className="bg-primary/5 w-24 h-24 rounded-3xl flex items-center justify-center mx-auto border-2 border-dashed border-primary/20">
                        <Users className="text-primary/30 w-12 h-12" />
                    </div>
                    <div className="space-y-2">
                        <p className="text-2xl font-black text-primary italic uppercase tracking-tight">Your Education Hub is Empty</p>
                        <p className="text-muted-foreground max-w-sm mx-auto font-medium">To start learning, purchase a subscription and activate a student profile.</p>
                    </div>
                    <Button asChild size="lg" className="px-10 font-black shadow-xl">
                        <Link href="/store">VISIT THE STORE</Link>
                    </Button>
                </CardContent>
            </Card>
        )}
       </div>
       
       <Dialog open={isTestDialogOpen} onOpenChange={(isOpen) => {
            setIsTestDialogOpen(isOpen);
            if (!isOpen) {
                setSelectedSubject(null);
            }
       }}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <BookOpen className="text-primary" /> MockArena Hub: {selectedStudentForTest?.name}
                    </DialogTitle>
                    <DialogDescription>
                        Live curriculum-aligned MockArena sessions and practice.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 pt-4 max-h-[60vh] overflow-y-auto pr-2">
                    {selectedStudentForTest&&<AnnualResult key={selectedStudentForTest.id} studentId={selectedStudentForTest.id}/>}
                    {isLoadingTests ? (
                        <div className="flex flex-col items-center justify-center py-12 space-y-4">
                            <Loader2 className="animate-spin text-primary" size={32} />
                            <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Syncing Question Bank...</p>
                        </div>
                    ) : selectedSubject === null ? (
                        <div className="space-y-3">
                            {(selectedStudentForTest?.academic?.subjects || []).map(subject => {
                                const tests = availableTests.filter(test => test.subject === subject);
                                const now = new Date();
                                const hasLive = tests.some(test => {
                                    const testDate = new Date(test.dateTime);
                                    const duration = test.duration || 30;
                                    const expiryDate = mockClose(test);
                                    return isAfter(now, testDate) && isBefore(now, expiryDate);
                                });
                                
                                return (
                                    <Button
                                        key={subject}
                                        variant="outline"
                                        className="w-full justify-between items-center h-16 p-4 rounded-2xl hover:border-primary/50 group transition-all"
                                        onClick={() => setSelectedSubject(subject)}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-primary/10 rounded-lg text-primary group-hover:scale-105 transition-transform"><BookOpen size={16}/></div>
                                            <span className="font-bold text-sm text-foreground">{subject}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {hasLive && <Badge className="bg-red-500 text-white animate-pulse text-[8px] h-4">LIVE</Badge>}
                                            <Badge variant="secondary" className="text-[10px]">{tests.length} {tests.length === 1 ? 'Session' : 'Sessions'}</Badge>
                                        </div>
                                    </Button>
                                );
                            })}
                            {(!selectedStudentForTest?.academic?.subjects || selectedStudentForTest.academic.subjects.length === 0) && (
                                <div className="text-center py-8 text-muted-foreground italic text-sm">
                                    No subjects selected. Click "Manage Subjects" on your profile to select subjects.
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <Button 
                                variant="ghost" 
                                size="sm" 
                                className="text-xs font-bold text-primary mb-2 pl-0 hover:bg-transparent"
                                onClick={() => setSelectedSubject(null)}
                            >
                                ← Back to Subjects
                            </Button>
                            <div className="space-y-3">
                                {availableTests.filter(test => test.subject === selectedSubject).length > 0 ? (
                                    availableTests.filter(test => test.subject === selectedSubject).map(test => {
                                        const now = new Date();
                                        const testDate = new Date(test.dateTime);
                                        const duration = test.duration || 30;
                                        const expiryDate = mockClose(test);
                                        
                                        const isUpcoming = isBefore(now, testDate);
                                        const isLive = isAfter(now, testDate) && isBefore(now, expiryDate);
                                        const scopedEnglish = isS6Scope(test);
                                        const entryClosed=scopedEnglish&&now.getTime()+duration*60000>expiryDate.getTime();
                                        const access = getMockTestAccess(!scopedEnglish&&paidNow(selectedStudentForTest), test, scopedEnglish?undefined:selectedStudentForTest?.mockTestEntitlement);
                                        const eligibility = getMockTestRewardEligibility({
                                            accessType: access.accessType,
                                            test,
                                            now,
                                        });
                                        
                                        return (
                                            <div key={test.id} className={cn(
                                                "flex items-center justify-between p-4 rounded-2xl border bg-card transition-all group",
                                                isLive ? "border-primary/50 shadow-md ring-1 ring-primary/20" : "hover:border-primary/30"
                                            )}>
                                                <div className="space-y-1">
                                                    <p className="font-black text-sm leading-none text-primary">{chapterTitle(test,selectedStudentForTest?.academic.language)}</p>
                                                    <div className="flex items-center gap-2">
                                                        <p className="text-[10px] text-muted-foreground font-black uppercase tracking-widest">{format(testDate, "PPP p")}</p>
                                                        {eligibility.rankingEligible && <Badge className="h-4 px-1 text-[8px] animate-pulse bg-red-500 hover:bg-red-500 border-none">LIVE PRACTICE</Badge>}
                                                        {isUpcoming && access.isPaid && <Badge className="h-4 px-1 text-[8px] bg-emerald-600 hover:bg-emerald-600 border-none">UPCOMING PRACTICE</Badge>}
                                                    </div>
                                                </div>
                                                <div className="flex flex-col items-end gap-2">
                                                    <Badge variant={isLive ? "default" : isUpcoming ? "outline" : "secondary"} className="text-[9px] font-black uppercase tracking-tighter px-2 h-5">
                                                        {entryClosed ? "Entry Closed" : isLive ? "Live Arena" : isUpcoming ? "Upcoming" : "Practice Only"}
                                                    </Badge>
                                                    {scopedEnglish ? <Badge variant="secondary" className="text-[8px] font-bold uppercase">Free English • No Rank • No Cash</Badge> : !paidNow(selectedStudentForTest) && (
                                                        <Badge variant={isFreeMonthMockTest(test) ? "secondary" : "destructive"} className="text-[8px] font-bold uppercase">
                                                            {isFreeMonthMockTest(test) ? "June Free • No Rank • No Cash" : "Purchase Required"}
                                                        </Badge>
                                                    )}
                                                    {!scopedEnglish && !isUpcoming && !isLive && (
                                                        <Badge variant="outline" className="text-[8px] font-bold uppercase">Completed • Practice Only</Badge>
                                                    )}
                                                    <Button 
                                                        size="sm" 
                                                        className={cn("font-bold px-4 h-8", isUpcoming && "opacity-50")} 
                                                        disabled={isUpcoming||entryClosed}
                                                        onClick={() => handleStartTest(test)}
                                                    >
                                                        {entryClosed?"Closed":isUpcoming ? <Clock size={14}/> : "START"}
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })
                                ) : (
                                    <div className="text-center py-12 space-y-2 text-muted-foreground text-sm">
                                        <p className="font-bold">No MockArena sessions scheduled.</p>
                                        <p className="text-xs opacity-75">Check back later for scheduled tests for {selectedSubject}.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </DialogContent>
       </Dialog>

       {/* Manage Subjects Dialog */}
       <Dialog open={isManageSubjectsOpen} onOpenChange={setIsManageSubjectsOpen}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Manage Subjects: {selectedStudentForManageSubjects?.name}</DialogTitle>
                    <DialogDescription>
                        Select the final subjects enrolled for this student profile.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 pt-4">
                    <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto border p-3 rounded-lg bg-background">
                        {(selectedStudentForManageSubjects && subjectsByStandard[selectedStudentForManageSubjects.academic.standard] && subjectsByStandard[selectedStudentForManageSubjects.academic.standard].length > 0
                            ? subjectsByStandard[selectedStudentForManageSubjects.academic.standard]
                            : academicConfig.subjects
                        ).map((subj) => (
                            <div key={subj} className="flex items-center space-x-2">
                                <Checkbox 
                                    id={`manage-subj-${subj}`}
                                    checked={selectedSubjectsForManage.includes(subj)}
                                    onCheckedChange={(checked) => {
                                        if (checked) {
                                            setSelectedSubjectsForManage(prev => [...prev, subj]);
                                        } else {
                                            setSelectedSubjectsForManage(prev => prev.filter(s => s !== subj));
                                        }
                                    }}
                                />
                                <Label htmlFor={`manage-subj-${subj}`} className="text-sm font-medium cursor-pointer">{subj}</Label>
                            </div>
                        ))}
                    </div>
                    <DialogFooter>
                        <Button 
                            className="w-full font-black"
                            onClick={() => {
                                if (selectedStudentForManageSubjects) {
                                    handleUpdateSubjects(selectedStudentForManageSubjects.id, selectedSubjectsForManage);
                                }
                            }}
                        >
                            SAVE SUBJECTS
                        </Button>
                    </DialogFooter>
                </div>
            </DialogContent>
       </Dialog>

        <Dialog open={Boolean(selectedStudentForHistory)} onOpenChange={(open) => !open && setSelectedStudentForHistory(null)}>
            <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2"><History className="text-primary" /> Test History: {selectedStudentForHistory?.name}</DialogTitle>
                    <DialogDescription>Latest MockArena attempts, access type and reward eligibility.</DialogDescription>
                </DialogHeader>
                {isHistoryLoading ? (
                    <div className="flex justify-center py-12"><Loader2 className="animate-spin text-primary" /></div>
                ) : selectedStudentForHistory && (testHistoryByStudent[selectedStudentForHistory.id]?.length || 0) > 0 ? (
                    <div className="space-y-3">
                        {testHistoryByStudent[selectedStudentForHistory.id].map(result => (
                            <div key={result.id} className="grid gap-3 rounded-2xl border p-4 md:grid-cols-[1fr_auto] md:items-center">
                                <div>
                                    <p className="font-black">{result.testName || "MockArena Test"}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {result.date ? format(new Date(result.date), "PP p") : "Date unavailable"} • {result.timeTaken || "Time unavailable"}
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                        <Badge variant="outline">{result.isLive ? "Live attempt" : "Practice attempt"}</Badge>
                                        <Badge variant="outline">{result.accessType || "Practice access"}</Badge>
                                        <Badge className={result.rankingEligible ? "bg-green-600" : "bg-slate-500"}>
                                            {result.rankingEligible ? "Ranking eligible" : "Not ranked"}
                                        </Badge>
                                    </div>
                                </div>
                                <div className="rounded-xl bg-primary/10 px-5 py-3 text-center">
                                    <p className="text-2xl font-black text-primary">{Math.round(result.score || 0)}%</p>
                                    <p className="text-[10px] font-bold text-muted-foreground">
                                        {typeof result.rawScore === "number" && typeof result.totalQuestions === "number"
                                            ? `${result.rawScore}/${result.totalQuestions} correct`
                                            : "Accuracy"}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="rounded-2xl border-2 border-dashed p-12 text-center text-muted-foreground">
                        <History className="mx-auto mb-3 h-10 w-10 opacity-30" />
                        <p className="font-bold">No test history yet.</p>
                    </div>
                )}
            </DialogContent>
        </Dialog>

        <Dialog open={Boolean(selectedStudentForMistakes)} onOpenChange={(open) => !open && setSelectedStudentForMistakes(null)}>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2"><BookOpen className="text-primary" /> Mistake Notebook: {selectedStudentForMistakes?.name}</DialogTitle>
                    <DialogDescription>Attempts containing incorrect answers, using saved MockArena result totals.</DialogDescription>
                </DialogHeader>
                {selectedStudentForMistakes && (() => {
                    const summary = getMistakeNotebookSummary(testHistoryByStudent[selectedStudentForMistakes.id] || []);
                    return summary.attempts.length > 0 ? (
                        <div className="space-y-4">
                            <div className="rounded-2xl bg-amber-500/10 p-4 text-center">
                                <p className="text-3xl font-black text-amber-700">{summary.totalIncorrectAnswers}</p>
                                <p className="text-xs font-bold text-muted-foreground">Incorrect answers to revise</p>
                            </div>
                            {summary.attempts.map(result => (
                                <div key={result.id} className="flex items-center justify-between gap-4 rounded-xl border p-4">
                                    <div>
                                        <p className="font-black">{result.testName || "MockArena Test"}</p>
                                        <p className="text-xs text-muted-foreground">{result.date ? format(new Date(result.date), "PP") : "Date unavailable"}</p>
                                    </div>
                                    <Badge variant="destructive">{result.incorrectAnswers} to revise</Badge>
                                </div>
                            ))}
                            <p className="text-[11px] text-muted-foreground">Question-level explanations will appear here after detailed answer snapshots are enabled. This summary does not invent missing question data.</p>
                        </div>
                    ) : (
                        <div className="rounded-2xl border-2 border-dashed p-12 text-center text-muted-foreground">
                            <Trophy className="mx-auto mb-3 h-10 w-10 text-green-600" />
                            <p className="font-bold">No saved mistakes found.</p>
                        </div>
                    );
                })()}
            </DialogContent>
        </Dialog>

        <Dialog open={Boolean(selectedStudentForGoals)} onOpenChange={(open) => !open && setSelectedStudentForGoals(null)}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2"><Target className="text-primary" /> Study Goals: {selectedStudentForGoals?.name}</DialogTitle>
                    <DialogDescription>Set practical weekly targets for the student workspace.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="goalAccuracy">Target accuracy (%)</Label>
                        <Input id="goalAccuracy" type="number" min={1} max={100} value={goalAccuracy} onChange={event => setGoalAccuracy(Number(event.target.value))} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="goalWeeklyTests">Tests per week</Label>
                        <Input id="goalWeeklyTests" type="number" min={1} max={14} value={goalWeeklyTests} onChange={event => setGoalWeeklyTests(Number(event.target.value))} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="goalFocusSubject">Focus subject</Label>
                        <Input id="goalFocusSubject" maxLength={80} value={goalFocusSubject} onChange={event => setGoalFocusSubject(event.target.value)} placeholder="e.g. Mathematics" />
                    </div>
                    <Button className="w-full font-black" onClick={() => void handleSaveStudyGoals()} disabled={isSavingGoals}>
                        {isSavingGoals && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save Study Goals
                    </Button>
                </div>
            </DialogContent>
        </Dialog>

        {/* Activate Student Dialog */}
        <Dialog open={isActivateDialogOpen} onOpenChange={(isOpen) => {
            setIsActivateDialogOpen(isOpen);
            if (!isOpen) {
                setActivationCodeForExisting("");
            }
        }}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Activate Student Workspace: {studentToActivate?.name}</DialogTitle>
                    <DialogDescription>
                        Enter a product activation code to unlock unlimited mock tests.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 pt-4">
                    <div className="space-y-2">
                        <Label htmlFor="existingActivationCode">Product Activation Code</Label>
                        <Input 
                            id="existingActivationCode" 
                            value={activationCodeForExisting} 
                            onChange={(e) => setActivationCodeForExisting(e.target.value)}
                            placeholder="e.g., PROD-123456"
                            className="font-mono text-center text-lg tracking-widest"
                        />
                        <p className="text-[10px] text-center text-muted-foreground">Apply any unused activation code from your account.</p>
                    </div>

                    {validCodes.length > 0 && (
                        <div className="p-4 bg-muted/50 rounded-2xl border border-dashed border-primary/20 space-y-2">
                            <p className="text-[10px] font-black text-primary uppercase tracking-widest">Your Purchased Unused Activation Codes:</p>
                            <div className="flex flex-wrap gap-2">
                                {validCodes.map(code => (
                                    <Button 
                                        key={code}
                                        type="button"
                                        variant="outline" 
                                        size="sm" 
                                        className="font-mono text-xs font-bold bg-background hover:bg-primary/10 hover:border-primary/30"
                                        onClick={() => setActivationCodeForExisting(code)}
                                    >
                                        {code}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    )}

                    <Button className="w-full font-bold" onClick={handleActivateStudent} disabled={!activationCodeForExisting.trim()}>Activate Workspace</Button>
                    
                    <div className="text-center pt-2">
                        <p className="text-xs text-muted-foreground">Don't have a code? <Link href="/store" className="text-primary font-bold hover:underline">Visit the Store</Link> to buy one.</p>
                    </div>
                </div>
            </DialogContent>
        </Dialog>

        {/* Purchase Mock Test Package Dialog */}
        <Dialog open={isPurchasePopupOpen} onOpenChange={setIsPurchasePopupOpen}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-primary font-black uppercase italic tracking-tight">
                        <AlertCircle className="text-destructive w-6 h-6 animate-bounce" /> Mock Test Access Locked
                    </DialogTitle>
                    <DialogDescription className="text-sm font-semibold">
                        Your free trial access for <span className="text-foreground font-black uppercase italic">{studentToActivate?.name}</span> has expired.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-6 pt-4 text-center">
                    <p className="text-sm text-muted-foreground leading-relaxed">
                        To continue taking mock tests, and utilize our bilingual AI suite, please purchase a subscription from our store or activate this profile using an unused product code.
                    </p>
                    
                    <div className="grid gap-3">
                        <Button className="w-full py-6 text-md font-black shadow-lg" onClick={() => router.push('/store')}>
                            VISIT THE STORE
                        </Button>
                        <Button 
                            variant="outline" 
                            className="w-full py-6 font-bold"
                            onClick={() => {
                                setIsPurchasePopupOpen(false);
                                setIsActivateDialogOpen(true);
                            }}
                        >
                            ACTIVATE WITH PRODUCT CODE
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    </div>
  );
}

export default function ProfilePage() {
    return (
        <ProtectedRoute>
            <UserLayout>
                <ProfilePageContent />
            </UserLayout>
        </ProtectedRoute>
    );
}

