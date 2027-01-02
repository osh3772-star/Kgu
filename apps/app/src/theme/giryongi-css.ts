/**
 * 기룡이 챗봇의 모양. 모든 웹 화면 위에 뜨므로 .site나 .zip에 기대지 않고 gr- 로 시작하는 이름만 쓴다.
 *
 * 기룡이는 평소에는 여는 단추에 기대고, 열면 대화창 머리말 안에 선다. 지금 하는 일에 따라 자세만 바뀐다.
 * 머리말 위로 머리만 조금 나온다. 창 밖에 세우면 사이트 메뉴를 가리고 대화 칸이 좁아진다.
 * 학교 공식 그림이라 비율을 바꾸거나, 동그랗게 오리거나, 뒤집거나, 색을 바꾸지 않는다(docs/giryongi.md).
 * 색은 학교 캐릭터 색을 쓰고, 글자 대비는 4.5:1을 넘긴다: 흰색/#215292 7.8, #102A46/#CAE3F6 11.0, #102A46/#FDD9CB 11.1
 */

/** 여는 단추. 모든 화면에 있으므로 작게 둔다 */
export const GR_OPEN_CSS = `
html body .gr-open,html body .gr-open *{box-sizing:border-box;font-family:var(--font-body) !important;font-synthesis:weight}
.gr-open{position:fixed;z-index:25;right:24px;bottom:24px;display:grid;justify-items:center;margin:0;padding:0;border:0;background:none;color:#fff;cursor:pointer;-webkit-tap-highlight-color:transparent}
.gr-open[hidden]{display:none}
.gr-open img{position:relative;z-index:1;display:block;width:104px;height:auto;margin-bottom:-13px;pointer-events:none;transition:transform .22s ease-out,opacity .18s}
.gr-open span{display:flex;align-items:center;min-height:48px;padding:0 20px;border-radius:16px;background:#215292;font-size:16px;font-weight:700;line-height:1;white-space:nowrap;box-shadow:0 6px 18px rgba(16,42,70,.24);transition:background-color .15s}
/* 읽으려고 내리는 동안에는 단추 뒤로 숨어 글과 단추를 덜 가린다 */
.gr-open[data-duck] img{transform:translateY(52px);opacity:0}
.gr-open:hover span{background:#1A4379}
.gr-open:hover img{transform:translateY(-5px);opacity:1}
.gr-open i{font-style:normal}
.gr-open:focus-visible{outline:none}
.gr-open:focus-visible span{outline:3px solid #2F7FD1;outline-offset:3px}
/* 화면 끝까지 내리면 꼬리말의 링크가 단추 위로 올라오게 그만큼 비워 둔다 */
html body:has(.gr-open) :is(.site-footer,.zip footer){padding-bottom:92px}
@media (max-width:820px){
  html body:has(.gr-open) :is(.site-footer,.zip footer){padding-bottom:calc(76px + env(safe-area-inset-bottom,0px))}
  html body:has(.gr-open[data-lift]) :is(.site-footer,.zip footer){padding-bottom:calc(150px + env(safe-area-inset-bottom,0px))}
  .gr-open{right:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px))}
  .gr-open img{width:76px;margin-bottom:-10px}
  .gr-open span{min-height:44px;padding:0 15px;border-radius:14px;font-size:15px}
  .gr-open i{display:none}
  .gr-open[data-wait]{display:none}
  /* 아래쪽에 탭이나 큰 단추가 붙는 화면에서는 그 위로 올린다 */
  .gr-open[data-lift]{bottom:calc(88px + env(safe-area-inset-bottom,0px))}
}
@media (prefers-reduced-motion:reduce){.gr-open img,.gr-open span{transition:none}}
@media print{.gr-open,.gr-panel{display:none !important}}
`;

