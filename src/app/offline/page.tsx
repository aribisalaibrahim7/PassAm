import Link from "next/link";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="glass rounded-3xl border border-border/60 p-8 space-y-5 w-full">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-xl">
          ⚡
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-extrabold">You&apos;re offline</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            This page isn&apos;t cached yet, but your downloaded quizzes, saved study notes, and queued quiz attempts remain available on this device.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Link
            href="/quizzes"
            className="flex-1 py-3 px-4 rounded-xl bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider hover:opacity-95 transition-all"
          >
            Offline Quizzes
          </Link>
          <Link
            href="/library"
            className="flex-1 py-3 px-4 rounded-xl bg-foreground/5 border border-border font-bold text-xs uppercase tracking-wider hover:bg-foreground/10 transition-all"
          >
            Saved Notes
          </Link>
        </div>
      </div>
    </main>
  );
}
