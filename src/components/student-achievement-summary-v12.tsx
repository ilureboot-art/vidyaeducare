import type {recognitionHistory} from '@/lib/recognition-history-v12';
type Summary=ReturnType<typeof recognitionHistory>;
export function StudentAchievementSummaryV12({summary}:{summary:Summary}){
 return <section aria-label="Academic achievements" className="space-y-4">
 <h2 className="text-xl font-semibold">Academic achievements</h2>
 <div className="grid grid-cols-2 gap-3"><div className="rounded-lg border p-4"><p>Total XP</p><strong className="text-2xl">{summary.totalXp}</strong></div><div className="rounded-lg border p-4"><p>Achievements</p><strong className="text-2xl">{summary.achievementCount}</strong></div></div>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Object.entries(summary.badges).map(([badge,count])=><div key={badge} className="rounded-lg border p-3"><p>{badge}</p><strong>{count}</strong></div>)}</div>
 <p className="text-sm">XP and badges are academic recognition only and cannot be redeemed for money.</p>
 <h3 className="font-semibold">Achievement history</h3>
 {summary.history.length===0?<p>No achievements recorded yet.</p>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th scope="col">Date (UTC)</th><th scope="col">Score</th><th scope="col">XP</th><th scope="col">Badge</th></tr></thead><tbody>{summary.history.map(r=><tr key={r.eventId}><td>{new Date(r.createdAt).toISOString().slice(0,10)}</td><td>{r.score}/25</td><td>{r.xp}</td><td>{r.badge}</td></tr>)}</tbody></table></div>}
 </section>;
}
