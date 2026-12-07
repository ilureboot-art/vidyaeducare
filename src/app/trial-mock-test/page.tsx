"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Trophy, Clock, CheckCircle, XCircle, ArrowLeft, BrainCircuit, Sparkles, BookOpen, ArrowRight } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import UserLayout from "@/components/UserLayout";
import { PromotionShare } from "@/components/PromotionShare";

import type { PublicQuestion } from '@/lib/server-test-engine';

export default function TrialMockTestPage() {
    const [testState, setTestState] = useState<"in_progress" | "completed">("in_progress");
    const [questions, setQuestions] = useState<PublicQuestion[]>([]);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        fetch('/api/mock-test/trial').then(async response => {
            if (!response.ok) throw new Error();
            setQuestions((await response.json()).questions);
        }).catch(() => setError('Unable to load the trial. Refresh to retry.'));
    }, []);
    const [currentIdx, setCurrentIdx] = useState(0);
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const [score, setScore] = useState(0);
    const [timeLeft, setTimeLeft] = useState(300); // 5 minutes

    useEffect(() => {
        if (testState !== "in_progress" || !questions.length) return;
        if (timeLeft <= 0) {
            if (!error) void handleSubmit();
            return;
        }
        const timer = setInterval(() => setTimeLeft(prev => prev - 1), 1000);
        return () => clearInterval(timer);
    }, [testState, timeLeft, questions.length]);

    const handleAnswer = (val: string) => {
        setAnswers(prev => ({ ...prev, [questions[currentIdx].id]: val }));
    };

    const handleSubmit = async () => {
        if (submitting) return;
        setSubmitting(true);
        setError('');
        try {
            const selections = Object.fromEntries(questions.flatMap(q => answers[q.id] === undefined ? [] : [[q.id, q.options.mr.indexOf(answers[q.id])]]));
            const response = await fetch('/api/mock-test/trial', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(selections) });
            if (!response.ok) throw new Error();
            setScore((await response.json()).rawScore);
            setTestState('completed');
        } catch {
            setError('Unable to score the trial. Submit again to retry.');
        } finally {
            setSubmitting(false);
        }
    };

    if (!questions.length) return <UserLayout><p role="status">{error || 'Loading trial questions…'}</p></UserLayout>;

    if (testState === "completed") {
        return (
            <UserLayout>
                <div className="w-full max-w-2xl mx-auto py-8">
                    <Card className="text-center shadow-2xl border-primary/20">
                        <CardHeader className="bg-primary/5 pb-8">
                            <Trophy className="w-20 h-20 text-yellow-500 mx-auto mb-4 animate-bounce" />
                            <CardTitle className="text-4xl font-black text-primary uppercase">Trial Results</CardTitle>
                            <CardDescription className="text-lg font-bold">You scored {score} out of 5</CardDescription>
                        </CardHeader>
                        <CardContent className="pt-8 space-y-6">
                            <div className="p-6 bg-muted/30 rounded-2xl border-2 border-dashed">
                                <p className="text-lg font-medium leading-relaxed">
                                    This was a <b>Free Trial Test</b>. For real exam environments, live leaderboards, and cash prizes, join Vidya EduCare today!
                                </p>
                            </div>
                            <div className="grid gap-4">
                                <Button asChild size="lg" className="py-8 text-xl font-black shadow-xl">
                                    <Link href="/signup">JOIN FOR FULL ACCESS <ArrowRight className="ml-2"/></Link>
                                </Button>
                                <Button asChild variant="outline">
                                    <Link href="/">Back to Home</Link>
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </UserLayout>
        );
    }

    const currentQ = questions[currentIdx];
    const progress = ((currentIdx + 1) / questions.length) * 100;
    const mins = Math.floor(timeLeft / 60);
    const secs = timeLeft % 60;

    return (
        <UserLayout>
            <div className="w-full max-w-3xl mx-auto space-y-6 py-4">
                <div className="flex items-center justify-between">
                    <h1 className="text-2xl font-black text-primary flex items-center gap-2">
                        <BookOpen className="text-accent" /> TRIAL PRACTICE TEST
                    </h1>
                    <Badge variant="secondary" className="text-lg font-mono px-4 py-1">
                        <Clock className="w-4 h-4 mr-2" /> {mins}:{String(secs).padStart(2, '0')}
                    </Badge>
                </div>

                <PromotionShare
                  title="Vidya Educare MockArena free practice demo"
                  description="Try a 5-question timed MCQ test and see your score instantly. No signup needed. Trial scores do not qualify for rewards or live rankings."
                  path="/trial-mock-test"
                  imagePath="/promotions/mockarena.webp"
                />

                {error && <p role="alert">{error}</p>}
                <Progress value={progress} className="h-3" />

                <Card className="shadow-xl">
                    <CardHeader>
                        <CardTitle className="text-xl">Question {currentIdx + 1} of 5</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-8">
                        <div className="space-y-2">
                            <p className="text-2xl font-bold text-foreground">{currentQ.text.mr}</p>
                            <p className="text-lg font-medium text-muted-foreground italic">{currentQ.text.en}</p>
                        </div>

                        <RadioGroup 
                            value={answers[currentQ.id] || ""} 
                            onValueChange={handleAnswer}
                            className="grid gap-3"
                        >
                            {currentQ.options.mr.map((optMr, i) => (
                                <Label key={i} className="flex items-start gap-4 p-5 border-2 rounded-2xl cursor-pointer hover:bg-primary/5 transition-all has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                                    <RadioGroupItem value={optMr} className="mt-1" />
                                    <div className="space-y-1">
                                        <p className="text-lg font-bold">{optMr}</p>
                                        <p className="text-sm text-muted-foreground uppercase font-black opacity-60">{currentQ.options.en[i]}</p>
                                    </div>
                                </Label>
                            ))}
                        </RadioGroup>
                    </CardContent>
                    <CardFooter className="flex justify-between p-6 bg-muted/20 border-t">
                        <Button 
                            variant="ghost" 
                            disabled={currentIdx === 0} 
                            onClick={() => setCurrentIdx(prev => prev - 1)}
                        >
                            Previous
                        </Button>
                        {currentIdx === questions.length - 1 ? (
                            <Button onClick={handleSubmit} disabled={submitting} className="bg-accent hover:bg-accent/90 px-12 font-black">SUBMIT TEST</Button>
                        ) : (
                            <Button onClick={() => setCurrentIdx(prev => prev + 1)} className="px-12 font-black">NEXT</Button>
                        )}
                    </CardFooter>
                </Card>
            </div>
        </UserLayout>
    );
}