/** 대화창. 처음 열 때 같이 받는다 */
export const GR_PANEL_CSS = `
html body .gr-panel,html body .gr-panel *{box-sizing:border-box;font-family:var(--font-body) !important;font-synthesis:weight}
html body .gr-panel .gr-name{font-family:var(--font) !important;font-synthesis:none}
/* --gr-up: 머리말 위로 나온 기룡이 머리, --gr-w: 기룡이가 서는 칸 */
.gr-panel{--gr-up:16px;--gr-w:80px;position:fixed;z-index:60;inset:auto 24px 24px auto;width:404px;max-width:none;height:min(700px,calc(100dvh - 38px - var(--gr-up)));max-height:none;margin:0;padding:0;border:0;overflow:visible;background:none;color:#102A46;font-size:16px;font-weight:500;line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}
.gr-panel:not([open]){display:none}
.gr-panel::backdrop{background:rgba(16,42,70,.5)}
/* 휴대폰에서 창을 여는 동안 뒤 화면이 밀리지 않게 한다 */
html:has(.gr-panel:modal){overflow:hidden}
/* :where는 힘을 주지 않는다. 아래의 말풍선 여백이 이긴다 */
:where(.gr-panel) :is(p,ul,dl,dd){margin:0;padding:0}
:where(.gr-panel) ul{list-style:none}
:where(.gr-panel) :is(button,input){font:inherit;color:inherit}
:where(.gr-panel) button{cursor:pointer}
.gr-panel :focus-visible{outline:3px solid #2F7FD1;outline-offset:2px}
.gr-box{display:grid;grid-template-rows:auto minmax(0,1fr) auto;height:100%;border:2px solid #215292;border-radius:22px;background:#FFFDFA;box-shadow:0 20px 54px rgba(16,42,70,.3)}
/* 머리말에 선 기룡이. 비율을 지키려고 칸 안에서 줄이기만 한다 */
.gr-me{position:absolute;left:12px;bottom:0;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);justify-items:center;width:var(--gr-w);height:calc(100% + var(--gr-up));pointer-events:none}
.gr-me img{display:block;width:100%;height:100%;object-fit:contain;object-position:50% 100%}
.gr-me.hop{animation:gr-hop .28s cubic-bezier(.2,1.4,.5,1)}
.gr-me.sway{transform-origin:50% 100%;animation:gr-sway .8s ease-in-out 2}
.gr-turn{height:100%;aspect-ratio:140/240;background:url(/giryongi/turn.webp) 0 0/600% 100% no-repeat;animation:gr-turn .9s steps(6,jump-none) 1 both}
@keyframes gr-hop{from{transform:translateY(14px) scaleY(.94);opacity:0}to{transform:none;opacity:1}}
@keyframes gr-sway{0%,100%{transform:rotate(0)}25%{transform:rotate(-4deg)}75%{transform:rotate(4deg)}}
@keyframes gr-turn{from{background-position:0 0}to{background-position:100% 0}}
/* 머리말: 이름, AI라는 표시, 단추, 그 아래 누가 만들었는지 */
.gr-head{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:0 2px;padding:7px 8px 11px calc(var(--gr-w) + 20px);border-radius:19px 19px 0 0;background:#215292;color:#fff}
.gr-name{margin:0;font-size:22px;font-weight:400;line-height:1.2;color:#fff}
.gr-ai{margin:0 auto 0 8px;padding:3px 8px;border-radius:8px;background:#CAE3F6;color:#163B63;font-size:13px;font-weight:700;line-height:1.3;white-space:nowrap}
.gr-head button{min-width:44px;min-height:40px;padding:0 9px;border:0;border-radius:12px;background:none;color:#fff;font-size:15px;font-weight:650;white-space:nowrap}
.gr-head button:hover{background:rgba(255,255,255,.14)}
.gr-head p{flex:1 0 100%;font-size:13.5px;line-height:1.4;color:#E3EFFA}
.gr-panel .gr-head :focus-visible{outline-color:#fff}
/* 대화 */
.gr-log{display:flex;flex-direction:column;gap:14px;padding:16px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#9CCBE3 transparent}
.gr-log:focus{outline:none}
.gr-q{align-self:flex-end;max-width:86%;padding:10px 15px;border-radius:18px 18px 5px 18px;background:#215292;color:#fff;scroll-margin-top:16px}
.gr-a{display:grid;grid-template-columns:minmax(0,1fr);justify-items:start;gap:9px;animation:gr-in .2s ease-out}
@keyframes gr-in{from{opacity:0;transform:translateY(6px)}}
.gr-say{max-width:100%;padding:12px 15px;border-radius:5px 18px 18px 18px;background:#CAE3F6;white-space:pre-line}
/* 안내 글에서 고른 부분 */
.gr-found{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;white-space:normal}
.gr-found :is(h3,h4){margin:0;font-size:14px;font-weight:700;line-height:1.45;color:#215292}
.gr-found h4{margin-top:5px;color:inherit}
.gr-wait{display:flex;align-items:center;gap:10px;padding:8px 16px 8px 10px;font-weight:650}
.gr-wait i{width:42px;height:40px;background:url(/giryongi/think.webp) 0 0/200% 100% no-repeat;animation:gr-think 1s steps(2,jump-none) 8}
@keyframes gr-think{from{background-position:0 0}to{background-position:100% 0}}
.gr-list{width:100%;border:1.5px solid #9CCBE3;border-radius:16px;overflow:hidden;background:#fff}
.gr-list>*+*{border-top:1px solid #D6E6F2}
.gr-ask{display:flex;align-items:center;gap:12px;width:100%;min-height:48px;padding:7px 16px;border:0;background:none;text-align:left;font-weight:700}
/* 누르는 줄이라는 표시. 원문으로 가는 줄은 밑줄로 나눈다 */
.gr-ask::after{content:"";flex:none;width:8px;height:8px;margin-right:2px;border:solid #215292;border-width:2px 2px 0 0;transform:rotate(45deg)}
.gr-ask:disabled{cursor:default;opacity:.6}
.gr-ask:hover,.gr-row a:hover{background:#EFF6FC}
.gr-ask small{flex:1;font-size:14px;font-weight:550;color:#3B516A;text-align:right}
.gr-row>a,.gr-row>div{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:1px 12px;min-height:52px;padding:9px 15px;color:inherit;text-decoration:none}
.gr-row b{font-weight:700;line-height:1.45}
.gr-row a b{text-decoration:underline;text-decoration-color:#9CCBE3;text-decoration-thickness:1.5px;text-underline-offset:4px}
.gr-row small{grid-column:1;font-size:14px;line-height:1.45;color:#3B516A}
.gr-row em{grid-column:2;grid-row:1/span 2;font-size:14.5px;font-style:normal;font-weight:700;white-space:nowrap;color:#215292}
.gr-row em.hot{padding:3px 9px;border-radius:9px;background:#F29F3D;color:#102A46}
.gr-facts{width:100%;padding:4px 15px;border:1.5px solid #9CCBE3;border-radius:16px;background:#fff}
.gr-facts div{display:grid;grid-template-columns:58px minmax(0,1fr);gap:10px;padding:9px 0}
.gr-facts div+div{border-top:1px solid #D6E6F2}
.gr-facts dt{font-size:14px;line-height:1.75;color:#3B516A}
.gr-facts dd{font-size:15px;font-weight:600;white-space:pre-line}
/* 순서대로 할 일과, 조건·서류 */
.gr-steps{display:grid;gap:7px;width:100%;margin:0;padding:12px 15px 12px 35px;border:1.5px solid #9CCBE3;border-radius:16px;background:#fff;font-size:15px;line-height:1.55}
ul.gr-steps{padding-left:32px;list-style:disc}
ol.gr-steps{list-style:decimal}
.gr-steps li::marker{color:#215292;font-weight:700}
.gr-check{display:grid;grid-template-columns:40px minmax(0,1fr);align-items:center;gap:10px;width:100%;padding:9px 14px 9px 10px;border-radius:16px;background:#FDD9CB;font-size:14.5px;line-height:1.55}
.gr-check img{display:block;width:40px;height:auto}
.gr-care{width:100%;padding:12px 15px;border-radius:16px;background:#F5EFE3;font-size:15px}
.gr-links{display:flex;flex-wrap:wrap;gap:8px}
.gr-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:6px 15px;border:2px solid #215292;border-radius:13px;background:#fff;color:#215292 !important;font-size:15px;font-weight:700;line-height:1.3;text-decoration:none}
.gr-btn:hover{background:#EFF6FC}
.gr-btn.fill{background:#215292;color:#fff !important}
.gr-btn.fill:hover{background:#1A4379}
.gr-next{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding-top:3px}
.gr-next button{min-height:44px;padding:6px 14px;border:0;border-radius:18px 18px 5px 18px;background:#E3EFFA;color:#163B63;font-size:15px;font-weight:650}
.gr-next button:hover{background:#CAE3F6}
/* 내 정보로 달라진 답인지, 모두에게 같은 안내인지 */
.gr-for{margin-bottom:-4px;font-size:13px;font-weight:700;color:#215292}
.gr-for.all{color:#3B516A}
.gr-made{font-size:13.5px;color:#3B516A}
/* 답이 틀렸다고 알리는 단추. 눈에 띄지 않게 두되 누르기는 쉽게 */
.gr-flag{min-height:44px;margin:-8px 0 -6px;padding:0 4px;border:0;background:none;font-size:14px;color:#3B516A;text-decoration:underline;text-decoration-color:#9CCBE3;text-underline-offset:4px}
.gr-flag:hover{color:#215292;text-decoration-color:currentColor}
.gr-wrong{display:grid;gap:8px;width:100%;padding:11px 14px;border:1.5px solid #9CCBE3;border-radius:16px;background:#fff}
.gr-wrong>p:first-child{font-size:15px;font-weight:700}
.gr-wrong>div{display:flex;flex-wrap:wrap;gap:8px}
.gr-wrong>div>button:not(.gr-flag){min-height:44px;padding:6px 13px;border:2px solid #215292;border-radius:13px;background:#fff;color:#215292;font-size:15px;font-weight:700}
.gr-wrong>div>button:not(.gr-flag):hover{background:#EFF6FC}
.gr-wrong>div>.gr-flag{margin:0}
.gr-wrong button:disabled{opacity:.6;cursor:default}
.gr-more{width:100%;border:1.5px solid #9CCBE3;border-radius:16px;background:#fff}
.gr-more summary{min-height:44px;padding:10px 15px;font-size:15px;font-weight:700;cursor:pointer}
.gr-more section{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:12px 15px;border-top:1px solid #D6E6F2;font-size:15px}
.gr-more h3{margin:0;font-size:15px;font-weight:750;line-height:1.4}
html body .gr-panel .wiki-text{font-size:15px}
html body .gr-panel .gr-found .wiki-text{font-size:1em;line-height:inherit}
.gr-found th{white-space:nowrap}
html body .gr-panel .wiki-text :is(ul,ol){padding-left:20px;list-style:revert}
/* 적는 칸 */
.gr-form{border-radius:0 0 19px 19px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:11px 12px calc(11px + env(safe-area-inset-bottom,0px));border-top:1.5px solid #D6E6F2;background:#fff}
.gr-form input{width:100%;min-height:46px;padding:0 14px;border:2px solid #9CCBE3;border-radius:14px;background:#fff;font-size:16px}
.gr-form input::placeholder{color:#5A6E85;opacity:1}
.gr-form input:focus{outline:none;border-color:#215292}
.gr-form button{min-height:46px;padding:0 17px;border:0;border-radius:14px;background:#215292;color:#fff;font-weight:700}
.gr-form button:hover{background:#1A4379}
.gr-form button:disabled{background:#C9D5E2;color:#3B516A;cursor:default}
.gr-form p{grid-column:1/-1;font-size:13px;color:#3B516A}
.gr-form p button{min-height:0;padding:4px 2px;border:0;border-radius:6px;background:none;color:#215292;font-size:13px;font-weight:650;text-decoration:underline;text-underline-offset:3px}
.gr-form p button:hover{background:none;text-decoration-thickness:2px}
@media (max-width:599px){
  /* 글자판이 올라오면 --gr-gap과 --gr-h가 바뀐다(chat-panel.tsx) */
  .gr-panel{--gr-up:14px;--gr-w:70px;inset:auto 0 var(--gr-gap,0px) 0;width:100%;height:calc(var(--gr-h,100dvh) - 12px - var(--gr-up))}
  .gr-box{border-width:0;border-radius:22px 22px 0 0;box-shadow:none}
  .gr-head{border-radius:22px 22px 0 0;padding-left:calc(var(--gr-w) + 18px)}
  .gr-form{border-radius:0}
  /* 글자를 적는 동안에는 대화가 보이게 머리말을 줄인다 */
  .gr-panel[data-typing]{--gr-up:0px}
  .gr-panel[data-typing] :is(.gr-me,.gr-head p){display:none}
  .gr-panel[data-typing] .gr-head{padding:5px 8px 5px 18px}
}
@media (prefers-reduced-motion:reduce){.gr-me,.gr-me.hop,.gr-me.sway,.gr-turn,.gr-a,.gr-wait i{animation:none}}
`;
