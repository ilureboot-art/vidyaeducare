"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Trophy, Loader2, CalendarDays, RefreshCw, Calendar } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDb, useAuth } from "@/firebase";
import { collection, getDocs } from "firebase/firestore";
import { cn } from "@/lib/utils";

interface LeaderboardEntry {
  id: string;
  studentId: string;
  testId: string;
  name: string;
  avatar: string;
  score: number;
  accuracy: number;
  totalQuestions: number;
  time: string;
  createdAt: string;
  parentId?: string;
  isRewarded?: boolean;
  rewardedAt?: string;
  accessType: string;
  rankingEligible: boolean;
  perTestCashPrizeEligible: boolean;
  monthlyCashPrizeEligible: boolean;
}

interface ScheduledTestSummary {
  id: string;
  name: string;
  dateTime: string;
}

export default function AdminLeaderboardPage() {
  const { toast } = useToast();
  const db = useDb();
  const { isResolved, isAdmin } = useAuth();

  const [allEntries, setAllEntries] = useState<LeaderboardEntry[] | null>(null);
  const [scheduledTests, setScheduledTests] = useState<ScheduledTestSummary[]>([]);
  const [selectedTestId, setSelectedTestId] = useState<string>("");
  
  const [activeTab, setActiveTab] = useState<"mockTest" | "monthly">("mockTest");
  const [isLoading, setIsLoading] = useState(true);


  const fetchAdminData = useCallback(async () => {
    if (!db) return;
    setIsLoading(true);
    try {
      // 1. Fetch scheduled tests
      const schedulesRef = collection(db, "scheduledTests");
      const schedulesSnap = await getDocs(schedulesRef);
      const tests = schedulesSnap.docs.map(doc => {
          const data = doc.data();
          return {
              id: doc.id,
              name: data.testSetName || "Unnamed Test",
              dateTime: data.dateTime || ""
          };
      }).sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
      
      setScheduledTests(tests);
      if (tests.length > 0 && !selectedTestId) {
          setSelectedTestId(tests[0].id);
      }

      const leaderboardRef = collection(db, "leaderboard");
      const leaderboardSnap = await getDocs(leaderboardRef);

      const parsedEntries: LeaderboardEntry[] = leaderboardSnap.docs.map(doc => {
          const data = doc.data();
          const parts = doc.id.split("-");
          const studentId = data.studentId || parts[0] || "";
          const testId = data.testId || parts[1] || "";
          
          const rawScore = data.score || 0;
          const totalQuestions = data.totalQuestions || 30;
          const accuracy = data.accuracy !== undefined ? data.accuracy : (rawScore / totalQuestions) * 100;

          return {
              id: doc.id,
              studentId,
              testId,
              name: data.name || "Unknown Student",
              avatar: data.avatar || "S",
              score: rawScore,
              accuracy,
              totalQuestions,
              time: data.time || "00:00",
              createdAt: data.createdAt || data.date || new Date().toISOString(),
              parentId: data.parentId || "",
              isRewarded: data.isRewarded || false,
              rewardedAt: data.rewardedAt || "",
              accessType: data.accessType || 'LEGACY_REVIEW_REQUIRED',
              rankingEligible: data.rankingEligible === true,
              perTestCashPrizeEligible: data.perTestCashPrizeEligible === true,
              monthlyCashPrizeEligible: data.monthlyCashPrizeEligible === true,
          };
      });

      setAllEntries(parsedEntries);
    } catch (e) {
      console.error("Admin leaderboard fetch failed:", e);
      toast({ variant: "destructive", title: "Sync Failed", description: "Could not load ranks." });
    } finally {
      setIsLoading(false);
    }
  }, [db, selectedTestId, toast]);

  useEffect(() => {
    if (isResolved && isAdmin && db) {
      fetchAdminData();
    }
  }, [isResolved, isAdmin, db, fetchAdminData]);

  // Grouped and sorted mock test list
  const mockTestRankings = (() => {
    if (!allEntries || !selectedTestId) return [];
    return allEntries
      .filter(entry => entry.testId === selectedTestId && entry.rankingEligible)
      .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return a.time.localeCompare(b.time);
      })
      .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  })();

  // Grouped and sorted monthly list
  const monthlyRankings = (() => {
      if (!allEntries) return [];

      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth();

      const currentMonthEntries = allEntries.filter(entry => {
          const entryDate = new Date(entry.createdAt);
          return entry.monthlyCashPrizeEligible &&
            entryDate.getFullYear() === currentYear && entryDate.getMonth() === currentMonth;
      });

      const studentBestMap: Record<string, LeaderboardEntry> = {};
      currentMonthEntries.forEach(entry => {
          const existing = studentBestMap[entry.studentId];
          if (!existing) {
              studentBestMap[entry.studentId] = entry;
          } else {
              if (entry.score > existing.score) {
                  studentBestMap[entry.studentId] = entry;
              } else if (entry.score === existing.score) {
                  if (entry.time.localeCompare(existing.time) < 0) {
                      studentBestMap[entry.studentId] = entry;
                  }
              }
          }
      });

      return Object.values(studentBestMap)
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            return a.time.localeCompare(b.time);
        })
        .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  })();

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4">
        <Loader2 className="animate-spin text-primary" size={40} />
        <p className="text-muted-foreground animate-pulse font-medium">Loading Leaderboard Manager...</p>
      </div>
    );
  }

  const currentMonthName = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-6">
      
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2 tracking-tight">
            <Trophy className="text-yellow-500 fill-yellow-500/20" /> Leaderboard Manager
          </h1>
          <p className="text-muted-foreground text-sm">Historical standings and payout records. Use Academic V2 for verified reward settlement.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={fetchAdminData}>
            <RefreshCw className="h-4 w-4 mr-2" /> Refresh
          </Button>
          

        </div>
      </div>

      {/* Tabs */}
      <div className="flex justify-start">
        <div className="grid w-full max-w-md grid-cols-2 p-1 bg-muted rounded-xl">
          <button
            onClick={() => {
              setActiveTab("mockTest");
            }}
            className={cn(
              "py-2 text-xs font-black uppercase rounded-lg transition-all flex items-center justify-center gap-2",
              activeTab === "mockTest"
                ? "bg-white text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Trophy className="w-4.5 h-4.5" /> Mock Test Cash
          </button>
          <button
            onClick={() => {
              setActiveTab("monthly");
            }}
            className={cn(
              "py-2 text-xs font-black uppercase rounded-lg transition-all flex items-center justify-center gap-2",
              activeTab === "monthly"
                ? "bg-white text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Calendar className="w-4.5 h-4.5" /> Monthly AI Access
          </button>
        </div>
      </div>

      {/* Main Table */}
      <Card className="border shadow-md">
        <CardHeader className="bg-muted/10">
          <div className="flex flex-col md:flex-row justify-between md:items-center gap-4">
              <div>
                  <CardTitle className="text-base font-black uppercase tracking-tight">
                      {activeTab === "mockTest" ? "Mock Test Rankings" : `Monthly Standings - ${currentMonthName}`}
                  </CardTitle>
                  <CardDescription>
                      {activeTab === "mockTest" 
                        ? "Historical rankings for the selected test."
                        : "Historical monthly standings by best attempt."}
                  </CardDescription>
              </div>

              {activeTab === "mockTest" && scheduledTests.length > 0 && (
                  <div className="w-64">
                      <Select value={selectedTestId} onValueChange={setSelectedTestId}>
                          <SelectTrigger className="border-primary/20">
                              <SelectValue placeholder="Select Mock Test" />
                          </SelectTrigger>
                          <SelectContent>
                              {scheduledTests.map(test => (
                                  <SelectItem key={test.id} value={test.id}>
                                      {test.name}
                                  </SelectItem>
                              ))}
                          </SelectContent>
                      </Select>
                  </div>
              )}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16 text-center font-bold">Rank</TableHead>
                <TableHead className="font-bold">Student Name</TableHead>
                <TableHead className="text-center font-bold">Accuracy</TableHead>
                <TableHead className="text-center font-bold">Score (Correct)</TableHead>
                <TableHead className="text-center font-bold">Duration</TableHead>
                <TableHead className="text-center font-bold">Historical payout</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {activeTab === "mockTest" ? (
                mockTestRankings.length > 0 ? (
                  mockTestRankings.map((player) => {
                    const isTop5 = player.rank <= 5;

                    return (
                      <TableRow key={player.id} className={isTop5 ? "bg-primary/[0.01]" : ""}>
                        <TableCell className="text-center font-black">
                          {player.rank === 1 ? "🥇" : player.rank === 2 ? "🥈" : player.rank === 3 ? "🥉" : player.rank}
                        </TableCell>
                        <TableCell className="font-semibold">
                          <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-black uppercase text-xs">
                              {player.avatar}
                            </span>
                            <span>{player.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-center font-bold text-foreground">
                          {player.accuracy.toFixed(1)}%
                        </TableCell>
                        <TableCell className="text-center text-muted-foreground font-medium">
                          {player.score} / {player.totalQuestions || 30}
                        </TableCell>
                        <TableCell className="text-center text-muted-foreground font-mono">
                          {player.time}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="secondary">{player.isRewarded ? 'Recorded' : 'No payout recorded'}</Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground py-12">
                      No leaderboard activity recorded for this Mock Test.
                    </TableCell>
                  </TableRow>
                )
              ) : (
                monthlyRankings.length > 0 ? (
                  monthlyRankings.map((player) => {
                    const isTop5 = player.rank <= 5;
                    
                    return (
                      <TableRow key={player.id} className={isTop5 ? "bg-primary/[0.01]" : ""}>
                        <TableCell className="text-center font-black">
                          {player.rank === 1 ? "🥇" : player.rank === 2 ? "🥈" : player.rank === 3 ? "🥉" : player.rank}
                        </TableCell>
                        <TableCell className="font-semibold">
                          <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-black uppercase text-xs">
                              {player.avatar}
                            </span>
                            <span>{player.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-center font-bold text-foreground">
                          {player.accuracy.toFixed(1)}%
                        </TableCell>
                        <TableCell className="text-center text-muted-foreground font-medium">
                          {player.score} / {player.totalQuestions || 30}
                        </TableCell>
                        <TableCell className="text-center text-muted-foreground font-mono">
                          {player.time}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="secondary">See wallet audit history</Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground py-12">
                      No leaderboard activity recorded this month.
                    </TableCell>
                  </TableRow>
                )
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="justify-center border-t py-4 text-xs font-bold text-muted-foreground uppercase tracking-widest bg-muted/5">
          <CalendarDays size={14} className="mr-1.5" /> Distribution grants access extensions and credits wallets dynamically
        </CardFooter>
      </Card>
    </div>
  );
}
