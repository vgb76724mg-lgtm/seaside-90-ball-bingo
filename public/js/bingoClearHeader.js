// Transparent Seaside Bingo header with the title on the right (Gavin, 27 Dec 2026, JS47).
// Isolated layer. Remove this file and its script tag to revert.
(function () {
  if (document.getElementById("bingoClearHeader")) return;
  const st = document.createElement("style");
  st.id = "bingoClearHeader";
  st.textContent = `
@media (max-width:820px){
  body.play header.ptop{background:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;border-bottom-color:transparent!important;box-shadow:none!important}
  body.play header.ptop .brand.mid{text-align:right!important;display:flex!important;justify-content:flex-end!important;align-items:center!important;padding-right:4px!important}
  body.play.phone.bplBig #callTxt{left:10px!important;right:auto!important;top:8px!important;width:max(145px,calc(100vw - 265px))!important;max-width:max(145px,calc(100vw - 265px))!important;text-align:left!important;white-space:normal!important;font-size:12px!important}
}`;
  (document.head || document.documentElement).appendChild(st);
})();
