import dynamic from "next/dynamic";
import Head from "next/head";

/** Client-only status page (fetches /api/db/status). */
const DatabasePage = dynamic(
  () => import("../components/DatabasePage").then((m) => m.DatabasePage),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm font-medium text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
        Loading database status…
      </div>
    ),
  }
);

export default function DbRoute() {
  return (
    <>
      <Head>
        <title>ฐานข้อมูล · teamBRU</title>
      </Head>
      <DatabasePage />
    </>
  );
}
