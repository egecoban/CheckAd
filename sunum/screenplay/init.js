// Injected into every frame while filming: hide the board's sidebar, narrow the phone pane.
(() => {
  const add = (css) => {
    const st = document.createElement("style");
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  };
  const run = () => {
    if (location.pathname.startsWith("/campaigns/")) add("aside{display:none!important}");
    if (location.pathname === "/demo") add('iframe[title^="Influencer"]{width:420px!important}');
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
})();
