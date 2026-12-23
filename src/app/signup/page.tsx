
"use client";
import { PageInstructions } from "@/components/PageInstructions";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from 'next/navigation';
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Gamepad2, Loader2, Eye, EyeOff } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { useAuthService, useDb } from "@/firebase";
import {useReferralBonusPolicy} from "@/hooks/use-referral-bonus-policy";
import {referralBonusMessage} from "@/lib/referral-bonus-policy";

function SignupForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const db = useDb();
  const auth = useAuthService();
  
  const policy = useReferralBonusPolicy();
  const [referralCode, setReferralCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  
  // Allow the page to be interactable even if config is slow
  const isFirebaseReady = !!auth && !!db;

  useEffect(() => {
    const refCode = searchParams.get('ref');
    if (refCode) setReferralCode(refCode);
    else try { setReferralCode(sessionStorage.getItem('vidya-registration-referral') || ''); } catch {}
  }, [searchParams]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFirebaseReady || !auth || !db) {
         toast({
            variant: "destructive",
            title: "System Not Ready",
            description: "The authentication service is still loading. Please try again.",
        });
        return;
    };
    setIsLoading(true);
    
    const form = e.currentTarget as HTMLFormElement;
    const name = (form.elements.namedItem('name') as HTMLInputElement).value;
    const email = (form.elements.namedItem('email') as HTMLInputElement).value;
    const phone = (form.elements.namedItem('phone') as HTMLInputElement).value;
    const password = (form.elements.namedItem('password') as HTMLInputElement).value;

    try {
      const cleanRefCode = referralCode.trim().toUpperCase();
      if (cleanRefCode) {
        const verifyRes = await fetch(`/api/referral/verify?code=${encodeURIComponent(cleanRefCode)}`);
        if (!verifyRes.ok) {
          throw new Error("Could not verify referral code. Please check your internet connection.");
        }
        const verifyData = await verifyRes.json();
        if (!verifyData.valid) {
          toast({ variant: 'destructive', title: "Invalid Referral Code", description: "The code you entered was not found." });
          setIsLoading(false);
          return;
        }
      }

      // Recover a just-created identity after a failed/uncertain profile request.
      const currentUser = auth.currentUser;
      const user = currentUser && currentUser.email?.toLowerCase() === email.trim().toLowerCase()
        ? currentUser : (await createUserWithEmailAndPassword(auth, email, password)).user;
      
      try {
        const token = await user.getIdToken();
        const registerRes = await fetch('/api/auth/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            name,
            email,
            phone,
            referralCode: cleanRefCode
          })
        });

        if (!registerRes.ok) {
          const errData = await registerRes.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to complete registration profile.');
        }

        const result = await registerRes.json();
        try { sessionStorage.removeItem('vidya-registration-referral'); } catch {}
        toast({
            title: "Account Created Successfully!",
            description: `Welcome to Vidya EduCare! ${cleanRefCode ? `Your referral code is recorded. ${result.rewardStatus === "CREDITED" ? "The eligible referrer has received ₹5." : result.rewardStatus === "PENDING_SUBSCRIPTION" ? "The legacy reward is subject to first paid subscription." : "No referral payment was issued."}` : ''} Redirecting...`,
        });
        router.push("/login");
      } catch (regError: any) {
        console.error("Registration profile setup failed:", regError);
        // Do not delete an identity after an uncertain server response: the registration and reward may already be committed.
        // Retain the authenticated account so the idempotent endpoint can be retried.
        throw regError;
      }

    } catch (error: any) {
      console.error("Signup Error:", error);
      toast({
        variant: "destructive",
        title: "Signup Failed",
        description: error.message,
      });
    } finally {
        setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center justify-center min-h-screen space-y-4 p-4">
       <div className="text-center space-y-2">
        <h1 className="text-4xl font-bold text-primary flex items-center gap-2 justify-center tracking-tighter">
            <Gamepad2 className="w-10 h-10" /> VIDYA EDUCARE
        </h1>
        <p className="text-muted-foreground font-medium uppercase text-xs tracking-widest">Start Your Academic Journey</p>
      </div>
      <PageInstructions kind="registration" />
      <Card className="w-full border-primary/10 shadow-xl">
        <form onSubmit={handleSignup}>
          <CardHeader>
            <CardTitle>Sign Up</CardTitle>
            <CardDescription>
              Enter your information to create an account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Full Name</Label>
              <Input id="name" name="name" placeholder="Alex Doe" required disabled={isLoading} />
              <p className="text-[10px] text-muted-foreground">Your full name as it appears on your documents.</p>
            </div>
            <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <Input id="email" name="email" type="email" placeholder="you@example.com" required disabled={isLoading} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">WhatsApp Number</Label>
              <Input id="phone" name="phone" type="tel" placeholder="+91 12345 67890" required disabled={isLoading} />
            </div>
            <div className="space-y-2 relative">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                    <Input id="password" name="password" type={showPassword ? "text" : "password"} required disabled={isLoading} />
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-1 top-1 h-8 w-8"
                        onClick={() => setShowPassword(prev => !prev)}
                        disabled={isLoading}
                    >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                </div>
                <p className="text-[10px] text-muted-foreground">At least 6 characters.</p>
            </div>
            <Separator />
            <div className="space-y-2 bg-primary/5 p-4 rounded-lg border border-primary/10">
              <Label htmlFor="referral" className="text-primary font-bold">Referral / IBA Code (Optional)</Label>
              <Input 
                id="referral" 
                name="referral"
                placeholder="ENTER CODE"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                readOnly={!!searchParams.get('ref')}
                className={!!searchParams.get('ref') ? 'bg-muted/50 border-primary' : 'bg-background'}
                disabled={isLoading}
              />
              {referralCode && <p className="text-[10px] text-green-600 font-bold uppercase tracking-widest">{policy ? referralBonusMessage(policy.mode) : 'Referral rewards are subject to the current policy.'}</p>}
            </div>
          </CardContent>
          <CardContent>
            <Button className="w-full py-6 text-lg font-black shadow-lg" type="submit" disabled={isLoading || !isFirebaseReady}>
                {isLoading ? <><Loader2 className="mr-2 h-5 w-5 animate-spin"/> CREATING ACCOUNT...</> : 'JOIN VIDYA EDUCARE'}
            </Button>
          </CardContent>
        </form>
      </Card>
      <div className="text-center text-sm font-medium">
        Already have an account?{" "}
         <Link href="/login" className="text-primary font-bold hover:underline">Login here</Link>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={
        <div className="flex justify-center items-center h-screen">
            <Loader2 className="w-10 h-10 animate-spin text-primary"/>
        </div>
    }>
        <SignupForm />
    </Suspense>
  );
}

