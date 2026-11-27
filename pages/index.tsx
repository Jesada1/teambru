import dynamic from "next/dynamic";

/**
 * Client-only App shell — avoids SSR hydration / vendor-chunk 404s from
 * browser APIs (xlsx downloads, localStorage, window.print).
 */
const App = dynamic(() => import("../App"), {
  ssr: false,
  loading: () => (
    <div className="ui-enter-fast flex min-h-screen flex-col items-center justify-center gap-3 bg-white px-4 text-slate-600">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1E3A8A] text-sm font-bold tracking-tight text-white shadow-[0_0_0_1px_rgb(30_58_138_/_0.18),0_8px_24px_rgb(30_58_138_/_0.12)]">
        AI
      </div>
      <div className="h-1 w-28 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full w-1/2 animate-pulse rounded-full bg-[#1E3A8A]" />
      </div>
      <p className="text-sm font-medium tracking-tight">Loading timetable…</p>
    </div>
  ),
});

export default function HomePage() {
  return <App />;
}
