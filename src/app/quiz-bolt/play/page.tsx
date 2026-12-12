"use client";

import Link from "next/link";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function QuizBoltPlayPage() {
  return (
    <ProtectedRoute>
      <Card className="mx-auto max-w-xl">
        <CardHeader><CardTitle>QuizBolt — temporarily unavailable</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p>Paid tournaments and prize claims are on hold. No entry fee is collected and no wallet credit is issued on this page.</p>
          <Button asChild><Link href="/">Return to home</Link></Button>
        </CardContent>
      </Card>
    </ProtectedRoute>
  );
}
