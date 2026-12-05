import dynamic from "next/dynamic";
import Head from "next/head";

/** Client-only (reads localStorage for theme/language). */
const GuidePage = dynamic(() => import("../components/GuidePage"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-screen items-center justify-center bg-white text-sm font-medium text-slate-600 dark:bg-zinc-950 dark:text-zinc-400">
      Loading guide…
    </div>
  ),
});

export default function GuideRoute() {
  return (
    <>
      <Head>
        <title>คู่มือการใช้งาน · teamBRU</title>
      </Head>
      <GuidePage />
    </>
  );
}
