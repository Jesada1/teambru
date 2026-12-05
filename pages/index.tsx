import dynamic from "next/dynamic";

/**
 * Client-only App shell — avoids SSR hydration / vendor-chunk 404s from
 * browser APIs (xlsx downloads, localStorage, window.print).
 */
const App = dynamic(() => import("../App"), {
  ssr: false,
  loading: () => (
    <div className="ui-enter-fast flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--ui-bg,#f5f5f5)] px-4 text-neutral-600 dark:bg-[var(--ui-bg,#0a0a0a)] dark:text-neutral-400">
      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#2563EB] text-sm font-bold tracking-tight text-white dark:bg-blue-500">
        AI
      </div>
      <div className="h-1 w-28 overflow-hidden rounded-sm bg-neutral-200 dark:bg-neutral-800">
        <div className="h-full w-1/2 animate-pulse rounded-sm bg-[#2563EB] dark:bg-blue-400" />
      </div>
      <p className="text-sm font-medium tracking-tight">Loading timetable…</p>
    </div>
  ),
});

export default function HomePage() {
  return <App />;
}
