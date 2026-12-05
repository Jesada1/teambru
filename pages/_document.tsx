import { Head, Html, Main, NextScript } from "next/document";

/** Apply saved theme before first paint so the loading screen matches dark mode. */
const THEME_BOOT_SCRIPT = `(function(){try{var t=localStorage.getItem("teambru-theme");if(t==="dark"){document.documentElement.classList.add("dark");document.documentElement.style.colorScheme="dark";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content","#0a0a0a");}else{document.documentElement.style.colorScheme="light";}}catch(e){}})();`;

/** FOUC guard for GSAP targets. Never auto-disable from OS reduced-motion —
 *  Windows often has Animation effects off, which would kill the judge demo
 *  while Lenis still locks scroll (looks "broken"). */
const MOTION_BOOT_SCRIPT = `(function(){try{document.documentElement.classList.add("gsap-pending");}catch(e){}})();`;

export default function Document() {
  return (
    <Html lang="th">
      <Head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Anuphan:wght@400;500;600;700&family=Lexend:wght@500;600;700&family=Source+Sans+3:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT_SCRIPT }} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
