import { it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
const enabled =
  process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:9082" &&
  process.env.FIREBASE_AUTH_EMULATOR_HOST === "127.0.0.1:9099" &&
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === "demo-vidya-quiz";
async function login(name: string) {
  const body = {
    email: name + "@demo.invalid",
    password: crypto.randomUUID(),
    returnSecureToken: true,
  };
  async function auth(action: string) {
    const res = await fetch(
      "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:" +
        action +
        "?key=demo",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    expect(res.status).toBe(200);
    return res.json();
  }
  await auth("signUp");
  return auth("signInWithPassword");
}
it.skipIf(!enabled)(
  "enforces family history, role checks, audited access and registration hold",
  async () => {
    const { adminDb: db } = await import("@/firebase/admin-init");
    expect(
      (await import("firebase-admin/app")).getApp().options.projectId,
    ).toBe("demo-vidya-quiz");
    const access = await import("@/app/api/quiz-clash/access/route");
    const play = await import("@/app/api/student/quizclash-v12/route");
    const history =
      await import("@/app/api/student/quizclash-v12/history/route");
    const [parent, foreign, admin, second] = await Promise.all(
      ["parent", "foreign", "manager", "reviewer"].map(login),
    );
    const start = Date.now() + 50000,
      end = start + 900000,
      eventId = "held";
    const write = (path: string, data: object) => db.doc(path).set(data);
    const student = {
      parentId: parent.localId,
      academic: { board: "SSC", standard: "4th", language: "English" },
    };
    const entitlement = {
      status: "ACTIVE",
      accessType: "PAID_SUBSCRIPTION",
      verifiedPaid: true,
      startsAt: new Date(start - 100000).toISOString(),
      expiresAt: new Date(end).toISOString(),
    };
    await Promise.all([
      ...[parent, foreign].map((p) =>
        write("users/" + p.localId, { status: "Active" }),
      ),
      ...[admin, second].map((p) =>
        write("admins/" + p.localId, { role: "Head Admin", status: "Active" }),
      ),
      write("students/s", student),
      write("students/t", student),
      write("students/paid", { ...student, mockTestEntitlement: entitlement }),
      write("quizClashResults/old", {
        studentId: "s",
        userId: parent.localId,
        tournamentId: "legacy",
        score: 12,
      }),
      write("quizClashResults/foreign", {
        studentId: "s",
        userId: foreign.localId,
        tournamentId: "private",
        score: 14,
      }),
    ]);
    const clock = vi.spyOn(Date, "now").mockReturnValue(start - 50000);
    type Handler = (r: NextRequest) => Promise<Response>;
    async function call(
      fn: Handler,
      user: { idToken: string },
      body?: object,
      status = 200,
      studentId = "s",
    ) {
      const req = new NextRequest(
        "http://localhost/api/test?eventId=" +
          eventId +
          "&studentId=" +
          studentId,
        {
          headers: { authorization: "Bearer " + user.idToken },
          method: body ? "POST" : "GET",
          body: body
            ? JSON.stringify({
                eventId,
                studentId,
                reason: "Demo review",
                ...body,
              })
            : undefined,
        },
      );
      const res = await fn(req),
        data = await res.json();
      expect(res.status, JSON.stringify([body, data.error])).toBe(status);
      return data;
    }
    try {
      const mode = (mode: string) =>
        call(access.POST, admin, { action: "MODE", mode });
      const decide = async (id = "s") =>
        (await call(access.GET, parent, undefined, 200, id)).decision;
      expect(await decide()).toBe("ACCESS_RESTRICTED");
      expect(await decide("paid")).toBe("ELIGIBLE");
      await call(
        access.POST,
        parent,
        { action: "MODE", mode: "ALLOW_ALL" },
        403,
      );
      await call(play.POST, foreign, { action: "register" }, 404);
      await call(play.POST, parent, { action: "start" }, 423);
      await call(history.GET, foreign, undefined, 404);
      expect((await call(history.GET, parent)).rows).toHaveLength(1);
      await mode("ALLOW_ALL");
      expect(await decide()).toBe("ELIGIBLE");
      await mode("RESTRICT_ALL");
      expect(await decide()).toBe("ACCESS_RESTRICTED");
      await mode("SELECTED_STUDENTS");
      await call(access.POST, admin, {
        action: "GRANT",
        studentIds: ["s"],
        expiresAtMs: start - 40000,
      });
      expect(await decide()).toBe("ELIGIBLE");
      clock.mockReturnValue(start - 30000);
      expect(await decide()).toBe("APPROVAL_EXPIRED");
      const bulk = (action: string) =>
        call(access.POST, admin, { action, studentIds: ["s", "t"] });
      await bulk("GRANT");
      expect(await decide("t")).toBe("ELIGIBLE");
      await bulk("REVOKE");
      expect(await decide()).toBe("APPROVAL_REQUIRED");
      await bulk("GRANT");
      await call(play.POST, parent, { action: "register" }, 423);
      await call(history.GET, admin, undefined, 404);
      expect(
        (await call(history.GET, admin, undefined, 200, "s&review=1")).rows,
      ).toHaveLength(1);
      await call(history.GET, foreign, undefined, 404, "s&review=1");
      await write("admins/" + second.localId, {
        status: "Active",
        role: "Finance Admin",
      });
      await call(history.GET, second, undefined, 404, "s&review=1");
      await call(
        access.POST,
        second,
        { action: "MODE", mode: "ALLOW_ALL" },
        403,
      );
      await call(
        access.POST,
        admin,
        { action: "GRANT", studentIds: ["s", "s"] },
        400,
      );
      await call(
        access.POST,
        admin,
        { action: "MODE", mode: "ALLOW_ALL", reason: "" },
        400,
      );
      await call(history.GET, { idToken: "invalid" }, undefined, 401);
      expect(
        (await db.collection("quizClashAccessHistory").get()).size,
      ).toBeGreaterThanOrEqual(6);
      const mixed=await import('@/app/api/admin/schedules/mixed/route');
      const curriculum=await import('@/app/api/student/quizclash-v12/curriculum/route');
      const attempt=await import('@/app/api/student/quizclash-v12/attempt/route');
      const sweep=await import('@/app/api/admin/schedules/expiry/route');
      const base=Date.parse('2024-06-14T05:30:00Z');
      const pair=(id:string)=>({id,text:{en:'English '+id,mr:'मराठी '+id},options:{en:['a','b','c','d'],mr:['१','२','३','४']},correctAnswer:{en:'a',mr:'१'}});
      const subjects=['math','science'];
      const standard='4th';
      for(const subject of subjects){
        await write('testSets/'+subject,{academicRevision:'mock1',approval:'APPROVED',questions:Array.from({length:25},(_,i)=>pair(subject+i))});
        await write('scheduledTests/'+subject,{standard,subject,subjectId:subject,testSetId:subject,
          dateTime:'2024-06-07T05:30:00Z',completedAt:base-86400000,status:'COMPLETED',approval:'APPROVED',
          published:true,revision:'mock1',chapters:[{part:'I',number:'1',mr:'एक',en:'One',concepts:['a']}]});
      }
      await Promise.all(Array.from({length:25},(_,i)=>write('quizClashQuestionBank/q'+i,
        {...pair('q'+i),standard,sourceId:i<13?'math':'science',part:'I',chapter:'1',concept:'a',verified:true,equivalent:true,independent:true})));
      await write('quizClashTournaments/mixed',{standard,subjectIds:subjects,year:2024,revision:'v1',duration:20,
        dateTime:new Date(base).toISOString(),closesAt:new Date(base+3600000).toISOString(),status:'DRAFT',
        approval:'APPROVED',published:false});
      clock.mockReturnValue(base-1000);
      await call(mixed.POST,parent,{id:'mixed'},403);
      const checked=await call(mixed.POST,admin,{id:'mixed'});
      expect(checked.review.references).toHaveLength(2);
      const confirm={id:'mixed',confirm:checked.digest};
      await call(mixed.POST,admin,confirm);
      await call(mixed.POST,admin,{...confirm,action:'publish'},409);
      vi.stubEnv('ENABLE_V122_QUIZ_ADMISSION','1');
      await call(mixed.POST,admin,{...confirm,action:'publish'});
      await call(curriculum.GET,foreign,undefined,404);
      const shown=await call(curriculum.GET,parent);
      expect(shown.rows[0].references).toHaveLength(2);
      expect(JSON.stringify(shown)).not.toContain('correctAnswer');
      clock.mockReturnValue(base+2400000);
      const command={eventId:'mixed',action:'start'};
      const live=await call(attempt.POST,parent,command);
      expect(live.state.deadline).toBe(base+3600000);
      expect(JSON.stringify(live)).not.toContain('correctAnswer');
      await call(attempt.POST,parent,{...command,action:'answer',id:'q0',index:0,revision:0});
      clock.mockReturnValue(base+2400001);
      await call(attempt.POST,parent,command,409,'t');
      clock.mockReturnValue(base+3600000);
      expect((await call(sweep.POST,admin,{})).examined).toBe(1);
      expect((await call(sweep.POST,admin,{})).examined).toBe(0);
      expect((await call(attempt.POST,parent,{...command,action:'status'})).result.score).toBe(1);
      const annual=await import('@/app/api/admin/schedules/championship/route');
      const review=await import('@/app/api/admin/schedules/championship/review/route');
      // Isolate the student and competition from legacy fixture records.
      const settings={year:2024,standard:4,top:1,minParticipation:1,qualifyingPercent:0,mockWeight:0,quizWeight:100,
        method:'weighted_mean',tie:'shared',champion:'all_first',eligibility:'All finalized quiz attempts',rewardType:'certificate',amountPaise:0};
      const propose=await annual.POST(new NextRequest('http://localhost/api/admin/schedules/championship',{
        method:'POST',headers:{Authorization:'Bearer '+admin.idToken},body:JSON.stringify(settings)}));
      expect(propose.status).toBe(200);
      const {revision}=await propose.json();
      const annualAction=(action:string,digest?:string,status=200)=>call(review.POST,admin,{year:2024,standard:4,revision,action,digest},status);
      await annualAction('approveRules');
      const report=await annualAction('calculate');
      expect(report.report.champions[0].studentId).toBe('s');
      await annualAction('approveResults',report.digest);
      await annualAction('publish',report.digest,409);
      clock.mockReturnValue(start-50000); // Return to the authentication clock after simulating the academic year.
      await annualAction('publish',report.digest);
      await annualAction('allocate',report.digest,409);
      const own=await import('@/app/api/student/championship/route');
      expect((await call(own.GET,parent,undefined,200,'s&scope=2024-4')).result.champion).toBe(true);
      await call(own.GET,foreign,undefined,404,'s&scope=2024-4');
      await annualAction('approveReward',report.digest);
      await annualAction('allocate',report.digest);
      await annualAction('allocate',report.digest,409);
      expect((await db.collection('annualChampionships/2024-4/claims').get()).size).toBe(1);
      const upload=await import('@/app/api/admin/question-bank/mixed/route');
      const {bilingualColumns}=await import('@/lib/academic-import');
      const row=Object.fromEntries(bilingualColumns.map((field,i)=>[field,i===0?'Independent fixture':i===1?'स्वतंत्र नमुना':String(i<10?i:i-8)]));
      const csv={sourceId:'math',chapter:'1',part:'I',concept:'a',textbook:'Test reference',columns:bilingualColumns,
        rows:[row],verified:true,equivalent:true,independent:true};
      await call(upload.POST,parent,csv,403);
      expect((await call(upload.POST,admin,csv)).approved).toBe(1);
      await call(upload.POST,admin,csv,400);
      expect((await db.collection('quizClashQuestionBank').get()).size).toBe(26);
      const mapping=await import('@/app/api/admin/schedules/reconcile/route');
      const ids=Array.from({length:20},(_,i)=>'yearSet'+i);
      const year=new Date(start).getUTCFullYear()+1;
      const baseSet={standard:'5th',board:'SSC',subject:'Math',medium:'English',approval:'APPROVED',
        accessCategory:'FREE',chapters:[{part:'I',number:'1',mr:'एक',en:'One',concepts:['a']}]};
      await Promise.all(ids.map((id,i)=>write('testSets/'+id,{...baseSet,name:id,academicRevision:'r1',setNumber:String(i+1),
        questions:Array.from({length:25},(_,j)=>pair(id+'-'+j))})));
      await write('scheduledTests/preservedId',{...baseSet,testSetId:ids[0],duration:30,dateTime:year+'-06-02T05:30:00Z'});
      const plan={year,ids,subjectId:'math',medium:'English',start:'11:00',close:'14:00'};
      await call(mapping.POST,parent,plan,403);
      const preview=await call(mapping.POST,admin,plan);
      expect(preview.dryRun).toBe(true);
      expect(preview.changes).toHaveLength(20);
      expect(preview.changes[0].id).toBe('preservedId');
      expect((await db.doc('scheduledTests/preservedId').get()).get('duration')).toBe(30);
      const apply={...plan,confirm:preview.digest};
      await call(mapping.POST,admin,apply,409);
      vi.stubEnv('ENABLE_V122_MIGRATION','1');
      await call(mapping.POST,admin,{...apply,close:'15:00'},409);
      await call(mapping.POST,admin,apply);
      expect((await db.doc('scheduledTests/preservedId').get()).get('duration')).toBe(20);
      await call(mapping.POST,admin,apply,409);
      expect((await db.collection('scheduledTests').where('standard','==','5th').get()).size).toBe(20);
    } finally {
      vi.unstubAllEnvs();
      clock.mockRestore();
    }
  },
  60000,
);
