import dynamic from "next/dynamic";
import Head from "next/head";

/** Client-only (theme/language + scroll reveals). */
const AboutPage = dynamic(() => import("../components/AboutPage"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-screen items-center justify-center bg-white text-sm font-medium text-slate-600 dark:bg-zinc-950 dark:text-zinc-400">
      Loading about…
    </div>
  ),
});

export default function AboutRoute() {
  return (
    <>
      <Head>
        <title>เกี่ยวกับโปรเจกต์ · teamBRU</title>
      </Head>
      <AboutPage />
    </>
  );
}
