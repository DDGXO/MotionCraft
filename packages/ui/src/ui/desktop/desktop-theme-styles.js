export function installThemeStyles(byId) {
  if (byId("mc-mc-style")) return;
  const style = document.createElement("style");
  style.id = "mc-mc-style";
  style.textContent = `
:root{--bg:#141720;--bg-deep:#0D1016;--bg-alt:#191B27;--panel:#202537;--surface:#1E2239;--card:#272D3D;--card2:#2F354D;--card3:#343851;--line:#2E3446;--line2:#3D4356;--text:#fff;--muted:#848C98;--hint:#9EA1A7;--accent:#2FBF71;--accent-ink:#052E1B;--accent-blue:#5D9DCB;--danger:#FF4544;--radius:8px}
body{background:var(--bg);color:var(--text)}
dialog, .mc-dialog, #mc-props, #mc-elembar, .tl-ctx, #mc-add-menu{background:var(--panel);border-color:var(--line2);color:var(--text)}
#top{background:var(--panel);border-bottom:1px solid var(--line)}
#stage{background:var(--bg-deep)}
.tl-toolbar,#timeline-wrap,#panes,#transport{background:var(--bg-alt)}
#timeline-ruler{background:#151723}
#timeline-inner{background:var(--bg-alt)}
.tl-track{border-color:var(--line)}
.tl-label{color:#fff}
.tl-block{border-radius:5px;box-shadow:none}
#tl-playhead{background:#fff;width:2px}
.btn.primary{background:var(--accent)!important;color:#052E1B!important;border-color:transparent!important}
.btn:not(.primary):not(.ghost){background:var(--card);border-color:var(--line2);color:var(--text)}
.btn.ghost{background:var(--card);border-color:var(--line2);color:var(--text)}
.mc-chip.on{background:var(--accent);color:#052E1B!important;border-color:transparent!important}
.mc-chip{background:var(--card);border-color:var(--line2);color:var(--text)}
.card{background:var(--surface);border-color:var(--line2)}
.status-box{background:var(--card);border-color:var(--line2)}
input,select,textarea{background:var(--card);border-color:var(--line2);color:var(--text)}
.mc-sw{border-color:var(--line2)}
.mc-sw.on{border-color:#fff;outline:2px solid var(--accent)}
#mc-landing{background:#F6F6F6}
#mc-landing .mc-logo{color:#202239;background:none;-webkit-background-clip:text;background-clip:text}
#mc-landing .mc-sub{color:#4F5858}
#mc-landing .mc-btn.primary{background:#2FBF71!important;color:#052E1B!important}
.mc-recent h4{color:#202239}
.mc-recent button{background:#fff;color:#202239;border:1px solid #E3E6EC}
.mc-dialog{background:#EDEEF0;border-color:#DFE2E8;color:#202239}
.mc-dialog h2{color:#202239}
.mc-dialog label{color:#4F5858}
.mc-dialog input,.mc-dialog select,.mc-dialog textarea{background:#fff;border-color:#D9DDE4;color:#202239}
.mc-dialog .mc-chip{background:#fff;color:#202239;border-color:#D9DDE4}
.mc-dialog .mc-chip.on{background:#2FBF71;color:#052E1B;border-color:transparent}
.mc-dialog .btn.primary{background:#2FBF71!important;color:#052E1B!important}
.mc-dialog .mc-btn{background:var(--card);color:var(--text)}
.mc-props-sec{color:var(--muted)}
#mc-elembar button:disabled{opacity:.4}`;
  document.head.appendChild(style);
}

export function installTopbarStyles(byId) {
  const style = byId("mc-mc-style") || byId("mc-feature-style") || document.createElement("style");
  if (!style.parentNode) document.head.appendChild(style);
  style.textContent += `
#mc-top {position:relative}
#mcTopUndo,#mcTopRedo{border-radius:6px;padding:5px 7px}
#mcTopMore{border-radius:6px;padding:5px 10px}
#mcTopMenu{position:fixed;z-index:901;min-width:210px;background:var(--panel);border:1px solid var(--line2);border-radius:10px;padding:6px;display:none;flex-direction:column;gap:2px;box-shadow:0 10px 30px rgba(0,0,0,.45)}
#mcTopMenu.on{display:flex}
#mcTopMenu button{display:flex;align-items:center;gap:8px;background:none;border:none;color:var(--text);padding:8px 10px;border-radius:6px;text-align:left;font-size:13px;cursor:pointer}
#mcTopMenu button:hover{background:var(--card)}
#mcTopMenu .mc-top-sep{height:1px;background:var(--line2);margin:4px 4px}
#mcTopMenu .mc-mn-chk{width:16px;text-align:center;color:var(--accent)}
#mc-add{position:fixed;right:18px;bottom:26px;z-index:900;padding:12px 20px;border-radius:14px;background:var(--accent);color:#052E1B!important;border:none;font-weight:700;font-size:14px;box-shadow:0 6px 18px rgba(47,191,113,.25);transition:transform .1s}
#mc-add:hover{transform:translateY(-1px)}
#mcGridOverlay{position:absolute;inset:0;z-index:4;pointer-events:none;display:none;background-image:linear-gradient(rgba(47,191,113,.14) 1px,transparent 1px),linear-gradient(90deg,rgba(47,191,113,.14) 1px,transparent 1px);background-size:18px 18px}
#mcGridOverlay.on{display:block}
#mcGuideOverlay{position:absolute;inset:0;z-index:4;pointer-events:none;display:none}
#mcGuideOverlay.on{display:block}
#mcGuideOverlay i{position:absolute;background:var(--accent-blue);opacity:.7}
#mcTopTitleBtn{background:none;border:none;color:#fff;font:inherit;font-size:14px;font-weight:600;cursor:pointer;padding:4px 8px;border-radius:6px}
#mcTopTitleBtn:hover{background:var(--card)}
#mcTopTitleInput{background:var(--card);border:1px solid var(--accent);color:var(--text);border-radius:6px;padding:4px 8px;font-size:14px}
`;
}
