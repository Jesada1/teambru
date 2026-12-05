import Head from "next/head";
import { MotionRoot } from "../components/MotionRoot";
import "../styles/globals.css";
import "../styles/print.css";

export default function App({
  Component,
  pageProps,
}: {
  Component: any;
  pageProps: any;
}) {
  return (
    <>
      <Head>
        <title>ระบบจัดตารางสอนอัตโนมัติ · teamBRU</title>
        <meta
          name="description"
          content="Hybrid AI & CSP timetable generator สำหรับวิทยาลัยเทคนิคบุรีรัมย์"
        />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        <meta name="theme-color" content="#ffffff" />
      </Head>
      <MotionRoot />
      <Component {...pageProps} />
    </>
  );
}
