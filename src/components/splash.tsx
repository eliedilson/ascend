/**
 * The opening moment on a phone: the mark draws itself, the name settles, and the page
 * is there. Shown once each time the app is opened (not on every page), on phones and in
 * the installed app. It lies over a page that is already loading underneath, so it never
 * makes anyone wait, and it leaves by itself even if scripts do not run.
 */
const SHOW = `(function(){try{var e=document.currentScript.previousElementSibling;var phone=matchMedia("(max-width: 767px)").matches||matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;if(!phone||sessionStorage.getItem("ascend-opened"))return;sessionStorage.setItem("ascend-opened","1");e.setAttribute("data-show","");e.addEventListener("animationend",function(a){if(a.target===e)e.removeAttribute("data-show")})}catch(_){}})()`;

export function Splash() {
  return (
    <>
      <div className="splash" aria-hidden suppressHydrationWarning data-splash>
        <div className="splash-glow" />
        <svg className="splash-mark" width="96" height="96" viewBox="0 0 32 32" fill="none">
          <path className="splash-hex" pathLength={1} d="M16 2.5 27.7 9.25v13.5L16 29.5 4.3 22.75V9.25L16 2.5Z" stroke="var(--primary)" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
          <path className="splash-chevron" d="m10 19.5 6-7 6 7" stroke="var(--text)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <p className="splash-name">ASCEND</p>
        <span className="splash-line">
          <span />
        </span>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SHOW }} />
    </>
  );
}
