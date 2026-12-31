import { BAG_MOVE, BAG_WAIT } from "../lib/zipper.ts";

/**
 * 대학생zip(첫 화면 `/`, 내 대학생활 `/my`)의 스타일. 두 화면이 뜰 때만 <style>로 넣는다.
 * 장학닷컴 전역 스타일(site-css.ts)과 겹치지 않게 모든 규칙을 .zip 안에 두고, 클래스는 z- 로 시작한다.
 */
export const ZIP_CSS = `
html body .zip,html body .zip *{font-family:"Wanted Sans Variable",Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif !important;font-synthesis:weight}
/* 색 조합: 여기만 바꾸면 두 화면의 색이 함께 바뀐다(로고 그림은 public/zip/logo.webp)
   fabric 천, tape 지퍼 옆 띠, seam 바느질, lining 안감, teeth 지퍼 이빨, page 내 대학생활 바탕, mist 연한 칸
   orange: 안감, 조건이 다 맞는 장학금, 급한 날짜 / sage: 학점·과목·학사 일정 / navy: 글자, 주요 버튼, 고른 항목 */
.zip{
  --navy:#193C61; --deep:#102A46; --orange:#F2A136; --cream:#F5EDD9; --sage:#A9C2B2; --sage-soft:#DDE9E1;
  --mist:#F5EEDF; --fabric:#F3E8D2; --tape:#FBF4E4; --seam:#C2A876; --lining:#F2A136; --lining-shade:#B9690F; --teeth:#193C61; --page:#FBF8F0; --line:#E4D8BF; --ink:#142B45; --soft:#4A5F76;
  --pad:clamp(20px,4.4vw,72px);
}
.zip *{box-sizing:border-box;margin:0}
.zip{font-family:"Wanted Sans Variable","Wanted Sans",Pretendard,"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:var(--ink);background:#fff;font-size:18px;line-height:1.6;word-break:keep-all;overflow-wrap:break-word}
.zip img,.zip svg{display:block;max-width:100%}
.zip a{color:inherit}
.zip button,.zip select{font:inherit;color:inherit}
.zip button{cursor:pointer}
.zip h1,.zip h2{font-weight:800;line-height:1.16;letter-spacing:-.025em;text-wrap:balance}
.zip h2{font-size:clamp(34px,4.4vw,64px)}
.zip em,.zip i{font-style:normal}
.zip fieldset{border:0;padding:0;min-width:0}
.zip legend{padding:0}
.zip .z-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.zip :focus-visible{outline:3px solid #2F7FD1;outline-offset:3px;border-radius:8px}
.zip .z-skip{position:absolute;left:16px;top:-100px;z-index:20;background:#fff;padding:12px 18px;border-radius:10px;font-weight:700}
.zip .z-skip:focus{top:12px}
.zip .z-btn{display:inline-flex;align-items:center;justify-content:center;min-height:60px;padding:0 34px;border:0;border-radius:16px;font-size:20px;font-weight:750;text-decoration:none;white-space:nowrap;transition:background-color .15s,transform .15s}
.zip .z-btn:active{transform:translateY(2px)}
.zip .z-btn.z-o{background:var(--orange);color:var(--deep)}
.zip .z-btn.z-o:hover{background:#FFBA5E}
.zip .z-btn.z-n{background:var(--navy);color:#fff}
.zip .z-btn.z-n:hover{background:#235081}
.zip .z-stick{width:clamp(120px,11.4vw,164px);height:auto;margin-bottom:22px}
.zip .z-src{font-weight:650;text-underline-offset:4px;text-decoration-thickness:1px;display:inline-flex;align-items:center;min-height:44px;white-space:nowrap}
.zip .z-src:hover{text-decoration-thickness:2px}
.zip section{scroll-margin-top:0}
/* 고르기 단추 묶음 */
.zip .z-seg{display:flex;gap:6px}
.zip .z-seg label{position:relative;flex:1}
.zip .z-seg input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.zip .z-seg span,.zip .z-seg button{display:flex;align-items:center;justify-content:center;min-height:50px;padding:0 14px;border:0;border-radius:12px;background:#fff;font-weight:700;white-space:nowrap;transition:background-color .15s}
.zip .z-seg input:checked+span,.zip .z-seg button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-seg input:focus-visible+span{outline:3px solid #2F7FD1;outline-offset:2px}
.zip .z-chips{display:flex;flex-wrap:wrap;gap:8px}
.zip .z-chips button{border:0;min-height:48px;padding:0 18px;border-radius:12px;background:#fff;font-weight:700;transition:background-color .15s}
.zip input[type=range]{-webkit-appearance:none;appearance:none;background:none;width:100%;height:44px;margin:0;cursor:grab}
.zip input[type=range]:active{cursor:grabbing}
/* 1. 첫 화면: 여기서 바로 입력하고, 지퍼가 열리면 결과가 나온다 */
.zip .z-open{position:relative;background:var(--orange)}
.zip .z-stage{position:sticky;top:0;z-index:3;height:100vh;height:100svh;min-height:560px;overflow:hidden;pointer-events:none}
.zip .z-stage .z-zip{position:absolute;inset:0;width:100%;height:100%;z-index:2}
.zip .z-obj{position:absolute;left:0;top:0;z-index:1;will-change:transform;color:var(--deep);text-decoration:none;pointer-events:auto}
.zip .z-obj img,.zip .z-set img,.zip .z-stick{filter:drop-shadow(0 3px 0 rgba(16,42,70,.2))}
.zip .z-obj img{width:100%;height:auto}
.zip .z-obj span{position:absolute;left:50%;bottom:100%;translate:-50% 0;margin-bottom:6px;font-size:clamp(16px,1.6vw,24px);font-weight:800;letter-spacing:-.02em;white-space:nowrap;line-height:1.3}
.zip .z-obj:hover span{text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:5px}
.zip .z-moving .z-obj{pointer-events:none}
.zip .z-moving .z-obj span{visibility:hidden}
.zip.z-flying .z-set img{visibility:hidden}
.zip .z-top{position:absolute;z-index:4;inset:0 0 auto;padding:22px var(--pad);display:flex;align-items:center;justify-content:space-between;color:#fff;pointer-events:auto}
.zip .z-top img{width:clamp(138px,12.5vw,178px);height:auto}
.zip .z-top nav{display:flex;gap:clamp(16px,2.2vw,34px)}
.zip .z-top nav a{text-decoration:none;font-size:17px;font-weight:600;min-height:44px;display:flex;align-items:center;white-space:nowrap}
.zip .z-top nav a:hover{text-decoration:underline;text-underline-offset:6px}
.zip .z-say{position:absolute;z-index:3;left:var(--pad);top:clamp(88px,11.4svh,124px);color:#fff;will-change:transform;pointer-events:auto}
.zip .z-say h1,.zip .z-say .z-big{font-size:min(6.8vw,10.8svh,108px);line-height:1.1;letter-spacing:-.035em}
.zip .z-say h1 span,.zip .z-say .z-big span{display:block;white-space:nowrap}
.zip .z-start{display:flex;align-items:center;gap:22px;margin-top:clamp(18px,3svh,30px)}
.zip .z-start .z-btn{min-height:68px;padding:0 46px;font-size:23px}
.zip .z-start p{font-size:19px;font-weight:600}
.zip .z-foot{position:absolute;z-index:3;right:var(--pad);bottom:3svh;font-size:19px;font-weight:600}
.zip .z-tug{position:absolute;z-index:3;left:calc(10% + 74px);top:calc(72.5% + 62px);font-size:21px;font-weight:650;color:var(--deep)}
.zip .z-pull{position:absolute;z-index:5;left:0;top:0;width:96px;height:150px;margin:-34px 0 0 -48px;border:0;background:none;padding:0;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;will-change:transform}
.zip button.z-pull{pointer-events:auto}
.zip .z-pull:active{cursor:grabbing}
.zip .z-pull svg{width:100%;height:100%;overflow:visible}
.zip .z-pull .z-tab{transform-origin:48px 42px}
/* 2. 예시 학생 한 명. 문장 속 전공과 학년만 바꾼다 */
.zip .z-me{position:relative;margin-top:-6svh;color:var(--deep);padding:clamp(60px,12svh,130px) var(--pad) clamp(80px,9vw,140px)}
.zip .z-me>*{max-width:1300px;margin-left:auto;margin-right:auto}
.zip .z-me h2{font-size:clamp(32px,4.9vw,74px);line-height:1.3}
.zip .z-me h2 span{display:block}
.zip .z-me select{appearance:none;width:auto;max-width:100%;field-sizing:content;font:inherit;letter-spacing:inherit;line-height:1.15;border:0;border-bottom:.075em solid var(--deep);border-radius:0;padding:0 .62em .02em 0;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M4 7l6 6 6-6' fill='none' stroke='%23102A46' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right .08em top 58%/.44em;cursor:pointer}
.zip .z-me select:hover{border-bottom-color:#fff}
.zip .z-me option{font-size:18px;font-weight:600}
.zip .z-note{margin-top:clamp(30px,4vw,54px);font-weight:600}
.zip .z-set{display:grid}
.zip .z-set a{text-decoration:none}
.zip .z-set img{object-fit:contain}
.zip .z-set em{display:block;font-size:18px;font-weight:700;line-height:1.3}
.zip .z-set strong{display:block;font-weight:850;letter-spacing:-.035em;line-height:1.14;white-space:nowrap}
.zip .z-set i{display:block;font-size:17px;font-weight:550;line-height:1.4}
.zip .z-set a:hover strong{text-decoration:underline;text-decoration-thickness:4px;text-underline-offset:6px}
.zip .z-board{grid-template-columns:repeat(5,minmax(0,1fr));gap:clamp(14px,1.8vw,28px);margin-top:clamp(34px,4.4vw,64px)}
.zip .z-board img{width:100%;height:clamp(104px,12vw,168px);object-position:left bottom;margin-bottom:20px}
.zip .z-board strong{font-size:clamp(25px,2.75vw,41px);margin:2px 0 6px}
/* 3. 남은 학점과 필수과목 */
.zip .z-credits{padding:clamp(84px,9vw,140px) 0 clamp(80px,9vw,140px);overflow:hidden}
.zip .z-credits>.z-stick{margin:0 auto 18px}
.zip .z-credits h2{text-align:center;font-size:clamp(38px,6.4vw,96px);padding:0 var(--pad)}
.zip .z-credits h2 b{font-weight:inherit;white-space:nowrap}
.zip .z-plan{max-width:1300px;margin:34px auto 0;padding:0 var(--pad);box-sizing:content-box}
.zip .z-ph{display:flex;justify-content:space-between;align-items:center;gap:20px 40px;flex-wrap:wrap}
.zip .z-ph .z-stick{margin:0;width:128px}
.zip .z-pt{flex:1 1 300px}
.zip .z-ph h3{font-size:clamp(26px,2.7vw,38px);font-weight:800;letter-spacing:-.025em;line-height:1.2}
.zip .z-ph p{font-size:19px;font-weight:600;margin-top:4px}
.zip .z-load .z-seg span{background:var(--mist)}
.zip .z-terms{list-style:none;padding:0;margin-top:40px;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:clamp(10px,1.8vw,28px);align-items:end}
.zip .z-terms li b{display:block;margin-top:14px;font-size:18px;line-height:1.3}
.zip .z-terms li small{font-size:16px;color:var(--soft)}
.zip .z-pile{display:flex;flex-direction:column}
.zip .z-pile span{height:calc(var(--c)*17px);min-height:42px;margin-top:-3px;border:3px solid var(--deep);border-radius:9px;background:var(--mist);display:flex;align-items:flex-start;padding:11px 14px 0;font-size:16px;font-weight:650;line-height:1.3;white-space:nowrap;overflow:hidden;animation:z-fall .38s cubic-bezier(.2,.8,.2,1) var(--d) backwards}
.zip .z-many .z-pile span{white-space:normal;overflow-wrap:anywhere;padding:5px 9px 0;font-size:15px;line-height:1.25}
.zip .z-pile span.z-r{background:var(--sage);font-weight:800}
@keyframes z-fall{from{transform:translateY(-46px);opacity:0}}
/* 4. 장학금 (장학닷컴) */
.zip .z-find{background:var(--mist);padding:clamp(72px,8vw,130px) var(--pad)}
.zip .z-find .z-in{max-width:1300px;margin:auto;display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:clamp(36px,6vw,96px);align-items:center}
.zip .z-jang{gap:10px}
.zip .z-jang img{width:116px;height:auto}
.zip .z-find h2{font-size:clamp(32px,3.7vw,54px)}
.zip .z-find .z-why{font-size:19px;font-weight:550;max-width:27em;margin-top:22px;text-wrap:pretty}
.zip .z-find .z-act{display:flex;flex-wrap:wrap;gap:8px 28px;align-items:center;margin-top:18px}
/* 5. 인턴·취업 */
.zip .z-jobs{background:var(--navy);color:#fff;padding:clamp(84px,9vw,140px) var(--pad)}
.zip .z-jobs .z-in{max-width:1300px;margin:auto;display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:clamp(40px,6vw,96px);align-items:start}
.zip .z-jl h2{font-size:clamp(32px,3.7vw,54px)}
.zip .z-jl .z-q{font-weight:650;margin:30px 0 12px}
.zip .z-jobs .z-chips button{background:#2B557F;color:#fff}
.zip .z-jobs .z-chips button:hover{background:#376690}
.zip .z-jobs .z-chips button[aria-pressed=true]{background:var(--cream);color:var(--deep)}
.zip .z-tip{font-size:22px;font-weight:750;line-height:1.4;margin-top:30px;min-height:2.8em;color:var(--cream)}
.zip .z-list{list-style:none;padding:0;display:grid;gap:10px}
.zip .z-list li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:center;background:#23496F;border-radius:20px;padding:22px 26px}
.zip .z-list li.z-fit{background:var(--cream);color:var(--deep)}
.zip .z-list strong{display:block;font-size:clamp(22px,2vw,28px);font-weight:800;letter-spacing:-.02em;line-height:1.25}
.zip .z-list b{font-size:18px;font-weight:750;white-space:nowrap}
.zip .z-need{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:6px;font-size:16px;font-weight:600}
.zip .z-need i{color:#C9D8E6}
.zip .z-need i.z-y{color:#BFE0CC;font-weight:750}
.zip .z-fit .z-need i.z-y{color:var(--deep)}
.zip .z-ex{font-size:16px;margin-top:16px;color:#C9D8E6}
/* 6. 일정 */
.zip .z-days{background:#fff;padding:clamp(84px,9vw,140px) var(--pad)}
.zip .z-days .z-in{max-width:1300px;margin:auto;display:grid;grid-template-columns:minmax(0,7fr) minmax(0,6fr);gap:clamp(40px,6vw,96px);align-items:center}
.zip .z-desk{position:relative;background:var(--cream);border:4px solid var(--deep);border-radius:24px;padding:54px 26px 26px;box-shadow:0 0 0 9px #fff,0 0 0 11px var(--line)}
.zip .z-rings{position:absolute;left:0;right:0;top:-26px;display:flex;justify-content:space-evenly}
.zip .z-rings i{width:18px;height:46px;border:4px solid var(--deep);border-radius:10px;background:linear-gradient(var(--cream) 0 0) center/4px 100% no-repeat,#fff}
.zip .z-months{margin-bottom:18px}
.zip .z-months button{flex:1}
.zip .z-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;text-align:center;min-height:392px;align-content:start;font-variant-numeric:tabular-nums}
.zip .z-grid em{font-size:16px;font-weight:700;padding:4px 0}
.zip .z-grid span{height:50px;display:flex;align-items:center;justify-content:center;border-radius:12px;font-weight:650;font-size:18px}
.zip .z-grid .z-h{background:var(--sage)}
.zip .z-grid .z-m{background:var(--orange);font-weight:850}
.zip .z-grid .z-now{box-shadow:inset 0 0 0 3px var(--deep)}
.zip .z-days ul{list-style:none;padding:0;margin:30px 0 14px;min-height:400px}
.zip .z-days li{display:grid;grid-template-columns:76px minmax(0,1fr) auto;gap:18px;align-items:center;padding:9px 0}
.zip .z-days time{height:52px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:850;font-size:21px;letter-spacing:-.02em;white-space:nowrap;color:var(--deep)}
.zip .z-days li.z-m time{background:var(--orange)}
.zip .z-days li.z-h time{background:var(--sage)}
.zip .z-days li strong{display:block;font-size:20px;font-weight:750;line-height:1.3}
.zip .z-days li em{font-size:16px;color:var(--soft)}
/* 7. 받지 않는 것 */
.zip .z-no{background:var(--mist);padding:clamp(90px,11vw,170px) var(--pad)}
.zip .z-no .z-in{max-width:1300px;margin:auto}
.zip .z-no h2{font-size:clamp(36px,6vw,90px)}
.zip .z-no p{text-wrap:balance;font-size:21px;max-width:33em;margin-top:26px;color:var(--soft)}
/* 8. 질문 하나씩. 답할 때마다 오른쪽 그림이 하나씩 붙는다 */
.zip .z-last{position:relative;margin-top:-6svh;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;color:var(--deep)}
.zip .z-ask{overflow-x:clip;flex:1;width:100%;max-width:calc(1300px + 2*var(--pad));margin:auto;padding:clamp(36px,6svh,72px) var(--pad);display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:clamp(40px,6vw,96px);align-items:center}
.zip .z-qbox{min-height:min(560px,70svh);display:flex;flex-direction:column}
.zip .z-prog{display:flex;align-items:center;gap:16px;min-height:44px;font-weight:700}
.zip .z-back{border:0;background:none;padding:0;min-height:44px;font-weight:700;text-decoration:underline;text-underline-offset:5px;text-decoration-thickness:2px}
.zip .z-ask h2{font-size:clamp(34px,4.6vw,66px);margin-top:6px;outline:0}
.zip .z-ask h2 span{display:inline-block}
.zip .z-done h2{font-size:clamp(32px,3.9vw,56px)}
.zip .z-after{margin-top:14px;font-weight:600}
.zip .z-hint{font-size:19px;font-weight:600;min-height:1.6em;margin-top:10px}
.zip .z-opts{display:grid;gap:10px;margin-top:20px}
.zip .z-two{grid-template-columns:1fr 1fr}
.zip .z-three{grid-template-columns:repeat(3,minmax(0,1fr))}
.zip .z-opt{border:0;border-radius:18px;min-height:78px;padding:0 24px;background:#fff;font-size:22px;font-weight:750;text-align:left;white-space:nowrap;transition:background-color .12s,color .12s,transform .12s}
.zip .z-three .z-opt{font-size:20px;padding:0 18px}
.zip .z-opt:hover{background:var(--cream)}
.zip .z-opt:active{transform:scale(.98)}
.zip .z-opt[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-row{display:flex;flex-wrap:wrap;gap:8px 26px;align-items:center;margin-top:22px}
.zip .z-row .z-btn{min-width:168px;min-height:64px;border:0}
.zip .z-skipq{border:0;background:none;min-height:48px;padding:0;font-size:19px;font-weight:700;text-decoration:underline;text-underline-offset:5px;text-decoration-thickness:2px}
.zip .z-count{display:flex;align-items:center;gap:14px;margin-top:20px}
.zip .z-count button{width:78px;height:78px;border:0;border-radius:18px;background:#fff;font-size:38px;font-weight:600;line-height:1}
.zip .z-count button:hover{background:var(--cream)}
.zip .z-count label{display:flex;align-items:baseline;gap:8px;background:#fff;border-radius:18px;height:78px;padding:0 24px;font-size:22px;font-weight:700;line-height:78px}
.zip .z-count input{width:2.1em;border:0;background:none;font:inherit;font-size:44px;font-weight:850;letter-spacing:-.03em;color:inherit;text-align:right;padding:0;outline:0}
.zip .z-count label:focus-within{box-shadow:0 0 0 4px var(--navy)}
.zip .z-sofar{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:auto;padding-top:26px}
.zip .z-done .z-sofar{margin-top:0;padding-top:20px}
.zip .z-qbox.z-done{min-height:0}
.zip .z-sofar button{border:0;background:none;padding:0;min-height:44px;font-weight:700;border-bottom:3px solid transparent}
.zip .z-sofar button:hover{border-bottom-color:var(--deep)}
.zip .z-sofar button:before{content:"";display:inline-block;width:.42em;height:.78em;margin:0 .5em 0 .1em;border:solid currentColor;border-width:0 3px 3px 0;transform:rotate(42deg) translate(-1px,-2px)}
.zip .z-mine{gap:clamp(8px,1.5svh,18px)}
.zip .z-mine a{display:grid;grid-template-columns:104px minmax(0,1fr);gap:24px;align-items:center;min-height:clamp(84px,11.4svh,112px)}
.zip .z-mine img{width:104px;height:clamp(72px,10svh,96px)}
.zip .z-mine strong{font-size:clamp(28px,2.7vw,40px)}
.zip .z-mine .z-lock{pointer-events:none}
.zip .z-lock img{filter:brightness(0);opacity:.2}
.zip .z-mine:not(.z-done) a{pointer-events:none}
.zip footer{background:var(--fabric);color:var(--deep);padding:16px var(--pad);display:flex;flex-wrap:wrap;gap:4px 32px;align-items:center;justify-content:space-between;font-size:16px}
.zip footer img{width:128px;height:auto}
.zip footer nav{display:flex;flex-wrap:wrap;gap:0 24px}
.zip footer a{text-decoration:none;min-height:44px;display:flex;align-items:center}
.zip footer a:hover{text-decoration:underline;text-underline-offset:5px}
@media (max-width:1080px){
.zip .z-days .z-in,.zip .z-jobs .z-in{grid-template-columns:minmax(0,1fr)}
.zip .z-days ul{min-height:0}
.zip .z-desk{max-width:620px;width:100%;margin-top:26px}
}
@media (max-width:820px){
.zip{font-size:17px}
.zip .z-top{padding-top:16px}
.zip .z-top nav a:not(:last-child){display:none}
.zip .z-say{top:clamp(78px,10.6svh,100px);right:var(--pad)}
.zip .z-say h1,.zip .z-say .z-big{font-size:min(10.8vw,6.6svh)}
.zip .z-start{display:grid;gap:10px;margin-top:20px}
.zip .z-start .z-btn{min-height:62px;font-size:21px}
.zip .z-start p{font-size:17px}
.zip .z-obj span{font-size:16px;margin-bottom:3px}
.zip .z-me{padding-top:70px}
.zip .z-me h2{font-size:min(8.6vw,44px)}
.zip .z-board{grid-template-columns:minmax(0,1fr);gap:16px}
.zip .z-board a{display:grid;grid-template-columns:88px minmax(0,1fr);gap:20px;align-items:center}
.zip .z-board img{height:80px;margin:0;object-position:center}
.zip .z-board strong{font-size:33px;margin:0}
.zip .z-find .z-in{grid-template-columns:minmax(0,1fr)}
.zip .z-ph .z-stick{width:104px}
.zip .z-ph p{font-size:18px}
.zip .z-load{width:100%}
.zip .z-terms{grid-template-columns:minmax(0,1fr);gap:26px}
.zip .z-terms li{display:grid;grid-template-columns:auto 1fr;align-items:baseline;gap:0 10px}
.zip .z-terms li b{margin:0 0 10px;order:-2}
.zip .z-terms li small{order:-1}
.zip .z-pile{grid-column:1/-1;flex-direction:row;flex-wrap:wrap;gap:6px}
.zip .z-pile span,.zip .z-pile span:nth-child(n){height:44px;margin:0;padding:8px 13px 0}
.zip .z-list li{padding:18px 20px;gap:10px}
.zip .z-list b{font-size:16px}
.zip .z-days li{grid-template-columns:64px minmax(0,1fr);gap:4px 14px}
.zip .z-days li .z-src{grid-column:2;justify-self:start}
.zip .z-desk{padding:46px 14px 18px}
.zip .z-grid{gap:3px;min-height:340px}
.zip .z-grid span{height:44px;font-size:17px}
.zip .z-no p{font-size:18px}
/* 질문 화면: 그림 다섯 개가 위에서 진행 표시가 된다 */
.zip .z-ask{grid-template-columns:minmax(0,1fr);gap:20px;align-content:start;padding-top:34px;padding-bottom:26px}
.zip .z-mine:not(.z-done){order:-1;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}
.zip .z-mine:not(.z-done) a{display:block;min-height:0;text-align:center}
.zip .z-mine:not(.z-done) img{width:100%;height:50px}
.zip .z-mine:not(.z-done) em{font-size:14px;margin-top:6px;white-space:nowrap;letter-spacing:-.03em}
.zip .z-mine:not(.z-done) strong{font-size:15px;min-height:1.2em;letter-spacing:-.04em}
.zip .z-mine:not(.z-done) i{display:none}
.zip .z-qbox{min-height:min(500px,62svh)}
.zip .z-ask h2{font-size:min(8.8vw,40px)}
.zip .z-done h2{font-size:min(7.6vw,36px)}
.zip .z-hint{font-size:17px}
.zip .z-opt{min-height:66px;font-size:20px;padding:0 18px}
.zip .z-three{grid-template-columns:1fr 1fr}
.zip .z-three .z-opt{font-size:18px;padding:0 16px}
.zip .z-count{gap:8px}
.zip .z-count button{width:66px;height:70px;flex:none}
.zip .z-count label{flex:1;justify-content:center;height:70px;line-height:70px;padding:0 10px}
.zip .z-row .z-btn{width:100%;border:0}
.zip .z-mine.z-done a{grid-template-columns:88px minmax(0,1fr);gap:18px;min-height:84px}
.zip .z-mine.z-done img{width:88px}
.zip footer{padding-top:20px;padding-bottom:20px}
}
@media (max-width:360px){
.zip .z-board strong{font-size:27px}
.zip .z-mine:not(.z-done) em{font-size:13px;letter-spacing:-.05em}
.zip .z-mine:not(.z-done) strong{font-size:13px}
.zip .z-three .z-opt{font-size:16px;padding:0 12px}
.zip .z-seg span{padding:0 8px}
}
@media (prefers-reduced-motion:reduce){
.zip *,.zip *:before,.zip *:after{transition:none!important;animation:none!important}
}
/* 내 대학생활. 색과 단추는 style.css 를 같이 쓴다 */
.zip.z-mypage{background:var(--page);min-height:100vh}
.zip.z-mypage h3{font-size:21px;font-weight:800;letter-spacing:-.015em;line-height:1.35}
.zip .z-wrap,.zip .z-bar,.zip .z-now,.zip .z-work,.zip .z-own{max-width:calc(1300px + 2*var(--pad));margin:auto;padding-left:var(--pad);padding-right:var(--pad)}
/* 머리: 지금 할 일 하나 */
.zip .z-head{background:linear-gradient(var(--fabric),var(--fabric)) 0 0/100% calc(100% - 110px) no-repeat;color:var(--deep)}
.zip .z-bar{display:flex;align-items:center;gap:30px;min-height:84px}
.zip .z-bar img{width:clamp(128px,11vw,158px);height:auto}
.zip .z-whoami{margin-left:auto;display:flex;gap:18px}
html body .zip .z-whoami+.tmenu{margin-left:0}
.zip .z-whoami select{appearance:none;width:auto;field-sizing:content;font-weight:700;font-size:18px;min-height:44px;border:0;border-bottom:2px solid #7FA0BF;border-radius:0;padding:0 24px 0 0;color:#fff;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M4 7l6 6 6-6' fill='none' stroke='%23fff' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 2px center/14px;cursor:pointer}
.zip .z-whoami select:hover{border-color:#fff}
.zip .z-whoami option{color:var(--ink)}
.zip .z-now{display:flex;justify-content:space-between;align-items:center;gap:40px;padding-top:14px;padding-bottom:26px;min-height:262px}
.zip .z-now h1{font-size:clamp(34px,4.7vw,66px);line-height:1.14;outline:0}
.zip .z-when{font-size:clamp(19px,1.7vw,24px);font-weight:650;margin-top:12px}
.zip .z-acts{display:flex;flex-wrap:wrap;align-items:center;gap:10px 26px;margin-top:24px}
.zip .z-did{min-height:60px;border:0;border-radius:16px;padding:0 28px;background:#2B557F;color:#fff;font-size:20px;font-weight:750;transition:background-color .15s}
.zip .z-did:hover{background:#376690}
.zip .z-nowimg{width:clamp(150px,17vw,236px);height:auto;max-height:230px;object-fit:contain;filter:drop-shadow(0 4px 0 rgba(0,0,0,.28))}
.zip .z-grad{position:relative;height:158px;overflow:hidden}
.zip .z-grad svg{position:absolute;inset:0;width:100%;height:100%}
.zip .z-grad a{position:absolute;inset:0}
.zip .z-grad span{position:absolute;left:0;top:0;font-weight:750;white-space:nowrap;color:var(--ink);line-height:1.3}
.zip .z-gr.z-in{font-size:26px;font-weight:850;letter-spacing:-.02em;color:var(--deep)}
/* 다른 내용을 볼 때는 한 줄로 줄인다 */
.zip .z-min .z-now{min-height:0;padding-top:6px;padding-bottom:22px}
.zip .z-min .z-now>div{display:flex;flex-wrap:wrap;align-items:center;gap:10px 22px;width:100%}
.zip .z-min h1{font-size:26px}
.zip .z-min .z-when{margin:0;font-size:18px;font-weight:600}
.zip .z-min .z-acts{margin:0 0 0 auto}
.zip .z-min .z-nowimg{display:none}
.zip .z-min .z-acts .z-src{display:none}
.zip .z-min .z-btn,.zip .z-min .z-did{min-height:48px;font-size:17px;padding:0 20px;border-radius:13px}
/* 목록과 내용 */
.zip .z-work{display:grid;grid-template-columns:292px minmax(0,1fr);gap:clamp(22px,2.6vw,40px);align-items:start;padding-top:4px;padding-bottom:60px}
.zip .z-rail{display:grid;gap:4px;position:sticky;top:18px}
.zip .z-rail a{display:grid;grid-template-columns:66px minmax(0,1fr);gap:16px;align-items:center;min-height:82px;padding:8px 16px;border-radius:20px;text-decoration:none;transition:background-color .15s}
.zip .z-rail a:hover{background:var(--tape)}
.zip .z-rail a[aria-current]{background:#fff}
.zip .z-rail img{width:66px;height:58px;object-fit:contain;filter:drop-shadow(0 2px 0 rgba(16,42,70,.18))}
.zip .z-rail em{display:block;font-size:16px;font-weight:650;line-height:1.3;color:var(--soft)}
.zip .z-rail strong{display:block;font-size:23px;font-weight:850;letter-spacing:-.03em;line-height:1.25;white-space:nowrap}
.zip .z-pane{background:#fff;border-radius:30px;padding:clamp(24px,3vw,46px);min-height:560px;outline:0}
.zip .z-pane h2{font-size:clamp(28px,3vw,42px)}
.zip .z-pane h3{margin-top:34px}
.zip .z-pane .z-sub{margin:8px 0 0;padding:0;max-width:none;text-align:left;color:var(--soft);font-weight:550;text-wrap:pretty}
.zip .z-links{display:flex;flex-wrap:wrap;gap:0 26px;margin-top:26px}
/* 할 일 */
.zip .z-tasks{list-style:none;padding:0;margin-top:8px}
.zip .z-tasks li{display:grid;grid-template-columns:44px minmax(0,1fr) auto 128px;gap:0 18px;align-items:center;padding:12px 0}
.zip .z-tick{width:44px;height:44px;border:0;background:none;padding:0;display:grid;place-items:center;border-radius:50%}
.zip .z-tick:before{content:"";width:30px;height:30px;border-radius:10px;border:3px solid var(--navy);background:#fff;transition:background-color .15s}
.zip .z-tick:hover:before{background:var(--mist)}
.zip .z-tasks strong{display:block;font-size:21px;font-weight:750;line-height:1.35}
.zip .z-tasks em{display:block;font-size:17px;color:var(--soft);line-height:1.45}
.zip .z-tasks .z-cond{color:var(--ink);font-weight:650}
.zip .z-tasks b{font-size:18px;font-weight:800;white-space:nowrap}
.zip .z-tasks .z-g-soon b{color:var(--soft);font-weight:700}
.zip .z-tasks .z-hot b{background:var(--orange);color:var(--deep);padding:5px 13px;border-radius:10px}
.zip .z-tasks .z-src{justify-self:end;font-size:16px}
.zip .z-tasks .z-g-done strong{color:var(--soft);font-weight:650}
.zip details{margin-top:30px}
.zip summary{font-weight:750;min-height:44px;display:inline-flex;align-items:center;cursor:pointer;text-decoration:underline;text-underline-offset:5px;list-style:none}
.zip summary::-webkit-details-marker{display:none}
/* 남은 학점 */
.zip .z-set2{display:flex;flex-wrap:wrap;gap:0 56px}
.zip .z-pane .z-count{margin-top:12px}
.zip .z-pane .z-count button,.zip .z-pane .z-count label{background:var(--mist);height:66px;line-height:66px}
.zip .z-pane .z-count button{width:66px;line-height:1}
.zip .z-pane .z-count input{font-size:36px}
.zip .z-pane .z-count button:hover{background:var(--line)}
.zip .z-pane .z-seg{margin-top:12px}
.zip .z-pane .z-seg button{background:var(--mist);min-height:66px;padding:0 24px;border-radius:16px}
.zip .z-pane .z-seg button[aria-pressed=true]{background:var(--navy)}
.zip .z-pane .z-terms{margin-top:16px;gap:clamp(8px,1.2vw,18px)}
.zip .z-terms.z-rows{grid-template-columns:1fr 1fr;gap:26px 32px;align-items:start}
.zip .z-rows li{display:grid;grid-template-columns:auto 1fr;align-items:baseline;gap:0 10px}
.zip .z-rows li b{margin:0 0 10px;order:-2}
.zip .z-rows li small{order:-1}
.zip .z-rows .z-pile{grid-column:1/-1;flex-direction:row;flex-wrap:wrap;gap:6px}
.zip .z-rows .z-pile span,.zip .z-rows .z-pile span:nth-child(n){height:44px;margin:0;padding:8px 13px 0}
/* 필수과목 */
.zip .z-courses{list-style:none;padding:0;margin-top:14px;display:grid;grid-template-columns:1fr 1fr;gap:10px}
.zip .z-courses button{width:100%;display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:12px;align-items:center;text-align:left;min-height:74px;border:0;border-radius:16px;padding:10px 18px;background:var(--sage-soft);transition:background-color .15s}
.zip .z-courses button:hover{background:#CFDFD5}
.zip .z-courses button[aria-pressed=true]{background:var(--mist)}
.zip .z-courses button[aria-pressed=true]:hover{background:var(--line)}
.zip .z-courses strong{display:block;font-size:18px;font-weight:750;line-height:1.3}
.zip .z-courses em{font-size:15px;color:#3B4F66;white-space:nowrap}
.zip .z-course-meta{display:block;font-size:14px;color:var(--soft);margin-top:2px;font-weight:600}
.zip .z-check-box{display:grid;place-items:center;width:26px;height:26px;border-radius:8px;border:2.5px solid var(--navy);background:#fff;color:#fff;font-size:16px;font-weight:800;flex:none}
.zip button[aria-pressed=true]>.z-check-box{background:var(--navy);color:#fff}
.zip .z-year-select{margin-top:12px;width:240px;max-width:100%} .zip .z-year-select .dd-btn{min-height:66px;padding:0 18px;border-radius:16px;background:var(--mist);font-size:18px}
.zip .z-grad-card{margin-top:26px;background:var(--cream);border-radius:22px;padding:20px 22px;display:grid;gap:12px}
.zip.z-mypage .z-grad-card h3{margin:0;font-size:20px}
.zip .z-grad-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px 14px}
.zip .z-grad-basis{font-size:14px;font-weight:750;padding:4px 12px;border-radius:999px;background:#fff;color:var(--ink)}
.zip .z-grad-basis.z-ok{background:var(--navy);color:#fff}
.zip .z-grad-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin:0}
.zip .z-grad-stats>div{background:#fff;border-radius:14px;padding:12px 14px}
.zip .z-grad-stats dt{font-size:14px;font-weight:650;color:var(--soft)}
.zip .z-grad-stats dd{margin:4px 0 0;font-size:20px;font-weight:850;color:var(--deep)}
.zip .z-grad-detail{background:#fff;border-radius:14px;padding:12px 16px;font-size:15px;line-height:1.5}
.zip .z-grad-detail strong{display:block;font-size:15px;font-weight:800;color:var(--deep);margin-bottom:4px}
.zip .z-grad-detail p{margin:0}
.zip .z-ge{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:0 28px} .zip .z-ge li{display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-top:1px solid var(--line)} .zip .z-ge b{flex:none;font-weight:750}
.zip .z-grad-note{margin:0;font-size:14px;color:var(--soft);line-height:1.5;font-weight:600}
.zip .z-grad-notes{margin:0;padding-left:1.2em;display:grid;gap:4px;font-size:14px;color:var(--soft);line-height:1.5}
.zip .z-grad-checklist{list-style:none;padding:0;margin:0;display:grid;gap:8px}
.zip .z-grad-checklist button{width:100%;display:grid;grid-template-columns:28px minmax(0,1fr);gap:12px;align-items:start;text-align:left;padding:12px 16px;border:0;border-radius:14px;background:#fff;color:var(--ink);cursor:pointer}
.zip .z-grad-checklist button[aria-pressed=true]{background:var(--sage-soft)}
.zip .z-grad-checklist strong{display:block;font-size:17px;font-weight:750}
.zip .z-grad-checklist em{display:block;font-size:14px;color:var(--soft);line-height:1.45;margin-top:2px;font-style:normal}
.zip .z-grad-checklist .z-grad-hint{color:var(--deep);font-weight:750}
.zip .z-core-accredited{margin:0;padding:12px 16px;border-radius:14px;background:#FFEFCF;color:#4A2C05;font-size:16px;font-weight:650;line-height:1.5}
.zip .z-core-more{margin:0} .zip .z-core-more h4{margin:14px 0 8px;font-size:16px;font-weight:800}
.zip .z-pool-chips{display:flex;flex-wrap:wrap;gap:8px}
.zip .z-pool-chips button{min-height:44px;padding:6px 14px;border:0;border-radius:12px;background:#fff;color:var(--ink);font-size:15px;font-weight:700;cursor:pointer}
.zip .z-pool-chips button[aria-pressed=true]{background:var(--navy);color:#fff}
@media (max-width:820px){
  .zip .z-grad-card{padding:16px 16px;border-radius:18px}
  .zip .z-grad-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .zip .z-year-select{width:100%} .zip .z-year-select .dd-btn{min-height:58px}
}
/* 장학금 */
/* 인턴·취업 */
.zip .z-pane .z-chips{margin-top:12px}
.zip .z-pane .z-chips button{background:var(--mist)}
.zip .z-pane .z-chips button:hover{background:var(--line)}
.zip .z-pane .z-chips button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-jobs2{list-style:none;padding:0;margin-top:12px;display:grid;gap:8px}
.zip .z-jobs2 li{display:grid;grid-template-columns:minmax(0,1fr) auto 132px;gap:10px 22px;align-items:center;background:var(--mist);border-radius:18px;padding:16px 16px 16px 22px}
.zip .z-jobs2 .z-fit{background:var(--sage-soft)}
.zip .z-jobs2 strong{font-size:21px;font-weight:800;line-height:1.3;letter-spacing:-.015em}
.zip .z-jobs2 b{font-size:17px;font-weight:750;white-space:nowrap}
.zip .z-jobs2 .z-need{margin-top:3px}
.zip .z-jobs2 .z-need i{color:var(--soft)}
.zip .z-jobs2 .z-need i.z-y{color:var(--ink);font-weight:750}
.zip .z-jobs2 button{min-height:48px;border:0;border-radius:12px;background:#fff;font-weight:700;font-size:16px}
.zip .z-jobs2 button:hover{background:var(--tape)}
.zip .z-jobs2 button[aria-pressed=true]{background:var(--navy);color:#fff}
/* 마감일 */
.zip .z-cal{display:grid;grid-template-columns:minmax(0,6fr) minmax(0,6fr);gap:clamp(24px,2.6vw,40px);align-items:start;margin-top:52px}
.zip .z-pane .z-months button{background:#fff;min-height:48px;padding:0 10px;border-radius:12px;margin:0}
.zip .z-pane .z-months{margin-top:0}
.zip .z-cal .z-desk{margin:0 9px;padding:46px 16px 16px}
.zip .z-cal .z-grid{gap:4px;min-height:324px}
.zip .z-cal .z-grid span{height:42px;font-size:17px}
.zip .z-cal .z-days{padding:0;background:none}
.zip .z-cal .z-days ul{margin:0;min-height:0}
.zip .z-cal .z-days li{grid-template-columns:66px minmax(0,1fr);gap:0 14px;padding:7px 0}
.zip .z-cal .z-days li .z-src{grid-column:2;justify-self:start;min-height:34px;font-size:16px}
.zip .z-cal .z-days strong{font-size:18px}
/* 아래 */
.zip .z-own{background:none;color:var(--ink);padding-top:0;padding-bottom:40px;display:flex;flex-wrap:wrap;gap:4px 26px;align-items:center;justify-content:flex-start;font-size:17px;font-weight:600}
.zip .z-own div{display:flex;flex-wrap:wrap;gap:4px 18px;align-items:center}
.zip .z-own a{display:inline-flex;text-decoration:underline;text-underline-offset:5px;font-weight:750}
.zip .z-own button{border:0;background:none;padding:0;min-height:44px;font-weight:700;text-decoration:underline;text-underline-offset:5px}
.zip .z-toast{position:fixed;left:50%;bottom:28px;translate:-50% 24px;opacity:0;visibility:hidden;z-index:30;background:var(--deep);color:#fff;border-radius:16px;padding:8px 10px 8px 22px;min-height:60px;display:flex;align-items:center;gap:20px;font-weight:650;transition:opacity .18s,translate .18s,visibility .18s;width:max-content;max-width:calc(100vw - 32px)}
.zip .z-toast.z-on{opacity:1;visibility:visible;translate:-50% 0}
.zip .z-toast button{border:0;border-radius:10px;min-height:44px;padding:0 16px;background:var(--orange);color:var(--deep);font-weight:800;white-space:nowrap;margin-left:auto}
.zip .z-toast span{padding-right:12px;line-height:1.35}
@media (max-width:1180px){
.zip .z-cal,.zip .z-courses{grid-template-columns:minmax(0,1fr)}
.zip .z-cal .z-desk{max-width:520px}
.zip .z-work{grid-template-columns:232px minmax(0,1fr)}
.zip .z-rail a{grid-template-columns:52px minmax(0,1fr);padding:8px 12px;gap:12px}
.zip .z-rail img{width:52px;height:48px}
.zip .z-rail strong{font-size:19px}
}
@media (max-width:820px){
.zip .z-bar{min-height:64px;gap:12px;flex-wrap:wrap;row-gap:0;padding-top:8px}
.zip .z-bar>a:first-child{flex:1}
.zip .z-whoami{order:3;width:100%;margin:0;gap:14px}
.zip .z-whoami select{font-size:17px}
.zip .z-now{display:block;position:relative;min-height:0;padding-top:18px;padding-bottom:20px}
.zip .z-now h1{font-size:min(8.7vw,40px)}
.zip .z-when{margin-top:8px}
.zip .z-nowimg{display:none}
.zip .z-acts{gap:10px;margin-top:18px}
.zip .z-acts .z-btn{flex:1 1 150px;padding:0 14px;font-size:19px}
.zip .z-acts .z-did{flex:1 1 120px;padding:0 14px;font-size:19px}
.zip .z-acts .z-src{flex-basis:100%;justify-content:center}
.zip .z-head{background-size:100% calc(100% - 84px)}
.zip .z-grad{height:122px}
.zip .z-grad span{font-size:16px}
.zip .z-gr.z-in{font-size:17px}
.zip .z-min .z-now{padding-top:8px}
.zip .z-min h1{font-size:21px}
.zip .z-min .z-when{font-size:16px}
.zip .z-min .z-now>div{display:block}
.zip .z-min .z-acts{display:none}
.zip .z-work{display:block;padding-left:0;padding-right:0;padding-bottom:20px}
.zip .z-pane{border-radius:26px;min-height:420px;padding:26px var(--pad) 30px}
/* 엄지가 닿는 아래쪽에 목록을 둔다 */
.zip .z-rail{position:fixed;z-index:20;left:0;right:0;bottom:0;top:auto;grid-template-columns:repeat(6,minmax(0,1fr));gap:0;background:#fff;padding:6px 4px max(6px,env(safe-area-inset-bottom));box-shadow:0 -1px 0 var(--line)}
.zip .z-rail a{display:block;min-height:60px;padding:6px 0;text-align:center;border-radius:14px}
.zip .z-rail a[aria-current]{background:var(--mist)}
.zip .z-rail img{width:34px;height:30px;margin:0 auto 3px}
.zip .z-rail em{font-size:13px;font-weight:700;letter-spacing:-.04em;color:var(--ink);white-space:nowrap}
.zip .z-rail strong{display:none}
.zip .z-own{padding-bottom:110px}
.zip .z-toast{bottom:92px;width:calc(100vw - 32px)}
.zip .z-tasks li{grid-template-columns:44px minmax(0,1fr) auto;gap:0 10px;padding:14px 0;align-items:start}
.zip .z-tasks strong{font-size:19px;padding-top:7px}
.zip .z-tasks em{font-size:16px}
.zip .z-tasks b{font-size:16px;margin-top:8px}
.zip .z-tasks .z-hot b{padding:3px 9px;margin-top:6px}
.zip .z-tasks .z-src{grid-column:2;justify-self:start;min-height:38px}
.zip .z-tick{margin-left:-7px}
.zip .z-terms.z-rows{grid-template-columns:minmax(0,1fr)}
.zip .z-set2{display:grid;gap:0}
.zip .z-pane .z-seg button{flex:1;padding:0 6px;min-height:58px}
.zip .z-jobs2 li{grid-template-columns:minmax(0,1fr) auto;padding:16px}
.zip .z-jobs2 button{grid-column:1/-1}
.zip .z-courses button{min-height:66px;padding:0 14px;gap:12px}
.zip .z-courses strong{font-size:18px}
}

/* 사이트에 옮기면서 더한 것 */
.zip{position:relative;min-height:100vh;-webkit-text-size-adjust:100%}
.zip .z-say h1{white-space:pre-line}
.zip .z-open{overflow:clip}
/* 전공 검색 칸(DepartmentPicker) */
.zip .dd{display:block;margin-top:20px}
.zip .dd input,.zip .z-addform input{width:100%;min-height:72px;border:0;border-radius:18px;background:#fff;color:var(--ink);font-size:21px;font-weight:700;padding:0 22px}
.zip .dd input::placeholder,.zip .z-addform input::placeholder{color:#5F7187;font-weight:600}
.zip .dd-panel{background:#fff;border:0;border-radius:18px;padding:8px;box-shadow:0 10px 30px rgba(16,42,70,.22);color:var(--ink)}
.zip .dd-opt{padding:10px 14px;border-radius:12px}
.zip .dd-opt.hi{background:var(--mist)}
.zip .dd-opt.sel{background:var(--navy);color:#fff}
.zip .dd-sub{color:var(--soft);font-size:15px}
.zip .dd-opt.sel .dd-sub{color:#DCE6EF}
/* 고르는 칸(Dropdown). 목록은 전공 검색 칸과 같은 모양으로 뜬다 */
.zip .z-ddbox .dd{margin-top:0}
.zip .z-ddbox .dd-btn{border:2px solid transparent;color:var(--ink);font-weight:750}
.zip .z-ddbox .dd.open .dd-btn{border-color:var(--navy)} .zip .z-ddbox .dd-btn:focus-visible{outline:3px solid var(--deep);outline-offset:2px}
.zip .z-ddbox .dd-tri{color:var(--navy)}
.zip .z-ddbox .dd-panel{font-size:17px;font-weight:650;line-height:1.4} .zip .z-ddbox .dd-opt{display:flex;align-items:center;min-height:46px}
.zip .z-load .z-seg button{background:var(--mist)} .zip .z-load .z-seg button[aria-pressed=true]{background:var(--navy)}
/* 1~10구간처럼 짧은 답 */
.zip .z-five{grid-template-columns:repeat(5,minmax(0,1fr))}
.zip .z-five .z-opt{padding:0;text-align:center;font-size:20px;min-height:66px}
.zip .z-five .z-wide{grid-column:span 5;min-height:60px}
@media (min-width:821px){.zip .z-five .z-wide{grid-column:auto/span 5}}
/* 내 대학생활 */
.zip .z-mypane .z-sub a{font-weight:650}
.zip .z-addform{display:flex;gap:10px;margin-top:22px;max-width:640px}
.zip .z-addform input{background:var(--mist);min-height:60px;font-size:19px;flex:1;min-width:0}
.zip .z-addform button{min-height:60px;border:0}
.zip .z-own-courses{list-style:none;padding:0;margin-top:18px;display:grid;gap:8px;max-width:640px}
.zip .z-own-courses li{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:18px;align-items:center;background:var(--sage-soft);border-radius:16px;min-height:66px;padding:0 10px 0 20px}
.zip .z-own-courses strong{font-size:19px;font-weight:750;overflow-wrap:anywhere}
.zip .z-own-courses em{font-size:16px;color:#3B4F66;white-space:nowrap}
.zip .z-own-courses button{border:0;border-radius:12px;background:#fff;min-height:46px;padding:0 16px;font-weight:700;font-size:16px}
.zip .z-mini{list-style:none;padding:0;margin-top:12px;display:grid;gap:8px}
.zip .z-mini li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 18px;align-items:center;background:var(--mist);border-radius:16px;padding:14px 20px}
.zip .z-mini strong{font-size:19px;font-weight:750;line-height:1.35} .zip .z-mini em{display:block;font-size:16px;color:var(--soft);line-height:1.45} .zip .z-mini b{font-size:17px;font-weight:750;white-space:nowrap}
.zip .z-mini .z-have{background:var(--sage-soft)}
.zip .z-alert{max-width:calc(1300px + 2*var(--pad));margin:0 auto 14px;padding:0 var(--pad)}
.zip .z-alert div{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;background:#fff;border-radius:18px;padding:12px 20px;font-weight:650}
.zip .z-alert button{border:0;border-radius:12px;min-height:44px;padding:0 16px;background:var(--navy);color:#fff;font-weight:700} .zip .z-alert button+button{background:var(--mist);color:var(--ink)}
.zip .z-alert a{display:inline-flex;align-items:center;min-height:44px;color:var(--navy);font-weight:700;text-decoration:underline;text-underline-offset:4px}
.zip .z-first{min-height:100vh;background:var(--navy);color:#fff;padding:34px var(--pad);display:flex;flex-direction:column;gap:22px}
.zip .z-first img{width:170px;height:auto} .zip .z-first h1{font-size:clamp(34px,6vw,84px);margin-top:min(14vh,120px);outline:0;max-width:12em} .zip .z-first p{font-size:20px}
@media (max-width:820px){
  .zip .z-own-courses li{grid-template-columns:minmax(0,1fr) auto;gap:0 12px;padding:10px 10px 10px 16px} .zip .z-own-courses em{grid-row:2}
  .zip .z-own-courses button{grid-row:1/3;grid-column:2}
  .zip .dd input{min-height:64px;font-size:19px}
}
/* 장학금 상·중·하 */
.zip .z-find .z-in{grid-template-columns:minmax(0,1fr);gap:clamp(30px,3.6vw,52px)}
.zip .z-find .z-why{max-width:36em}
.zip .z-facts{margin-top:26px} .zip .z-facts button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-quick{background:var(--sage-soft);border-radius:22px;padding:22px 24px 24px;margin-top:24px} .zip.z-mypage .z-quick h3{margin:0;font-size:20px}
.zip .z-quick>div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px} .zip .z-quick label{display:grid;gap:6px;font-size:16px;font-weight:650}
.zip .z-quick input,.zip .z-quick .dd-btn{width:100%;min-height:54px;border:0;border-radius:14px;background-color:#fff;color:var(--ink);padding:0 16px;font-size:19px;font-weight:750}
@media (max-width:820px){.zip .z-quick>div{grid-template-columns:minmax(0,1fr)}}
.zip .z-fits{display:grid;grid-template-columns:1fr 1fr;gap:22px;min-height:420px}
.zip .z-kinds{grid-column:1/-1;max-width:430px;margin-bottom:6px} .zip .z-kinds button{flex:1;min-height:52px}
.zip.z-mypage .z-fits{margin-top:34px} .zip.z-mypage .z-kinds button{background:var(--mist)} .zip.z-mypage .z-kinds button[aria-pressed=true]{background:var(--navy)}
/* 지갑과 같은 천: 안쪽에 바느질 선 */
.zip .z-tier{position:relative;border-radius:34px;padding:34px 40px 38px}
.zip .z-tier:before{content:"";position:absolute;inset:11px;border:2px dashed;border-radius:25px;pointer-events:none}
.zip .z-tier>header{display:flex;align-items:center;gap:18px}
.zip .z-tier>header img{flex:none;height:auto;filter:drop-shadow(0 4px 0 rgba(16,42,70,.22))}
.zip .z-tier h3{margin:0;font-size:24px;font-weight:750;letter-spacing:-.02em;line-height:1.25;text-wrap:balance} .zip .z-tier h3 span{font-size:1.75em;font-weight:850;margin-right:.14em;vertical-align:-.06em}
.zip .z-tier>header p{margin-left:auto;font-weight:750;font-size:20px;white-space:nowrap}
.zip .z-tier ul{list-style:none;padding:0}
.zip .z-tier li{position:relative;display:grid;align-content:start}
.zip .z-tier li b{font-weight:850;letter-spacing:-.035em;line-height:1.2} .zip .z-tier li strong{font-weight:700;line-height:1.4}
.zip .z-tier li span{font-size:16px;font-weight:600} .zip .z-tier li span i{margin-left:12px} .zip .z-tier li .z-hot{background:var(--orange);color:var(--deep);border-radius:8px;padding:1px 9px;font-weight:800}
.zip .z-tier li em{font-size:16px;font-weight:550;line-height:1.45}
.zip .z-none{font-weight:600}
.zip .z-t-high{grid-column:1/-1;background:var(--navy);color:#fff;padding:30px 52px 46px} .zip .z-t-high:before{border-color:#5F84A8}
.zip .z-t-high>header{gap:26px} .zip .z-t-high>header img{width:clamp(190px,19vw,270px);margin:-72px 0 -8px -14px} .zip .z-t-high h3{font-size:clamp(25px,2.5vw,36px)} .zip .z-t-high>header p{font-size:26px}
.zip .z-t-high ul{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:34px 36px;margin-top:30px}
.zip .z-t-high li b{font-size:clamp(25px,2.35vw,34px)} .zip .z-t-high li strong{font-size:20px;margin-top:4px} .zip .z-t-high li span{color:#C9D8E6}
.zip .z-t-high .z-none{font-size:21px;margin-top:26px}
.zip .z-t-mid{background:var(--sage);color:var(--deep)} .zip .z-t-mid:before{border-color:#7D9C89} .zip .z-t-mid>header img{width:150px;margin:-34px 0 -6px -8px}
.zip .z-t-mid ul{display:grid;gap:20px;margin-top:24px} .zip .z-t-mid li b{font-size:23px} .zip .z-t-mid li strong{font-size:18px}
.zip .z-t-low{background:#CFDBE6;color:var(--deep)} .zip .z-t-low:before{border-color:#9FB4C7} .zip .z-t-low>header img{width:118px;margin:-20px 0 -4px -6px} .zip .z-t-low h3{font-size:21px}
.zip .z-t-low ul{display:grid;gap:14px;margin-top:24px} .zip .z-t-low li{grid-template-columns:minmax(0,1fr) auto;gap:0 14px} .zip .z-t-low li b{order:1;font-size:17px;font-weight:700;letter-spacing:-.01em} .zip .z-t-low li strong{font-size:17px} .zip .z-t-low li span{display:none} .zip .z-t-low li em{order:2;grid-column:1/-1;font-size:15px}
.zip .z-t-mid .z-none,.zip .z-t-low .z-none{margin-top:20px}
.zip .z-ready{grid-column:1/-1;font-size:17px;font-weight:550;margin-top:6px} .zip .z-ready b{font-weight:800;margin-right:8px}
@media (max-width:1180px){.zip .z-t-high ul{grid-template-columns:1fr 1fr}}
@media (max-width:820px){
  .zip .z-fits{grid-template-columns:minmax(0,1fr);gap:40px} .zip .z-kinds{margin-bottom:10px;max-width:none}
  .zip .z-tier,.zip .z-t-high{padding:26px 28px 32px;border-radius:28px} .zip .z-tier:before{inset:8px;border-radius:21px}
  .zip .z-tier>header,.zip .z-t-high>header{gap:12px} .zip .z-t-high>header{flex-wrap:wrap} .zip .z-t-high>header img{width:168px;margin:-50px 100% -4px -10px} .zip .z-t-mid>header img{width:108px} .zip .z-t-low>header img{width:92px}
  .zip .z-t-high ul{grid-template-columns:minmax(0,1fr);gap:22px;margin-top:20px} .zip .z-t-high li b{font-size:27px} .zip .z-t-high li strong{font-size:18px}
  .zip .z-tier h3,.zip .z-t-low h3{font-size:19px} .zip .z-t-high h3{font-size:23px} .zip .z-tier>header p{font-size:17px}
}
.zip .z-t-low li b{order:0;font-size:18px;font-weight:750} .zip .z-t-low li strong{order:1;font-size:16px;font-weight:600;text-align:right}
@media (min-width:821px){.zip.z-mypage .z-t-high ul{grid-template-columns:1fr 1fr} .zip.z-mypage .z-tier:not(.z-t-high) h3{font-size:19px} .zip.z-mypage .z-tier:not(.z-t-high) h3 span{display:block;line-height:1.1}}
/* 첫 화면 빠른 이동 & #jobs CTA */
.zip .z-start-side{display:grid;gap:2px}
.zip .z-start-side p{font-size:17px;font-weight:600;line-height:1.3}
.zip .z-quicklinks{display:flex;flex-wrap:wrap;gap:2px 16px;margin-top:0}
.zip .z-quicklinks a{display:inline-flex;align-items:center;min-height:36px;font-size:16px;font-weight:700;text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:2px;color:var(--deep);opacity:.9}
.zip .z-quicklinks a:hover{opacity:1;text-decoration-thickness:3px}
.zip .z-jobs .z-act{margin-top:24px}

/* /jobs 인턴·취업 AI 추천 워크스페이스 */
.zip.z-jobspage{background:var(--page);min-height:100vh}
.zip .z-jhead{background:var(--fabric);color:var(--deep);padding-bottom:34px}
.zip .z-jhero{max-width:calc(1300px + 2*var(--pad));margin:0 auto;padding:24px var(--pad) 0;display:grid;grid-template-columns:minmax(0,1fr) 156px;gap:24px;align-items:end}
.zip .z-jeyebrow{font-size:15px;font-weight:750;color:#8A4B00;margin-bottom:8px}
.zip .z-jhero h1{font-size:clamp(34px,5.2vw,68px);line-height:1.1;outline:0}
.zip .z-jhero .z-when{margin-top:12px;font-size:19px;color:var(--soft);max-width:38em}
.zip .z-jmain{max-width:calc(1300px + 2*var(--pad));margin:0 auto;padding:28px var(--pad) 64px;display:grid;grid-template-columns:minmax(0,1fr);gap:22px;outline:0}
.zip .z-jnotice{background:#fff;border-left:6px solid var(--navy);border-radius:16px;padding:14px 20px;font-size:16px;font-weight:650}
.zip .z-jnotice.z-sample{border-left-color:var(--orange);background:var(--cream);color:var(--deep)}
/* 데모 학생으로 보고 있다는 띠(/my, /jobs) */
.zip .z-demobar{display:flex;align-items:center;justify-content:space-between;gap:8px 16px;max-width:1300px;margin:10px max(var(--pad),calc((100% - 1300px)/2)) 0;padding:8px 8px 8px 16px;border:1px solid #D9A400;border-radius:14px;background:#FFF4CC;color:#5C3A00;font-size:15px;font-weight:600}
.zip .z-jmain>.z-demobar{margin:0}
.zip .z-demobar .z-did{flex:none;min-height:44px;padding:0 16px;border-radius:11px;font-size:16px}
.zip .z-jcard{background:#fff;border-radius:28px;padding:clamp(22px,2.8vw,38px)}
.zip .z-jcard.z-jai{background:var(--cream);color:var(--deep)}
.zip .z-jnear{display:block;margin:4px 0 6px;font-size:14px;font-weight:700;color:var(--soft)}
.zip .z-jknown{background:var(--mist);border-radius:14px;padding:12px 16px;font-size:16px;font-weight:600;line-height:1.5}
.zip .z-jcard-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:14px 24px}
.zip .z-jcard h2{font-size:clamp(24px,2.6vw,34px);margin:0}
.zip .z-jcard .z-sub{margin:6px 0 0;padding:0;max-width:none;text-align:left;text-wrap:pretty;font-size:17px;color:var(--soft);font-weight:550}
.zip .z-jcard.z-jai .z-sub{color:#3F3A2F}
.zip .z-jcard-actions{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center}
.zip .z-jtoggle{border:0;border-radius:12px;background:var(--mist);color:var(--ink);min-height:44px;padding:0 16px;font-size:16px;font-weight:750;white-space:nowrap}
.zip .z-jtoggle:hover{background:var(--line)}
.zip .z-jform{display:grid;gap:20px;margin-top:22px;padding-top:20px;border-top:2px solid var(--mist)}
.zip .z-jgrid2{display:grid;grid-template-columns:1fr 1fr;gap:18px 28px}
.zip .z-jfield{display:grid;gap:8px;align-content:start}
.zip .z-jlabel{font-size:16px;font-weight:800;color:var(--ink)}
.zip .z-jform .dd{margin-top:0}
.zip .z-jform .dd input{background:var(--mist);min-height:54px;font-size:17px;border-radius:14px;padding:0 16px}
.zip .z-jform .z-chips button{background:var(--mist);min-height:44px;padding:0 14px;font-size:15px;border-radius:12px}
.zip .z-jform .z-chips button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-jadd{margin-top:4px;max-width:480px}
.zip .z-jadd input{min-height:48px;font-size:16px;border-radius:12px;padding:0 14px}
.zip .z-jadd button{min-height:48px;padding:0 20px;font-size:16px;border-radius:12px}
.zip .z-jtagrow{display:flex;flex-wrap:wrap;gap:6px}
.zip .z-jtag{border:0;border-radius:999px;background:var(--sage-soft);color:var(--deep);min-height:36px;padding:0 12px;font-size:15px;font-weight:700}
.zip .z-jtextarea{width:100%;border:0;border-radius:14px;background:var(--mist);color:var(--ink);font:inherit;font-size:16px;padding:12px 16px;resize:vertical}
.zip .z-jhint{font-size:15px;color:var(--soft);margin-top:6px;line-height:1.45}
.zip .z-jcard.z-jai .z-jhint{color:#4D4638}
.zip .z-jmade{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0}
.zip .z-jmade b{padding:3px 10px;border-radius:999px;background:var(--deep);color:#fff;font-size:14px;font-weight:750;white-space:nowrap}
.zip .z-jconsent{margin-top:16px;padding:14px 16px;border-radius:14px;background:#fff;line-height:1.45}
.zip .z-jconsent label{display:flex;gap:12px;align-items:flex-start;cursor:pointer}
.zip .z-jconsent input{width:24px;height:24px;margin-top:1px;flex:none;accent-color:var(--navy)}
.zip .z-jconsent label>span{display:grid;gap:2px}
.zip .z-jconsent label b{font-size:17px;font-weight:800}
.zip .z-jconsent label small{font-size:15px;font-weight:600;color:var(--soft)}
.zip .z-jconsent+.z-jhint{margin-top:12px}
@media (max-width:480px){.zip .z-jai .z-jcard-head .z-btn{width:100%;padding:12px 10px}}
.zip .z-jconsent details{margin:10px 0 0 36px}
.zip .z-jconsent summary{display:inline-flex;align-items:center;gap:6px;min-height:36px;font-size:15px;font-weight:700;text-decoration:underline;text-underline-offset:4px;cursor:pointer;list-style:none}
.zip .z-jconsent summary::-webkit-details-marker{display:none}
.zip .z-jconsent summary:after{content:"";width:7px;height:7px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)}
.zip .z-jconsent details[open] summary:after{transform:translateY(2px) rotate(-135deg)}
.zip .z-jconsent details ul{list-style:none;padding:0;margin:6px 0 0;display:grid;gap:8px;font-size:15px;font-weight:550}
.zip .z-jconsent details li b{display:block;font-size:14px;font-weight:800;color:var(--soft)}
.zip .z-jerr{margin-top:14px;padding:12px 16px;border-radius:12px;background:#FBE8E6;color:#7A1F18;font-size:16px;font-weight:700}
/* AI 분석 진행 막대. 지난 만큼 지퍼가 잠긴다 */
.zip .z-jprog{margin-top:20px;display:grid;gap:10px}
.zip .z-jprog-top{display:flex;justify-content:space-between;align-items:baseline;gap:16px;font-size:17px;font-weight:700;line-height:1.4;color:var(--deep)}
.zip .z-jprog-top b{flex:none;font-size:22px;font-weight:850;font-variant-numeric:tabular-nums}
.zip .z-jbar{position:relative;height:28px;border-radius:10px;overflow:hidden;background:repeating-linear-gradient(90deg,#8FA3B8 0 7px,transparent 7px 14px) 0 0/100% 6px no-repeat,repeating-linear-gradient(90deg,transparent 0 7px,#8FA3B8 7px 14px) 0 100%/100% 6px no-repeat,#fff}
.zip .z-jbar i{position:absolute;inset:0 auto 0 0;width:calc(var(--p)*(100% - 24px) + 12px);background:repeating-linear-gradient(90deg,var(--tape) 0 7px,transparent 7px 14px) 0 8px/100% 6px no-repeat,repeating-linear-gradient(90deg,transparent 0 7px,var(--tape) 7px 14px) 0 14px/100% 6px no-repeat,var(--navy);transition:width .4s linear}
.zip .z-jbar em{position:absolute;top:0;bottom:0;left:calc(var(--p)*(100% - 24px));width:24px;border-radius:8px;background:radial-gradient(circle,var(--deep) 0 3.5px,transparent 4px),var(--orange);transition:left .4s linear}
.zip .z-jprog .z-jhint{margin:0}
@media (forced-colors:active){.zip .z-jbar{border:1px solid CanvasText} .zip .z-jbar i{background:Highlight;forced-color-adjust:none}}
.zip .z-jai-body{margin-top:20px;display:grid;gap:18px}
/* AI가 쓴 글은 문장·항목마다 줄을 나눈다. 굵은 글씨는 첫 문장과 소제목에만 써서 훑어볼 때 눈이 멈출 곳을 만든다 */
.zip .z-jai-sum{display:grid;gap:10px;max-width:44em;font-size:17px;font-weight:500;line-height:1.6;text-wrap:pretty}
.zip .z-jai-sum p:first-child{font-size:20px;font-weight:700;line-height:1.5}
.zip .z-jai-list{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px}
.zip .z-jai-item{background:#fff;border-radius:20px;padding:20px;display:grid;gap:8px;align-content:start}
.zip .z-jai-top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.zip .z-jai-top .z-jdday{padding:0} .zip .z-jai-scores{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.zip .z-jgrade{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:14px;font-weight:800;background:var(--sage-soft);color:var(--deep)}
.zip .z-jgrade.z-best{background:var(--navy);color:#fff}
.zip .z-jgrade.z-try{background:var(--mist);color:var(--ink)}
.zip .z-jcond-chip{display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;font-size:13px;font-weight:750;background:var(--mist);color:var(--soft)}
.zip .z-jscore-note{font-size:14px;color:#4D4638;line-height:1.5;background:rgba(255,255,255,.72);border-radius:12px;padding:10px 14px}
.zip .z-jscore-note strong{color:var(--deep);font-weight:800}
.zip .z-jscore-note.z-jscore-modal{background:var(--mist);color:var(--soft);margin-top:-6px}
.zip .z-jai-item h3{font-size:20px;font-weight:800;line-height:1.3}
.zip .z-jai-why{font-size:17px;font-weight:650;line-height:1.5;color:var(--ink);text-wrap:pretty}
.zip .z-jai-notes{margin-top:8px}
.zip .z-jai-notes h4{font-size:15px;font-weight:800;line-height:1.4}
.zip .z-jai-notes ul{list-style:none;padding:0;margin-top:6px;display:grid;gap:8px}
.zip .z-jai-notes li{position:relative;padding-left:28px;font-size:16px;font-weight:500;line-height:1.5;text-wrap:pretty}
.zip .z-jai-notes li:before{content:"";position:absolute;left:0;top:2px;width:20px;height:20px;border-radius:50%;background:var(--mist)}
.zip .z-n-ok li:before{background:var(--sage-soft)} .zip .z-n-check li:before{content:"!";content:"!" / "";background:#FFDFA8;color:#4A2C05;font-size:14px;font-weight:850;line-height:20px;text-align:center}
.zip .z-n-ok li:after{content:"";position:absolute;left:6.5px;top:6px;width:6px;height:10px;border:solid var(--deep);border-width:0 2.4px 2.4px 0;transform:rotate(42deg)}
.zip .z-n-tip li:after{content:"";position:absolute;left:7px;top:9px;width:6px;height:6px;border-radius:50%;background:var(--deep)}
.zip .z-jai-notes details{margin:0} .zip .z-jai-notes summary{gap:8px;font-size:15px;font-weight:800} .zip .z-jai-notes summary:after{content:"";width:8px;height:8px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)} .zip .z-jai-notes details[open] summary:after{transform:translateY(2px) rotate(-135deg)}
.zip .z-jai-item .z-jacts{margin-top:10px} .zip .z-jai-notes:has(summary)+.z-jacts{margin-top:0}
.zip .z-jai-foot{display:grid;gap:4px;margin:0}
.zip .z-jroad{margin-top:16px;padding-top:16px;border-top:2px solid rgba(16,42,70,.12)}
.zip .z-jroad h3{font-size:18px;font-weight:800;margin-bottom:10px}
.zip .z-jroad ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}
.zip .z-jroad li{background:#fff;border-radius:16px;padding:14px 16px;display:grid;gap:5px;align-content:start}
.zip .z-jroad strong{font-size:17px;font-weight:800}
.zip .z-jroad small{font-size:14px;color:var(--soft);font-weight:650}
.zip .z-jroad p{font-size:15px;color:var(--soft);line-height:1.5;text-wrap:pretty}
.zip .z-jroad .z-jroad-do{margin-top:5px;padding-top:10px;border-top:1px solid var(--line);font-size:16px;font-weight:500;color:var(--ink)} .zip .z-jroad-do b{display:block;font-size:14px;font-weight:800}
.zip .z-jmirae{display:inline-flex;align-items:center;margin-top:4px;font-size:14px;font-weight:800;color:var(--navy);text-decoration:underline;text-underline-offset:3px}
.zip .z-jfilters{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-top:18px}
.zip .z-jfilters .z-seg button{background:var(--mist);min-height:46px;padding:0 14px;font-size:15px}
.zip .z-jfilters .z-seg button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-jsearch{min-height:46px;border:0;border-radius:12px;background:var(--mist);color:var(--ink);font:inherit;font-size:16px;padding:0 16px;min-width:220px;flex:0 1 280px}
.zip .z-jtypes{margin-top:12px}
.zip .z-jtypes button{background:var(--mist);min-height:40px;padding:0 14px;font-size:15px}
.zip .z-jtypes button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-jlist{list-style:none;padding:0;margin-top:18px;display:grid;gap:10px}
.zip .z-jitem{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px 24px;align-items:center;background:var(--mist);border-radius:20px;padding:18px 22px}
.zip .z-jitem.z-strong{background:var(--sage-soft)}
.zip .z-jitem.z-closed{opacity:.62}
.zip .z-jbadges{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}
.zip .z-jb-type,.zip .z-jb-src,.zip .z-jb-saved,.zip .z-jdday{display:inline-flex;align-items:center;padding:2px 9px;border-radius:8px;font-size:13px;font-weight:750;background:#fff;color:var(--ink)}
.zip .z-jb-src.z-sample{background:var(--cream);color:var(--deep)}
/* 상세 창은 바탕이 흰색이라 흰 딱지가 안 보이고 글자만 안으로 밀려 보인다 */
.zip .z-jmodal .z-jb-type,.zip .z-jmodal .z-jb-src,.zip .z-jmodal .z-jdday:not(.z-hot){background:var(--mist)}
.zip .z-jb-saved{background:var(--navy);color:#fff}
.zip .z-jdday.z-hot{background:var(--orange);color:var(--deep)}
.zip .z-jitem h3{font-size:21px;font-weight:800;line-height:1.3}
.zip .z-jcomp{font-size:16px;color:var(--soft);font-weight:600;margin-top:2px}
.zip .z-jitem .z-need i{color:var(--soft)}
.zip .z-jitem .z-need i.z-y{color:var(--ink);font-weight:750}
.zip .z-jwarn{margin-top:6px;font-size:14px;font-weight:700;color:#8A2C24}
.zip .z-jitem-side{display:grid;justify-items:end;gap:10px}
.zip .z-jscore{font-size:24px;font-weight:850;color:var(--navy);white-space:nowrap}
.zip .z-jscore.z-off{font-size:16px;color:#8A2C24}
.zip .z-jacts{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.zip .z-jitem .z-jtoggle{background:#fff}
.zip .z-jitem .z-jtoggle:hover{background:var(--tape)}
.zip .z-jsave{border:0;border-radius:12px;background:#fff;color:var(--ink);min-height:44px;padding:0 16px;font-size:15px;font-weight:750}
.zip .z-jsave.z-on{background:var(--navy);color:#fff}
.zip .z-jmore{display:block;width:100%;min-height:52px;margin-top:14px}
.zip .z-jhow{margin-top:6px;font-size:15px}
.zip .z-jhow summary{display:inline-flex;align-items:center;min-height:44px;cursor:pointer;font-weight:700;text-decoration:underline;text-underline-offset:4px}
.zip .z-jhow p{line-height:1.55} .zip .z-jhow p+p{margin-top:4px}
.zip .z-jhow dl{max-width:340px;margin:2px 0 12px;border-top:2px solid var(--mist)} .zip .z-jhow dl div{display:flex;justify-content:space-between;gap:16px;padding:7px 0;border-bottom:2px solid var(--mist)} .zip .z-jhow dd{margin:0;font-weight:750;font-variant-numeric:tabular-nums} .zip .z-jhow dl div:last-child{font-weight:800}
.zip .z-jempty{margin-top:20px;padding:24px;border-radius:16px;background:var(--mist);font-size:17px;font-weight:650;text-align:center}
.zip .z-jgone{margin-top:20px;padding:18px 20px;border-radius:16px;background:var(--mist)} .zip .z-jgone p{margin-top:4px;font-size:16px}
.zip .z-jgone ul{list-style:none;margin:10px 0 0;padding:0} .zip .z-jgone li{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}
.zip .z-jgone li>span{flex:1 1 240px;min-width:0;font-size:17px} .zip .z-jgone em{display:block;font-style:normal;font-size:15px;color:var(--soft)}
.zip .z-jgone button{border:0;border-radius:12px;min-height:44px;padding:0 16px;background:#fff;color:var(--ink);font-weight:700}
.zip .z-jmodal-bg{position:fixed;inset:0;z-index:60;background:rgba(16,42,70,.56);display:grid;place-items:center;padding:16px;overflow-y:auto}
.zip .z-jmodal{width:100%;max-width:680px;max-height:92vh;overflow-y:auto;background:#fff;border-radius:26px;padding:26px 28px;display:grid;gap:16px;color:var(--ink)}
.zip .z-jmodal-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px}
.zip .z-jmodal-head h2{font-size:26px;margin:4px 0 0}
.zip .z-jmodal-sum{font-size:17px;line-height:1.5}
.zip .z-jdl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;background:var(--mist);border-radius:16px;padding:14px 16px}
.zip .z-jdl dt{font-size:13px;font-weight:700;color:var(--soft)}
.zip .z-jdl dd{font-size:16px;font-weight:750;margin:2px 0 0}
.zip .z-jsec{display:grid;gap:8px}
.zip .z-jsec h3{font-size:17px;font-weight:800}
.zip .z-jsec ul{padding-left:20px;font-size:16px;display:grid;gap:4px}
.zip .z-jsec .z-chips button{background:var(--mist);min-height:44px;padding:0 14px;font-size:15px}
.zip .z-jsec .z-chips button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-jvault{list-style:none;padding:0 !important;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.zip .z-jvault li{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-radius:12px;background:var(--mist);font-size:15px;font-weight:650}
.zip .z-jvault li.z-ok{background:var(--sage-soft)}
.zip .z-jmodal-foot{display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;padding-top:10px;border-top:2px solid var(--mist)}
.zip .z-jmodal-foot .z-btn{min-height:52px;padding:0 22px;font-size:17px;border:0}
/* 캘린더에 담으면 단추가 체크로 바뀌고 위에 알림이 뜬다(아래에 두면 단추를 가린다) */
.zip .z-jmodal-foot .z-btn.z-jadded{gap:8px;background:var(--sage-soft);color:var(--navy);animation:z-added .34s cubic-bezier(.2,.8,.2,1)}
.zip .z-jadded svg path{fill:none;stroke:currentColor;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:22;animation:z-check .3s .1s ease-out backwards}
@keyframes z-added{0%{transform:scale(.95)}55%{transform:scale(1.04)}to{transform:none}}
@keyframes z-check{from{stroke-dashoffset:22}to{stroke-dashoffset:0}}
.zip .z-toast.z-jtoast{top:max(16px,env(safe-area-inset-top));bottom:auto;translate:-50% -24px;z-index:70;padding:8px 22px}
.zip .z-toast.z-jtoast.z-on{translate:-50% 0}
.zip .z-jtoast span{padding-right:0}
.zip .z-jtoast-go{display:inline-flex;align-items:center;min-height:44px;margin-left:auto;color:#fff;font-weight:800;white-space:nowrap;text-decoration:underline;text-underline-offset:5px}
@media (max-width:820px){
  .zip .z-start-side{gap:4px}
  .zip .z-quicklinks{gap:2px 14px}
  .zip .z-quicklinks a{font-size:15px}
  .zip .z-jhero{grid-template-columns:minmax(0,1fr)}
  .zip .z-jgrid2,.zip .z-jdl,.zip .z-jvault{grid-template-columns:minmax(0,1fr)}
  .zip .z-jcard .z-btn{max-width:100%;padding:12px 20px;white-space:normal;text-align:center}
  .zip .z-jitem{grid-template-columns:minmax(0,1fr)}
  .zip .z-jitem-side{justify-items:start;width:100%}
    .zip .z-jsearch{width:100%;flex:1 1 100%}
  .zip .z-jfilters .z-seg{width:100%;gap:clamp(3px,1.6vw,6px)} .zip .z-jfilters .z-seg button{flex:1 1 auto;padding:0 clamp(5px,2.2vw,8px)}
  .zip .z-jmodal{padding:20px 18px}
  .zip .z-jai-sum{font-size:16px} .zip .z-jai-sum p:first-child{font-size:18px} .zip .z-jai-why{font-size:16px}
}
/* 휴대폰: 칸 안에 칸이 또 있어 글 폭이 좁아지므로 안쪽 여백을 줄여 한 줄에 글자가 더 들어가게 한다 */
@media (max-width:480px){.zip.z-jobspage .z-jcard{padding:22px 18px} .zip .z-jai-item{padding:18px 16px}}
/* 시간표(/timetable). 수업 색은 z-cls-0~7, 글자는 모두 --deep이라 어느 색에서도 대비가 8:1을 넘는다 */
.zip .z-quiet{border:0;background:none;padding:0;min-height:44px;font-size:17px;font-weight:700;text-align:left;text-decoration:underline;text-underline-offset:5px;text-decoration-thickness:1.5px}
.zip .z-quiet:hover{text-decoration-thickness:3px}
.zip.z-ttpage .z-jhead{padding-bottom:22px} .zip.z-ttpage .z-jhero{padding-top:8px} .zip.z-ttpage .z-nowimg{width:132px}
.zip .z-ttstart{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);gap:clamp(26px,3vw,44px)}
/* 캡처를 넣는 주머니: 가방과 같은 천에 바느질 선 */
.zip .z-pocket{position:relative;display:grid;gap:14px;align-content:center;padding:clamp(34px,3.6vw,52px) clamp(28px,3.4vw,48px);border-radius:30px;background:var(--sage-soft);color:var(--deep);transition:background-color .15s}
.zip .z-pocket:before{content:"";position:absolute;inset:11px;border:2px dashed #7D9C89;border-radius:21px;pointer-events:none}
.zip .z-pocket.z-over{background:var(--sage)}
/* 파일을 끌고 온 동안 화면 전체가 받는 곳임을 보여 준다. 놓는 것을 가로채지 않게 누름은 통과시킨다 */
.zip .z-dropzone{position:fixed;inset:12px;z-index:60;display:grid;place-items:end center;padding:28px;border:4px dashed var(--navy);border-radius:28px;pointer-events:none} .zip .z-dropzone p{padding:12px 24px;border-radius:14px;background:var(--navy);color:#fff;font-size:20px;font-weight:750}
.zip .z-pocket h2{font-size:clamp(28px,3vw,42px)}
.zip .z-pocket>p{font-weight:600;text-wrap:pretty}
.zip .z-pocket-acts{display:flex;flex-wrap:wrap;align-items:center;gap:4px 24px;margin-top:10px}
.zip .z-pocket-acts .z-btn{flex:none}
.zip .z-pocket .z-mouse-only{font-size:16px;color:#3B4F66}
@media (hover:none){.zip .z-mouse-only{display:none}}
/* 에브리타임에서 가져오는 길: 누를 곳만 또렷한 작은 화면 두 장 */
.zip .z-guide{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-content:start}
.zip .z-guide h2{font-size:clamp(24px,2.3vw,32px)}
.zip .z-guide-ways{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.zip .z-guide-ways button{display:grid;gap:1px;min-height:64px;padding:9px 16px;border:0;border-radius:16px;background:var(--mist);text-align:left;line-height:1.35}
.zip .z-guide-ways b{font-size:18px;font-weight:800} .zip .z-guide-ways span{font-size:15px;font-weight:600;color:var(--soft)}
.zip .z-guide-ways button[aria-pressed=true]{background:var(--navy);color:#fff} .zip .z-guide-ways button[aria-pressed=true] span{color:#DCE6EF}
.zip .z-guide-steps{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;padding:0;list-style:none;counter-reset:step}
.zip .z-guide-steps>li{counter-increment:step} .zip .z-guide-steps p b{font-weight:800}
.zip .z-guide-steps p{margin-top:12px} .zip :is(.z-guide-steps p,.z-guide-no){display:block;position:relative;padding-left:34px;font-weight:600;line-height:1.45} .zip .z-guide-no:before{--z-step:"3"} .zip :is(.z-guide-steps p,.z-guide-no):before{content:var(--z-step,counter(step));position:absolute;left:0;top:0;display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:var(--deep);color:#fff;font-size:15px;font-weight:800;line-height:1}
.zip .z-phone{position:relative;height:216px;padding:16px 14px 0;border:4px solid var(--deep);border-bottom-width:0;border-radius:26px 26px 0 0;background:#fff;color:#1F2933;overflow:hidden;-webkit-mask-image:linear-gradient(#000 82%,transparent);mask-image:linear-gradient(#000 82%,transparent)}
.zip .z-phone svg{flex:none;width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.zip .z-phone-top{display:flex;align-items:center;gap:10px} .zip .z-phone-top>span:first-child{margin-right:auto;line-height:1.2;white-space:nowrap} .zip .z-phone-top small{display:block;font-size:13px;color:#6B7280} .zip .z-phone-top b{display:flex;align-items:center;gap:3px;font-size:19px;font-weight:800} .zip .z-phone-top b svg{width:16px;height:16px}
.zip .z-phone-top>svg{color:#9AA3AD}
.zip .z-phone-grid{display:grid;grid-template:repeat(6,1fr)/repeat(5,1fr);height:170px;margin-top:14px;border:1px solid #E5E7EB;border-radius:12px;background:repeating-linear-gradient(#E5E7EB 0 1px,transparent 1px 28px),repeating-linear-gradient(90deg,#E5E7EB 0 1px,transparent 1px 20%);overflow:hidden} .zip .z-phone-grid i{opacity:.55}
.zip .z-phone-dim{padding:30px 0 0;background:#8A9099} .zip .z-phone ul{height:100%;margin:0;padding:12px 8px 0;border-radius:18px 18px 0 0;background:#fff;list-style:none}
.zip .z-phone li{display:flex;align-items:center;gap:10px;height:42px;padding:0 10px;border-radius:12px;font-size:15px;font-weight:600;white-space:nowrap;color:#69727C}
/* 누를 곳: 주황 테가 천천히 퍼진다 */
.zip .z-tap{position:relative;border-radius:12px;background:#FFE3B8;box-shadow:0 0 0 3px var(--orange)} .zip .z-phone li.z-tap{color:var(--deep);font-weight:800} .zip .z-phone-top .z-tap{display:grid;place-items:center;width:38px;height:38px;flex:none;border-radius:50%}
.zip .z-tap:after{content:"";position:absolute;inset:-3px;border:3px solid var(--orange);border-radius:inherit;animation:z-tapring 1.8s ease-out infinite}
@keyframes z-tapring{0%{transform:none;opacity:.9}70%,to{transform:scale(1.22,1.5);opacity:0}} .zip .z-phone-top .z-tap:after{animation-name:z-tapround} @keyframes z-tapround{0%{transform:none;opacity:.9}70%,to{transform:scale(1.6);opacity:0}}
.zip .z-guide-last{display:grid;gap:10px;justify-items:start;font-weight:600} .zip .z-guide-last label{font-weight:700} .zip .z-guide-last .z-btn{min-height:54px;padding:0 26px;font-size:19px}
.zip .z-guide-url{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;width:100%} .zip .z-guide-url input{min-width:0;min-height:54px;padding:0 16px;border:2px solid var(--line);border-radius:14px;background:#fff;color:var(--ink);font:inherit;font-size:17px} .zip .z-guide-url input[aria-invalid=true]{border-color:#B42318}
.zip .z-guide-more summary{display:flex;align-items:center;min-height:44px;font-size:19px;font-weight:750;cursor:pointer} .zip .z-guide-more .z-guide{max-width:640px;margin-top:14px} .zip .z-guide-more h2{display:none}
.zip .z-ttsample{grid-column:1/-1} .zip .z-ttsample h2{font-size:24px;color:var(--soft)}
/* 주간 시간표 */
.zip .z-week{--hh:60px;display:grid;grid-template-columns:24px repeat(var(--days),minmax(0,1fr));gap:0 6px;margin-top:16px}
.zip .z-week-hours{padding-top:36px}
.zip .z-week-hours span{display:block;height:var(--hh);font-size:14px;font-weight:650;line-height:1;text-align:right;color:var(--soft);font-variant-numeric:tabular-nums}
.zip .z-week-day{min-width:0}
.zip .z-week-day>b{display:grid;place-items:center;height:30px;margin-bottom:6px;border-radius:9px;font-size:16px;font-weight:750}
.zip .z-week-today>b{background:var(--navy);color:#fff}
.zip .z-week-day ul{position:relative;height:calc(var(--hours)*var(--hh));padding:0;list-style:none;border-radius:12px;background:repeating-linear-gradient(transparent 0 calc(var(--hh) - 1px),var(--line) calc(var(--hh) - 1px) var(--hh)) var(--mist);overflow:hidden}
.zip .z-week-day li{position:absolute;left:2px;right:2px;top:calc(var(--from)*var(--hh));height:calc(var(--long)*var(--hh) - 2px)}
.zip .z-cls{position:relative;display:flex;flex-direction:column;gap:2px;width:100%;height:100%;padding:7px 9px;border:0;border-radius:10px;overflow:hidden;text-align:left;line-height:1.28;color:var(--deep)}
.zip .z-cls :is(strong,span){display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;word-break:keep-all;overflow-wrap:anywhere}
.zip .z-cls strong{-webkit-line-clamp:2;flex:none;font-size:16px;font-weight:800;letter-spacing:-.02em}
.zip .z-cls span{-webkit-line-clamp:4;font-size:14px;font-weight:600;letter-spacing:-.01em}
.zip button.z-cls{transition:filter .12s} .zip button.z-cls:hover{filter:brightness(.95)} .zip button.z-cls:focus-visible{outline-offset:-3px}
.zip .z-cls-0{background:#FFD69B} .zip .z-cls-1{background:#BFD6EA} .zip .z-cls-2{background:#BFDCCB} .zip .z-cls-3{background:#F6C6B8} .zip .z-cls-4{background:#D8CDEA} .zip .z-cls-5{background:#EFDF9C} .zip .z-cls-6{background:#B7DDDF} .zip .z-cls-7{background:#E2D1BA}
.zip .z-cls-check{box-shadow:inset 0 0 0 3px #B9690F}
.zip .z-cls em{position:absolute;right:5px;bottom:5px;padding:1px 7px;border-radius:6px;background:var(--deep);color:#fff;font-size:13px;font-weight:750}
/* 저장한 시간표와 오늘 수업 */
.zip .z-ttsaved{display:grid;grid-template-columns:minmax(0,1fr) minmax(270px,330px);gap:22px;align-items:start}
.zip .z-ttcard .z-btn{min-height:50px;padding:0 22px;font-size:19px}
.zip .z-termtabs{display:flex;gap:6px;margin-top:16px;overflow-x:auto;scrollbar-width:none}
.zip .z-termtabs button{flex:none;min-height:44px;padding:0 16px;border:0;border-radius:12px;background:var(--mist);font-size:16px;font-weight:700;white-space:nowrap}
.zip .z-termtabs button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-today{background:var(--sage-soft);color:var(--deep)}
.zip .z-today-date{font-size:16px;font-weight:650}
.zip .z-jcard.z-today h2{font-size:28px;margin-top:2px}
.zip .z-today ol{list-style:none;padding:0;margin-top:14px}
.zip .z-today li{display:grid;grid-template-columns:66px minmax(0,1fr);gap:12px;padding:12px 0;border-top:2px dashed #9DB8A7;line-height:1.35}
.zip .z-today .z-at{font-size:19px;font-weight:800;font-variant-numeric:tabular-nums} .zip .z-today .z-at small{display:block;font-size:14px;font-weight:600}
.zip .z-today strong{display:block;font-size:19px;font-weight:800}
.zip .z-today em{display:block;width:max-content;margin-top:4px;padding:1px 9px;border-radius:7px;background:var(--navy);color:#fff;font-size:14px;font-weight:750}
.zip .z-today .z-past{color:#4F6675}
.zip .z-today-next{margin-top:10px;font-weight:600} .zip .z-today-next b{display:block;font-size:22px;font-weight:800;line-height:1.35}
.zip .z-today .z-src{margin-top:12px}
.zip .z-heard h3{font-size:24px;line-height:1.3} .zip .z-heard>.z-btn{margin-top:18px} .zip .z-heard-later{margin-top:14px}
.zip .z-heard-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:8px;margin-top:14px;padding:0;list-style:none}
.zip .z-heard-list button{width:100%;display:grid;grid-template-columns:28px minmax(0,1fr);gap:12px;align-items:center;min-height:66px;padding:10px 16px;border:0;border-radius:14px;background:var(--mist);color:var(--ink);font-size:15px;line-height:1.4;text-align:left} .zip .z-heard-list button[aria-pressed=true]{background:var(--sage-soft)} .zip .z-heard-list strong{display:block;font-size:18px;font-weight:750}
.zip .z-heard-ask{margin-top:18px} .zip .z-heard-ask>p:first-child{font-weight:700;line-height:1.5} .zip .z-heard-ask>div{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}
.zip .z-heard-ask button{min-height:48px;padding:0 18px;border:0;border-radius:12px;background:var(--mist);color:var(--ink);font-size:17px;font-weight:750} .zip .z-heard-ask button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-import-save>p{flex:1 0 100%;font-size:16px;font-weight:700;line-height:1.4}
/* 캡처를 읽고 확인하는 칸 */
.zip .z-import{background:var(--cream);color:var(--deep)} .zip .z-jcard.z-import .z-sub{color:#3F3A2F}
.zip .z-skipped{margin-bottom:16px;padding:12px 16px;border-radius:14px;background:#FFEFCF;color:#4A2C05;font-weight:650;line-height:1.45}
.zip .z-asking{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(20px,3vw,44px);align-items:start}
.zip .z-shots{display:flex;gap:14px;padding:0;list-style:none;overflow-x:auto;scroll-snap-type:x proximity}
.zip .z-sendfacts{display:grid;gap:12px;margin-top:18px} .zip .z-sendfacts div{display:grid;grid-template-columns:82px minmax(0,1fr);gap:4px 12px} .zip .z-sendfacts :is(dt,dd){margin:0;font-size:17px;line-height:1.5} .zip .z-sendfacts dt{font-weight:800} .zip .z-sendfacts dd{font-weight:550;text-wrap:pretty}
.zip .z-shots img,.zip .z-compare img{width:100%;border-radius:12px;background:#fff;box-shadow:0 0 0 1px var(--line)}
.zip .z-shots li{flex:0 0 100%;scroll-snap-align:start} .zip .z-shots li:not(:only-child){flex-basis:78%} .zip .z-shots img{max-height:520px;object-fit:contain} .zip .z-shots p{margin-top:8px;font-size:16px;font-weight:650;line-height:1.45}
.zip .z-import-acts{display:flex;flex-wrap:wrap;align-items:center;gap:6px 24px;margin-top:20px}
.zip .z-import-save{position:sticky;bottom:0;z-index:6;margin:18px calc(-1*clamp(22px,2.8vw,38px)) calc(-1*clamp(22px,2.8vw,38px));padding:14px clamp(22px,2.8vw,38px) max(16px,env(safe-area-inset-bottom));border-radius:0 0 28px 28px;background:var(--cream);box-shadow:0 -12px 14px -14px rgba(16,42,70,.4)}
.zip .z-review{margin-top:18px;padding:clamp(18px,2.2vw,28px);border-radius:22px;background:#fff}
.zip .z-review-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 16px} .zip .z-review-head h3{font-size:24px;line-height:1.3} .zip .z-review-head p{font-weight:600;color:var(--soft)} .zip .z-review-head button{margin-left:auto} .zip .z-review-head+.z-termfields{margin-top:10px}
.zip .z-review-foot{display:flex;flex-wrap:wrap;align-items:center;gap:2px 24px;margin-top:14px} .zip .z-review-foot .z-jmade{margin-left:auto}
.zip .z-termfields{display:grid;grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:10px 22px;align-items:center;margin-top:16px} .zip .z-review .z-termfields{margin-top:0}
.zip .z-termfields>div:first-child{display:grid;grid-template-columns:auto minmax(0,1fr);gap:12px;align-items:center}
.zip .z-termdates{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,220px));gap:14px} .zip .z-termdates span{display:grid;gap:6px;min-width:0}
.zip .z-field-note b{font-weight:750;color:var(--ink)} .zip .z-field-note .z-quiet{min-height:0;padding:10px 4px;margin:-10px -4px;font-size:inherit}
.zip .z-termfields label,.zip .z-field :is(label,legend){font-size:16px;font-weight:800}
.zip .z-termfields :is(.dd-btn,input),.zip .z-field input{width:100%;min-width:0;min-height:52px;padding:0 14px;border:2px solid transparent;border-radius:14px;background-color:var(--mist);color:var(--ink);font:inherit;font-size:18px;font-weight:650}
.zip :is(.z-termfields,.z-field) [aria-invalid=true]{border-color:#B42318}
.zip .z-field-note{font-size:16px;font-weight:550;line-height:1.45;color:var(--soft)} .zip .z-field-err{font-size:16px;font-weight:700;line-height:1.45;color:#8F1D14}
.zip .z-review>.z-field-note{margin-top:10px}
.zip .z-checks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,430px),1fr));gap:8px;margin-top:16px;padding:0;list-style:none}
.zip :is(.z-checks li,.z-check-all){padding:14px 16px;border-radius:14px;background:#FFEFCF;color:#4A2C05;line-height:1.45}
.zip .z-check-all{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 20px;margin-top:16px}
.zip .z-shift{display:flex;flex-wrap:wrap;gap:4px 20px}
.zip .z-checks li{display:flex;align-items:center;gap:18px} .zip .z-checks li>div{flex:1;min-width:0} .zip .z-checks p{font-size:16px;font-weight:600} .zip .z-checks strong{display:block;font-size:19px;font-weight:800;text-wrap:pretty}
.zip .z-checks span{display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px;margin-top:8px}
.zip :is(.z-checks,.z-check-all) button:not(.z-quiet){min-height:46px;padding:0 20px;border:0;border-radius:11px;background:#fff;color:var(--deep);font-size:17px;font-weight:750;text-align:left} .zip :is(.z-checks,.z-check-all) button:not(.z-quiet):hover{background:var(--tape)}
/* 캡처에서 오려 낸 칸 */
.zip :is(.z-checks img,.z-shot){flex:none;width:132px;max-height:150px;object-fit:contain;border-radius:9px} .zip .z-shot{width:auto;max-width:100%;max-height:130px;justify-self:start}
.zip .z-compare{display:grid;grid-template-columns:minmax(0,6fr) minmax(0,8fr);gap:clamp(18px,2.4vw,32px);margin-top:20px;align-items:start}
.zip .z-compare :is(figcaption,.z-compare-cap){font-size:16px;font-weight:750;color:var(--soft)} .zip .z-compare figure{margin:0} .zip .z-compare figcaption{margin-bottom:10px}
.zip .z-compare .z-week{margin-top:6px}
.zip .z-failed{display:grid;gap:10px;margin-top:16px;padding:0;list-style:none}
.zip .z-failed li{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;padding:12px 16px;border-radius:14px;background:#fff} .zip .z-failed img{width:64px;height:64px;object-fit:cover;object-position:top;border-radius:9px} .zip .z-failed p{flex:1 1 220px;font-weight:650;line-height:1.45} .zip .z-failed span{display:flex;gap:18px}
/* 수업 넣기·고치기 창 */
.zip .modal{width:min(520px,calc(100vw - 24px));margin:auto;padding:26px;border:0;border-radius:26px;background:#fff;color:var(--ink);font-size:17px} .zip .modal h2{margin:0 0 18px;font-size:28px}
.zip .z-modal-x{position:absolute;right:14px;top:16px;display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:12px;background:none} .zip .z-modal-x:hover{background:var(--mist)} .zip .z-modal-x path{fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round}
.zip .z-classform{display:grid;gap:18px} .zip .z-field{display:grid;gap:7px}
.zip .z-daypick{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin-top:7px}
.zip .z-daypick button{min-height:48px;padding:0;border:0;border-radius:12px;background:var(--mist);font-weight:750} .zip .z-daypick button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-times{display:grid;grid-template-columns:1fr 1fr;gap:12px} .zip .z-times span{display:grid;gap:7px;min-width:0}
.zip .z-classform-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 20px;margin-top:4px} .zip .z-classform-foot .z-btn{min-height:54px;margin-left:auto;padding:0 26px;font-size:20px}
@media (max-width:820px){
  .zip.z-ttpage .z-jhero{padding-top:4px} .zip.z-ttpage .z-jmain{padding-top:20px} .zip.z-ttpage .z-own{padding-bottom:16px}
  .zip .z-ttstart,.zip .z-ttsaved,.zip .z-compare,.zip .z-asking{grid-template-columns:minmax(0,1fr)}
  .zip .z-shots img{max-height:36svh} .zip .z-sendfacts div{grid-template-columns:68px minmax(0,1fr);gap:10px} .zip .z-sendfacts :is(dt,dd){font-size:16px}
  .zip .z-pocket{padding:34px 28px} .zip .z-pocket-acts .z-btn{width:100%}
  .zip .z-today{order:-1} .zip .z-compare figure{order:1}
  /* 저장하고 나면 위에 뜨는 알림이 제목을 가리지 않게 */
  .zip .z-ttcard{scroll-margin-top:86px}
  /* 요일 칸이 좁아지지 않게 시간표 카드는 화면 끝까지 쓴다 */
  .zip .z-ttcard,.zip .z-ttsample,.zip .z-import{margin:0 calc(-1*var(--pad));padding:24px 12px;border-radius:0} .zip .z-ttcard>:not(.z-week),.zip .z-ttsample>h2,.zip .z-import>:not(.z-review){margin-left:8px;margin-right:8px}
  .zip .z-guide h2{font-size:22px} .zip .z-guide-steps{gap:10px} .zip .z-guide-ways button{padding:9px 12px} .zip .z-guide-ways span{font-size:14px}
  .zip .z-phone{height:186px;padding:12px 10px 0;border-width:3px;border-bottom-width:0;border-radius:20px 20px 0 0} .zip .z-phone-dim{padding:22px 0 0} .zip .z-phone-top{gap:6px} .zip .z-phone-top>svg{display:none} .zip .z-phone-top b{font-size:17px}
  .zip .z-phone li{gap:6px;height:38px;padding:0 8px;font-size:13px} .zip .z-phone li svg{width:18px;height:18px} .zip .z-phone ul{padding:9px 6px 0}
  .zip .z-guide-last .z-btn{width:100%} .zip .z-guide-url .z-btn{width:auto;padding:0 18px}
  .zip .z-review{margin-left:-12px;margin-right:-12px;padding:18px 12px;border-radius:0} .zip .z-review>:not(.z-compare,.modal){margin-left:8px;margin-right:8px} .zip .z-compare :is(figcaption,.z-compare-cap){margin-left:8px}
  .zip .z-checks li{gap:14px;padding:12px;align-items:flex-start} .zip .z-checks img{width:96px} .zip .z-checks strong{font-size:17px} .zip .z-checks span{gap:8px 14px}
  .zip .z-import>.z-import-save{flex-wrap:nowrap;gap:16px;margin:0 -12px -24px;padding:12px 20px max(14px,env(safe-area-inset-bottom));border-radius:0} .zip .z-import-save .z-btn{flex:1 1 auto;padding:0 12px;font-size:19px} .zip .z-import-save .z-quiet{flex:none} .zip .z-import>.z-import-save:has(>p){flex-wrap:wrap;gap:8px 16px} .zip .z-import-save:has(>p) .z-btn{flex:1 1 0;min-width:0}
  /* 360px 화면에서도 "종합102호"가 한 줄에 들어가는 폭 */
  .zip .z-week{--hh:58px;grid-template-columns:17px repeat(var(--days),minmax(0,1fr));gap:0 2px} .zip .z-week-day li{left:1px;right:1px}
  .zip .z-week-hours span{font-size:13px;letter-spacing:-.04em;white-space:nowrap} .zip .z-week-day>b{font-size:15px}
  .zip .z-cls{padding:4px;gap:1px;border-radius:8px;line-height:1.22} .zip .z-cls strong{font-size:13px} .zip .z-cls span{font-size:13px;-webkit-line-clamp:3}
  .zip .z-termfields{grid-template-columns:minmax(0,1fr)} .zip .z-termdates{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px} .zip .z-termfields input{padding:0 6px 0 10px;font-size:16px}
  .zip .z-review-foot .z-jmade{margin-left:0}
  .zip .modal{padding:22px 18px} .zip .z-times input{padding:0 8px 0 12px;font-size:16px}
  .zip .z-ttcard .z-jcard-head{align-items:center} .zip .z-ttcard .z-jcard-head>:first-child{flex:1 1 0;min-width:min-content} .zip .z-ttcard .z-jcard-head .z-btn{min-height:46px;padding:0 16px;font-size:17px;white-space:nowrap}
}
/* 천과 지퍼의 색 */
.zip .z-up,.zip .z-dn,.zip .z-cloth{fill:var(--fabric)} .zip .z-tu,.zip .z-td,.zip .z-tape{stroke:var(--tape)} .zip .z-su,.zip .z-sd{stroke:var(--seam)} .zip .z-eu,.zip .z-ed,.zip .z-teeth{stroke:var(--teeth)} .zip .z-edge{stroke:var(--deep)} .zip .z-shade{stroke:var(--lining-shade)}
.zip .z-open{background:var(--lining)}
.zip .z-top,.zip .z-say,.zip .z-foot{color:var(--deep)}
.zip .z-btn.z-o{background:var(--navy);color:#fff} .zip .z-btn.z-o:hover{background:#235081}
.zip .z-did{background:#fff;color:var(--deep)} .zip .z-did:hover{background:var(--tape)}
.zip .z-first{background:var(--fabric);color:var(--deep)}
.zip .z-toast button{background:var(--orange)}
.zip .z-jobs{background:var(--sage-soft);color:var(--deep)} .zip .z-jobs .z-chips button{background:#fff;color:var(--deep)} .zip .z-jobs .z-chips button:hover{background:var(--tape)} .zip .z-jobs .z-chips button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-tip,.zip .z-ex{color:var(--deep)} .zip .z-list li{background:#fff} .zip .z-list li.z-fit{background:var(--orange)} .zip .z-need i{color:var(--soft)} .zip .z-need i.z-y{color:var(--deep)}
.zip .z-t-high{background:var(--orange);color:var(--deep)} .zip .z-t-high:before{border-color:#B9690F} .zip .z-t-high li span{color:#4A2C05} .zip .z-t-high li .z-hot{background:var(--deep);color:#fff}
.zip .z-t-low{background:#EADFC8} .zip .z-t-low:before{border-color:#C2A876} .zip .z-quick{background:var(--mist)}
/* 제목·버튼·큰 숫자는 장학닷컴과 같은 배스킨라빈스 R(굵기 한 가지라 크기로 강약을 준다) */
html body .zip :is(h1,h2,h3,.z-btn,.z-did,.z-opt,.z-obj span,.z-set strong,.z-peek dd,.z-versus strong,.z-receipt a strong,.z-got-list strong,.z-rail strong,.z-path ol strong,.z-slip>p strong,.z-slip:not(.z-slip-gaps) dt,.z-tier li b,.z-tier>header p,.z-grad span,.z-count input,.z-pane h2,.z-first h1),html body .zip :is(h1,h2,h3,.z-btn,.z-cnt,.z-vs-time strong) *{font-family:'BRR',"Wanted Sans Variable",sans-serif !important;font-weight:400;letter-spacing:-.005em;font-synthesis:none}
.zip .z-say h1,.zip .z-say .z-big{font-size:min(7.1vw,11.4svh,112px);line-height:1.15;letter-spacing:-.01em}
.zip .z-obj span{font-size:clamp(17px,1.75vw,27px)} .zip .z-btn{font-size:22px} .zip .z-start .z-btn{font-size:26px} .zip .z-did{font-size:21px} .zip .z-opt{font-size:23px}
.zip .z-tier h3 span{font-size:1.9em} .zip .z-t-high li b{font-size:clamp(27px,2.5vw,37px)} .zip .z-rail strong{font-size:24px} .zip .z-gr.z-in{font-size:27px}
@media (max-width:820px){.zip .z-say h1,.zip .z-say .z-big{font-size:min(10.7vw,6.9svh)} .zip .z-obj span{font-size:17px} .zip .z-start .z-btn{font-size:23px} .zip .z-opt{font-size:21px} .zip .z-three .z-opt,.zip .z-five .z-opt{font-size:18px} .zip .z-gr.z-in{font-size:18px} .zip .z-t-high li b{font-size:28px} .zip .z-head{background-size:100% calc(100% - 84px)}}
/* 손가락으로 쓰는 화면 */
/* 휴대폰에서 끝까지 당기면 문서 바탕이 비친다. 장학닷컴의 연두색 대신 천 색으로 */
html:has(.zip),body:has(.zip){background:#F3E8D2 !important}
.zip .z-tug{transition:opacity .15s} .zip .z-tugged .z-tug{opacity:0}
.zip{-webkit-tap-highlight-color:transparent}
.zip .z-chips button:active,.zip .z-seg button:active,.zip .z-count button:active,.zip .z-more:active{transform:scale(.96)}
.zip .z-more{display:none}
@media (hover:none){
.zip .z-opt:not([aria-pressed=true]):hover,.zip .z-count button:hover,.zip .z-did:hover{background:#fff}
.zip .z-pane .z-count button:hover{background:var(--mist)}
}
@media (max-width:820px){
.zip .z-quicklinks a{min-height:44px;font-size:16px} .zip .z-quicklinks{gap:0 16px}
.zip .z-me select{min-height:46px}
.zip .z-later{display:none !important}
.zip .z-more{display:block;width:100%;min-height:52px;margin-top:22px;border:0;border-radius:14px;background:rgba(255,255,255,.5);font-weight:750;font-size:18px}
.zip .z-tier:not(.z-t-high) h3 span{display:block;line-height:1.15}
.zip .z-ask h2{scroll-margin-top:14px}
.zip .z-typing{padding-bottom:46svh} .zip .z-typing .z-mine,.zip .z-typing .z-hint{display:none} .zip .z-typing .z-qbox{min-height:0}
}
.zip .z-bag,.zip .z-dock{display:none}
.zip .z-btn:disabled{opacity:.38;cursor:default;transform:none}
/* ─ 첫 화면(z-land): 약속·숫자 셋·단추 → 가방 그림 → 예시 카드 한 장 → 마지막 단추 ─ */
.zip.z-land{background:var(--fabric);color:var(--deep)}
.zip .z-lbar{display:flex;align-items:center;justify-content:space-between;gap:20px;max-width:calc(1300px + 2*var(--pad));margin:auto;padding:18px var(--pad) 0}
.zip .z-lbar img{width:clamp(128px,11vw,158px);height:auto}
.zip .z-hero{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:clamp(24px,4svh,44px) clamp(28px,4vw,72px);align-items:center;max-width:calc(1300px + 2*var(--pad));margin:auto;padding:clamp(24px,4svh,56px) var(--pad) clamp(40px,6svh,80px)}
.zip .z-hero h1{white-space:pre-line;font-size:clamp(40px,5.4vw,84px);line-height:1.14}
.zip .z-lead{font-size:clamp(18px,1.5vw,22px);font-weight:600;margin-top:16px;color:var(--soft);text-wrap:balance}
.zip .z-peek{margin-top:clamp(22px,3svh,34px);background:#fff;border-radius:22px;padding:14px 18px 16px;box-shadow:0 0 0 2px var(--line)}
.zip .z-tag{display:inline-block;font-size:14px;font-weight:750;background:var(--mist);border-radius:999px;padding:3px 11px}
.zip .z-peek dl{display:grid;grid-template-columns:minmax(max-content,1.2fr) repeat(2,minmax(max-content,1fr));gap:10px;margin-top:10px}
.zip .z-peek dl div{min-width:0}
.zip .z-peek dt{font-size:15px;font-weight:650;color:var(--soft)}
.zip .z-peek dd{margin:0;font-size:clamp(26px,2.6vw,38px);line-height:1.15;white-space:nowrap}
.zip .z-cta{display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;margin-top:clamp(18px,2.6svh,28px)}
.zip .z-cta .z-btn{min-height:64px;padding:0 34px}
.zip .z-cta p{font-size:16px;font-weight:650;color:var(--soft)}
.zip .z-cta .z-btn.z-line{border:0;background:transparent;color:var(--navy);box-shadow:inset 0 0 0 2px var(--navy)}
.zip .z-cta .z-btn.z-line:hover{background:rgba(255,255,255,.6)}
/* 데모 단추를 누르고 기다리는 동안. 코드가 다 오기 전에 누른 것(html[data-demo-tap="early"])도 같은 모습이다(lib/demo-tap.ts) */
.zip [data-demo-open]{position:relative;overflow:hidden}
.zip [data-demo-open] .z-wait{display:none}
html[data-demo-tap="early"] .zip [data-demo-open] span,.zip [data-demo-open][aria-busy="true"] span{display:none}
html[data-demo-tap="early"] .zip [data-demo-open] .z-wait,.zip [data-demo-open][aria-busy="true"] .z-wait{display:inline}
html[data-demo-tap="early"] .zip .z-cta [data-demo-open],.zip .z-cta [data-demo-open][aria-busy="true"]{opacity:1;background:rgba(255,255,255,.6);cursor:progress}
html[data-demo-tap="early"] .zip [data-demo-open]::after,.zip [data-demo-open][aria-busy="true"]::after{content:"";position:absolute;left:0;bottom:0;width:40%;height:6px;background:var(--orange);animation:z-wait 1.2s linear infinite}
@keyframes z-wait{from{transform:translateX(-100%)}to{transform:translateX(250%)}}
@media (prefers-reduced-motion:reduce){html .zip [data-demo-open]::after{width:100%!important;animation:none!important}}
/* 기존 방식과 비교: 가방 아래 한 줄. 좁은 화면에서는 가방이 아래 주황과 이어지게 가방보다 먼저 온다 */
.zip .z-versus{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:12px 16px}
.zip .z-versus>div{border-radius:22px;padding:18px clamp(18px,1.9vw,26px)}
.zip .z-versus strong{display:block;font-size:28px;font-weight:400;line-height:1.3}
.zip .z-versus p{margin-top:4px;font-size:17px;font-weight:600;line-height:1.5;text-wrap:balance}
.zip .z-vs-old{background:var(--tape)}
.zip .z-vs-old p{color:var(--soft)}
.zip .z-vs-old ul{list-style:none;padding:0;margin-top:12px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.zip .z-vs-old li{display:flex;align-items:center;min-height:46px;padding:6px 10px;border-radius:10px;background:#fff;font-size:15px;font-weight:650;line-height:1.3}
.zip .z-vs-new{display:grid;grid-template-columns:auto minmax(0,1fr);gap:22px;align-items:center;background:#fff;box-shadow:0 0 0 2px var(--line)}
.zip .z-vs-new img{width:auto;height:148px;filter:drop-shadow(0 3px 0 rgba(16,42,70,.16))}
.zip .z-versus .z-vs-time{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:14px 34px;align-items:center;background:#fff;box-shadow:0 0 0 2px var(--line)}
.zip .z-vs-time p a{white-space:nowrap}
.zip .z-vs-time dl{display:grid;gap:8px}
.zip .z-vs-time dl>div{display:grid;grid-template-columns:80px minmax(0,1fr);align-items:center;gap:12px}
.zip .z-vs-time dt{font-size:16px;font-weight:650;line-height:1.3}
.zip .z-vs-time dd{display:flex;align-items:center;gap:10px;margin:0}
.zip .z-vs-time dd i{flex:0 1 0;height:26px;border-radius:8px;background:var(--seam)} .zip .z-vs-time dd b{flex:0 0 auto;font-size:18px;font-weight:750}
.zip .z-vs-time dl>div:last-child i{background:var(--orange)}
.zip .z-versus .z-vs-note{grid-column:1/-1;margin:0;font-size:15px;font-weight:550;color:var(--soft)}
/* 열린 가방: 칸 너비(cqw)에 맞춰 그림이 같이 커진다. 바탕과 같은 색이라 잘린 상자처럼 보이지 않게, 윗천을 밝게 하고 네 모서리를 둥글린다 */
.zip .z-bag{display:block;position:relative;container-type:inline-size;aspect-ratio:10/7;background:var(--lining);border-radius:46px;box-shadow:0 0 0 2px var(--line),0 18px 40px rgba(16,42,70,.12);overflow:hidden}
.zip .z-bag .z-cloth{fill:var(--tape)}
.zip .z-bag>img{position:absolute;height:auto;filter:drop-shadow(0 3px 0 rgba(16,42,70,.2))}
.zip .z-in-credits{width:24%;left:5%;top:27%;transform:rotate(-7deg)} .zip .z-in-career{width:25%;left:38%;top:18%;transform:rotate(3deg)} .zip .z-in-calendar{width:21%;left:75%;top:50%;transform:rotate(8deg)}
.zip .z-in-books{width:29%;left:12%;top:52%;transform:rotate(-3deg)} .zip .z-in-coins{width:26%;left:46%;top:51%;transform:rotate(4deg)}
.zip .z-mouth{position:absolute;inset:0}
/* 지퍼는 변수 두 개로 움직인다. --zip: 손잡이가 간 만큼(0 왼쪽 끝, 1 오른쪽 끝), --drop: 아래 천이 내려앉은 만큼. 둘 다 1이면 다 열린 모습 */
@property --zip{syntax:"<number>";inherits:true;initial-value:1}
@property --drop{syntax:"<number>";inherits:true;initial-value:1}
.zip .z-lip{position:absolute;left:0;top:0;width:100%;max-width:none;height:auto}
.zip .z-lip .z-seam{stroke:var(--seam)}
.zip .z-hang{position:absolute;left:89%;top:19.5cqw;width:15.5cqw;margin:-5.5cqw 0 0 -7.75cqw}
.zip .z-hang svg{width:100%;height:auto;overflow:visible}
.zip .z-hang .z-tab{transform-origin:48px 42px}
/* 아래 천은 다 사라지지 않고 가방 밑에 지퍼가 조금 남는다 */
.zip .z-low{transform:translateY(33.2cqw)}
@supports (stroke-dasharray:calc(7px/.5)){
.zip .z-bag{--zip:1;--drop:1;--open:calc(.1 + .9*var(--zip))}
/* 벌어진 입은 왼쪽 끝에서 손잡이까지 같은 모양으로 커진다. 선 굵기와 이빨 크기는 커진 만큼 나눠서 늘 같다. 간격은 선이 시작하는 오른쪽 끝(4314)에 맞춰야 닫힌 이빨이 밀리지 않는다 */
.zip .z-lip .z-grow{transform:scale(var(--open));transform-origin:-14px 71px}
.zip .z-lip .z-shade{stroke-width:calc(34px/var(--open))}
.zip .z-lip .z-tape{stroke-width:calc(26px/var(--open))}
.zip .z-lip .z-seam{stroke-width:calc(2px/var(--open));stroke-dasharray:calc(9px/var(--open)) calc(7px/var(--open));stroke-dashoffset:-4314px}
.zip .z-lip .z-teeth{stroke-width:calc(14px/var(--open));stroke-dasharray:calc(7px/var(--open));stroke-dashoffset:-4314px}
.zip .z-low .z-teeth{stroke-dashoffset:calc(7px/var(--open) - 4314px)}
.zip .z-low{transform:translateY(calc(var(--drop)*33.2cqw))}
.zip .z-hang{transform:translateX(calc((var(--open) - 1)*92.8cqw))}
}
/* 처음 한 번: 손잡이를 당겨 연다. 코드가 붙으면 가방이 화면에 보일 때 열고(HeroBag), 코드가 늦으면 BAG_WAIT 뒤에 저절로 열린다 */
@media (prefers-reduced-motion:no-preference){
.zip .z-bag{animation:z-unzip 1.1s cubic-bezier(.5,.05,.35,1) ${BAG_WAIT}ms backwards,z-drop .62s cubic-bezier(.45,0,.25,1.18) ${BAG_WAIT + 780}ms backwards}
.zip .z-hang .z-tab{animation:z-tug ${BAG_MOVE}ms linear ${BAG_WAIT}ms backwards}
}
@keyframes z-unzip{from{--zip:0}}
@keyframes z-drop{from{--drop:0}}
@keyframes z-tug{0%{transform:none;animation-timing-function:ease-out}10%{transform:rotate(-56deg)}46%{transform:rotate(-50deg);animation-timing-function:ease-in}58%{transform:rotate(20deg);animation-timing-function:ease-in-out}70%{transform:rotate(-13deg);animation-timing-function:ease-in-out}81%{transform:rotate(7deg);animation-timing-function:ease-in-out}91%{transform:rotate(-3deg);animation-timing-function:ease-in-out}to{transform:none}}
/* 예시 카드 한 장: 가방 안(주황)에 든 것 */
.zip .z-demo{background:var(--lining);padding:clamp(48px,7vw,104px) var(--pad)}
.zip .z-demo-in{max-width:860px;margin:auto}
.zip .z-demo h2{font-size:clamp(30px,3.6vw,52px);line-height:1.3}
/* 예시 문장 속 전공·학년: 글자처럼 밑줄만 두고, 목록은 사이트 드롭다운(.dd)을 쓴다 */
.zip .z-pick .dd{display:inline-block;width:auto;min-width:0;max-width:100%;margin:0;vertical-align:baseline}
.zip .z-pick .dd-btn{display:inline-flex;gap:.35em;width:auto;max-width:100%;min-height:44px;padding:0 .1em;border:0;border-bottom:2px solid var(--deep);border-radius:0;background:none;color:inherit;font:inherit;letter-spacing:inherit}
.zip .z-pick .dd-btn:focus-visible{outline:3px solid var(--deep);outline-offset:3px;border-radius:6px}
.zip .z-pick .dd-tri{width:.55em;height:.55em;color:var(--deep)}
.zip .z-pick .dd-panel{font-size:18px;font-weight:700;line-height:1.4}
.zip .z-pick .dd-opt{display:flex;align-items:center;min-height:48px;padding:8px 16px;white-space:nowrap}
.zip .z-receipt{list-style:none;padding:0;margin-top:clamp(22px,3vw,36px);background:var(--tape);border-radius:28px;overflow:hidden}
.zip .z-receipt>li+li{border-top:2px dashed var(--line)}
.zip .z-receipt a{display:grid;grid-template-columns:clamp(56px,6vw,76px) minmax(0,1fr);gap:18px;align-items:center;min-height:100px;padding:14px clamp(16px,2.4vw,30px);text-decoration:none;color:inherit}
.zip .z-receipt a:hover{background:rgba(255,255,255,.6)}
.zip .z-receipt a:hover em{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:5px}
.zip .z-receipt a img{width:100%;height:auto;max-height:66px;object-fit:contain;filter:drop-shadow(0 2px 0 rgba(16,42,70,.18))}
.zip .z-receipt a>span{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 16px;align-items:center}
.zip .z-receipt a em{font-style:normal;font-size:clamp(18px,1.5vw,20px);font-weight:750;line-height:1.35;text-wrap:balance}
.zip .z-receipt a>span i{grid-row:2;font-style:normal;font-size:16px;font-weight:550;color:var(--soft);line-height:1.4}
.zip .z-receipt a strong{grid-column:2;grid-row:1/3;font-size:clamp(26px,2.5vw,34px);line-height:1.2;text-align:right;white-space:nowrap}
.zip .z-demo-head .z-pick{margin-top:14px;font-size:clamp(21px,2vw,26px);font-weight:700;line-height:1.5}
.zip .z-sub{text-align:center;font-size:clamp(18px,1.6vw,21px);font-weight:550;color:var(--soft);max-width:32em;margin:18px auto 0;padding:0 var(--pad);text-wrap:balance}
.zip .z-why b{font-weight:850}
.zip .z-find .z-q{font-weight:650;margin:26px 0 12px}
.zip .z-find .z-chips button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-find .z-src{margin-top:14px}
.zip .z-jobs .z-act{margin-top:20px}
.zip .z-dl h2{font-size:clamp(32px,3.7vw,54px)}
.zip .z-dl .z-sub{text-align:left;padding:0;margin:14px 0 18px}
.zip .z-dl .z-src{margin-top:10px}
.zip .z-safe{list-style:none;padding:0;margin-top:30px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.zip .z-safe li{border-top:3px solid var(--deep);padding:16px 4px 0;font-size:19px;font-weight:600;line-height:1.5}
.zip .z-credits .z-pile span{height:calc(var(--c)*8px)}
.zip .z-demo .z-note{margin-top:16px;font-size:16px;font-weight:600}
/* 마지막 칸: 첫 화면에서 연 가방 속(주황). 위아래에 지퍼 이빨이 있고, 빈칸 카드는 첫 화면 숫자 카드와 같은 모양이라 "이제 내 차례"가 눈에 보인다 */
.zip .z-end{position:relative;overflow:hidden;text-align:center;background:var(--lining);padding:clamp(56px,7vw,104px) var(--pad)}
.zip .z-end:before,.zip .z-end:after{content:"";position:absolute;left:0;right:0;top:0;height:14px;background:repeating-linear-gradient(90deg,var(--teeth) 0 7px,transparent 7px 14px) 0 0/100% 7px no-repeat,repeating-linear-gradient(90deg,transparent 0 7px,var(--teeth) 7px 14px) 0 100%/100% 7px no-repeat}
.zip .z-end:after{top:auto;bottom:0}
.zip .z-end h2{font-size:clamp(34px,4.6vw,66px)} .zip .z-end h2 span{display:inline-block}
.zip .z-end>p{max-width:30em;margin:16px auto 0;font-weight:600;text-wrap:balance}
.zip .z-end>p span{display:block}
.zip .z-end .z-blank{max-width:600px;margin:24px auto 0;text-align:left;box-shadow:none}
.zip .z-blank dd i{display:inline-grid;place-items:center;min-width:1.35em;height:1.2em;margin-right:5px;border:2px dashed var(--navy);border-radius:10px;background:var(--mist);font-style:normal}
.zip .z-end .z-cta{justify-content:center}
.zip .z-end-art img{height:auto;filter:drop-shadow(0 3px 0 rgba(16,42,70,.2))}
@media (min-width:1081px){
.zip .z-end-art{position:absolute;inset:0;max-width:1500px;margin:auto;pointer-events:none}
.zip .z-end-art img{position:absolute}
.zip .z-out-credits{width:11%;left:7.5%;top:14%;transform:rotate(-9deg)} .zip .z-out-books{width:13.5%;left:4.5%;top:55%;transform:rotate(5deg)}
.zip .z-out-career{width:11%;right:8%;top:11%;transform:rotate(6deg)} .zip .z-out-coins{width:11.5%;right:3.5%;top:40%;transform:rotate(-5deg)} .zip .z-out-calendar{width:10.5%;right:8.5%;top:66%;transform:rotate(7deg)}
}
@media (max-width:1080px){
.zip .z-end-art{display:flex;justify-content:center;align-items:flex-end;gap:4px;margin-bottom:18px}
.zip .z-end-art img{width:clamp(48px,16.4vw,100px)}
.zip .z-end-art img:nth-child(odd){transform:rotate(-7deg)} .zip .z-end-art img:nth-child(even){transform:translateY(-8px) rotate(6deg)}
}
/* ─ 시작 질문(z-onboard): 한 화면에 질문 하나 ─ */
.zip.z-onboard{background:var(--lining);min-height:100vh;min-height:100svh;color:var(--deep)}
.zip .z-on-top{display:flex;align-items:center;justify-content:space-between;background:var(--fabric);padding:18px max(var(--pad),calc((100% - 1300px)/2)) 12px}
.zip .z-on-top:after{content:"";position:absolute;left:0;right:0;top:100%;height:14px;background:repeating-linear-gradient(90deg,var(--teeth) 0 7px,transparent 7px 14px) 0 0/100% 7px no-repeat,repeating-linear-gradient(90deg,transparent 0 7px,var(--teeth) 7px 14px) 0 100%/100% 7px no-repeat}
.zip .z-on-top{position:relative}
.zip .z-on-top img{width:clamp(128px,11vw,158px);height:auto}
.zip .z-on-later{min-height:44px;display:flex;align-items:center;font-weight:700;text-underline-offset:5px}
.z-onboard .z-on{max-width:760px;margin:auto;padding:30px var(--pad) 40px}
.zip .z-on-prog{list-style:none;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.zip .z-on-prog li{text-align:center;padding:8px 2px 6px;border-radius:14px;border-bottom:4px solid transparent}
.zip .z-on-prog img{width:100%;max-width:64px;height:46px;object-fit:contain;margin:0 auto;filter:grayscale(1) contrast(.8);opacity:.42;transition:filter .3s,opacity .3s}
.zip .z-on-prog .z-lit img{filter:drop-shadow(0 2px 0 rgba(16,42,70,.2));opacity:1}
.zip .z-on-prog span{display:block;font-size:13px;font-weight:700;margin-top:4px;white-space:nowrap;letter-spacing:-.03em}
.zip .z-on-prog .z-cur{background:rgba(255,255,255,.35);border-bottom-color:var(--deep)}
.zip .z-on-prog .z-skip-step span{opacity:.6}
.zip .z-on-q{margin-top:clamp(20px,4svh,40px)}
.zip .z-on-count{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.zip .z-on-q h1{font-size:clamp(32px,4.2vw,52px);line-height:1.18;margin-top:4px;outline:0}
.zip .z-on-q .z-hint{margin-top:8px}
.zip .z-on-body{margin-top:6px} .zip .z-on-body input{scroll-margin-top:10px}
.zip .z-on-sub{font-size:18px;margin:22px 0 8px}
.zip .z-on-years button,.zip .z-on-pick button{background:#fff}
.zip .z-on-years button[aria-pressed=true],.zip .z-on-pick button[aria-pressed=true]{background:var(--navy);color:#fff}
.zip .z-on-note{font-size:16px;font-weight:600;margin-top:12px}
.zip .z-on-act{display:flex;flex-wrap:wrap;align-items:center;gap:6px 24px;margin-top:26px}
.zip .z-on-act .z-btn{min-width:180px;min-height:62px;border:0}
.zip .z-on-safe{margin-top:34px;font-size:15px;font-weight:600;opacity:.85}
/* 끝 화면: 지금 아는 것(흰 칸)과 더 넣으면 열리는 것(점선 칸) */
.zip .z-got-list,.zip .z-lock-list{list-style:none;padding:0;display:grid;gap:8px;margin-top:18px}
.zip .z-got-list li,.zip .z-lock-list a{display:grid;grid-template-columns:52px minmax(0,1fr);gap:14px;align-items:center;border-radius:18px;padding:12px 16px}
.zip .z-got-list li{background:#fff}
.zip .z-got-list img,.zip .z-lock-list img{width:100%;height:46px;object-fit:contain}
.zip .z-got-list span{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0 12px;align-items:baseline}
.zip .z-got-list em{font-size:16px;font-weight:700} .zip .z-got-list strong{font-size:26px;line-height:1.2;text-align:right;white-space:nowrap}
.zip .z-got-list i{grid-column:1/-1;text-align:right;font-size:14px;font-weight:550;color:var(--soft)}
.zip .z-lock-list a{text-decoration:none;color:inherit;background:rgba(255,255,255,.28);border:2px dashed rgba(16,42,70,.45);padding:10px 14px}
.zip .z-lock-list a:hover{background:rgba(255,255,255,.5)}
.zip .z-lock-list img{filter:brightness(0);opacity:.32}
.zip .z-lock-list span{display:grid;gap:2px}
.zip .z-lock-list strong{font-size:18px;line-height:1.3}
.zip .z-lock-list i{font-size:15px;font-weight:750;text-decoration:underline;text-underline-offset:4px}
.zip .z-on-peek .z-on-act .z-skipq{text-align:center}
.zip .z-took{margin-top:10px;font-size:18px;font-weight:600;line-height:1.55;text-wrap:balance} .zip .z-took b{font-weight:850;white-space:nowrap}
/* ─ 내 대학생활: 채운 정도와 다음에 넣을 것 ─ */
/* 내 정보 안내: 무엇을 넣으면 무엇이 좋아지는지 한 장의 카드로 */
.zip .z-fill{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:6px 20px;max-width:1300px;margin:8px max(var(--pad),calc((100% - 1300px)/2)) 0;padding:16px 22px;background:#fff;border-radius:22px;box-shadow:0 0 0 2px var(--line),0 10px 24px rgba(16,42,70,.08)}
.zip .z-fill>img{width:64px;height:auto}
.zip .z-fill:not(:has(>img)){grid-template-columns:minmax(0,1fr)}
.zip .z-fill-step{display:flex;align-items:center;gap:10px;font-size:15px;font-weight:700;color:var(--soft)}
.zip .z-fill-bar{display:inline-flex;gap:4px}
.zip .z-fill-bar i{width:22px;height:8px;border-radius:4px;background:var(--line)}
.zip .z-fill-bar i.z-filled{background:var(--orange)}
.zip .z-fill-main{margin-top:4px;font-size:clamp(19px,1.6vw,22px);font-weight:800;line-height:1.4;color:var(--deep);text-wrap:balance}
.zip .z-fill .z-btn{min-height:52px;padding:0 24px;font-size:18px;white-space:nowrap}
.zip .z-rail a.z-need strong,.zip .z-rail a.z-part strong{color:var(--soft)}
.zip .z-rail a.z-need strong{font-size:18px}
@media (max-width:1080px){
.zip .z-hero{grid-template-columns:minmax(0,1fr)}
.zip .z-hero .z-bag{max-width:560px;width:100%;justify-self:center;order:2}
.zip .z-versus{order:1}
}
@media (max-width:820px){
.zip .z-lbar{padding-top:14px}
.zip .z-hero{padding:16px var(--pad) 0;gap:24px}
.zip .z-hero h1{font-size:min(10.6vw,52px)}
.zip .z-lead{font-size:17px;margin-top:10px}
.zip .z-peek{margin-top:18px;padding:12px 14px 14px}
.zip .z-peek dl{grid-template-columns:auto auto auto;justify-content:space-between;gap:8px} .zip .z-peek dt{font-size:13px} .zip .z-peek dd{font-size:min(6.1vw,30px)}
.zip .z-cta{margin-top:16px}
.zip .z-cta .z-btn{width:100%;min-height:58px}
.zip .z-cta p{width:100%;text-align:center;font-size:15px}
.zip .z-versus{grid-template-columns:minmax(0,1fr);gap:10px}
.zip .z-versus .z-vs-time{grid-template-columns:minmax(0,1fr);gap:12px}
.zip .z-versus>div{padding:14px 16px}
.zip .z-versus strong{font-size:23px} .zip .z-versus p{font-size:16px}
.zip .z-vs-old ul{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px} .zip .z-vs-old li{min-height:40px}
.zip .z-vs-new{gap:14px} .zip .z-vs-new img{height:104px}
.zip .z-demo{padding-top:8px}
.zip .z-demo h2{font-size:min(8vw,40px)}
.zip .z-receipt{border-radius:22px}
.zip .z-receipt a{grid-template-columns:46px minmax(0,1fr);gap:12px;min-height:88px;padding:12px 14px}
.zip .z-receipt a em{font-size:17px} .zip .z-receipt a strong{font-size:24px} .zip .z-receipt a>span i{font-size:15px}
.zip .z-demo-head .z-pick{font-size:20px}
.zip .z-safe{grid-template-columns:minmax(0,1fr);gap:18px} .zip .z-safe li{font-size:17px;padding:12px 2px 0}
.zip .z-sub{font-size:17px}
.zip .z-end{padding-bottom:84px}
.zip .z-dock{display:block;position:fixed;z-index:15;left:var(--pad);right:var(--pad);bottom:max(14px,env(safe-area-inset-bottom));transform:translateY(120px);visibility:hidden;transition:transform .28s cubic-bezier(.2,.8,.2,1),visibility .28s}
.zip.z-docked .z-dock{transform:none;visibility:visible}
.zip .z-dock .z-btn{width:100%;min-height:54px;font-size:20px;box-shadow:0 0 0 3px var(--tape),0 8px 20px rgba(16,42,70,.24)}
.zip .z-on-prog{gap:4px} .zip .z-on-prog img{height:36px} .zip .z-on-prog span{font-size:13px}
.zip .z-on-q h1{font-size:min(8.4vw,38px)}
.zip .z-on-act{flex-direction:column;align-items:stretch;gap:4px}
.zip .z-on-act .z-btn{width:100%}
.zip .z-on-act .z-skipq,.zip .z-on-act .z-back{align-self:center}
/* 끝 화면: "다 열기" 단추를 엄지 자리에 붙여 둔다 */
.zip .z-on-peek .z-on-act{position:sticky;bottom:0;z-index:2;margin:6px calc(-1*var(--pad)) 0;padding:22px var(--pad) max(12px,env(safe-area-inset-bottom));background:linear-gradient(rgba(242,161,54,0),var(--lining) 26%)}
.zip .z-fill{grid-template-columns:48px minmax(0,1fr);padding:14px 16px;gap:4px 12px;margin:8px var(--pad) 0} .zip .z-fill>img{width:48px} .zip .z-fill-main{font-size:18px} .zip .z-fill .z-btn{grid-column:1/-1;width:100%;margin-top:8px}
/* 내 대학생활: 할 일이 먼저 보이게 학점 지퍼 대신 이빨 한 줄만 */
.zip .z-grad{display:none} .zip .z-head{background:var(--fabric);margin-bottom:22px}
.zip .z-head:after{content:"";display:block;height:14px;margin-bottom:-7px;background:repeating-linear-gradient(90deg,var(--teeth) 0 7px,transparent 7px 14px) 0 0/100% 7px no-repeat,repeating-linear-gradient(90deg,transparent 0 7px,var(--teeth) 7px 14px) 0 100%/100% 7px no-repeat}
}
.zip .z-seg button[role=tab][aria-selected=true]{background:var(--navy);color:#fff}
.zip .z-copy{font-size:14px;opacity:.75;width:100%}
/* 넓은 화면: 예시 칸을 두 칸으로(왼쪽 제목, 오른쪽 카드) */
@media (min-width:1081px){
.zip .z-demo-in{max-width:1300px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-areas:"head card" "note card";grid-template-rows:auto 1fr;column-gap:clamp(40px,5vw,88px);align-items:start}
.zip .z-demo-head{grid-area:head} .zip .z-demo h2{font-size:clamp(34px,3.3vw,50px)}
.zip .z-demo .z-note{grid-area:note}
.zip .z-receipt{grid-area:card;margin-top:0}
}
/* 첫 화면 칸 간격: 설명 한 칸이 한 화면 안에 들어오게 위아래 여백과 그림을 줄인다 */
.zip.z-land .z-demo{padding-top:clamp(40px,5vw,72px);padding-bottom:clamp(40px,5vw,72px)}
.zip.z-land :is(.z-credits,.z-find,.z-jobs,.z-days){padding-top:clamp(44px,5.4vw,84px);padding-bottom:clamp(28px,3.4vw,52px)}
.zip.z-land .z-no{padding-top:clamp(48px,6vw,96px);padding-bottom:clamp(48px,6vw,96px)}
.zip.z-land .z-no h2{font-size:clamp(32px,4.4vw,64px)}
.zip.z-land .z-end{padding-top:clamp(48px,6vw,96px)}
/* 누가 무엇을 하는지: 실제 공지 하나를 영수증처럼 펼쳐 규칙·AI·사람이 한 일을 보여 준다. 아래는 장학팀이 쓰는 화면 */
.zip .z-how{background:var(--navy);color:#fff;padding:clamp(56px,6.6vw,104px) var(--pad) clamp(28px,3.4vw,52px)}
.zip .z-how .z-in{max-width:1300px;margin:auto;display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:clamp(36px,5vw,84px);align-items:center} .zip .z-how .z-in+.z-in{margin-top:clamp(56px,6.4vw,100px)}
.zip .z-how h2{font-size:clamp(36px,4.3vw,62px);line-height:1.2} .zip .z-how h2 span{display:block}
.zip .z-how h3{font-size:clamp(27px,2.9vw,40px);line-height:1.28;word-break:keep-all;text-wrap:balance}
.zip .z-how .z-in>div>p{max-width:27em;margin-top:16px;font-size:18px;font-weight:550;line-height:1.65;color:#DCE6EF} .zip .z-how .z-src{margin-top:12px} .zip.z-land .z-how .z-btn{margin-top:22px;background:var(--orange);color:var(--deep)} .zip.z-land .z-how .z-btn:hover{background:#FFBA5E}
.zip .z-slip{overflow:hidden;border-radius:28px;background:var(--tape);color:var(--deep)}
.zip .z-how .z-in>.z-slip>p{max-width:none;margin:0;padding:22px clamp(18px,2.2vw,30px) 18px;color:inherit;line-height:1.4}
.zip .z-slip>p strong{display:block;font-size:24px;line-height:1.35} .zip .z-slip>p span{font-size:16px;color:var(--soft)}
.zip .z-slip dl>div{display:grid;grid-template-columns:62px minmax(0,1fr);gap:6px 14px;padding:16px clamp(18px,2.2vw,30px);border-top:2px dashed var(--line)}
.zip .z-slip dt{font-size:22px;line-height:1.35} .zip .z-slip dd{margin:0;font-size:18px;font-weight:650;line-height:1.5}
.zip .z-slip dd b{font-weight:inherit} .zip .z-slip dd span{display:block;margin-top:2px;font-size:16px;font-weight:550;color:var(--soft)} .zip .z-slip dd a{display:inline-flex;align-items:center;min-height:44px;margin:-8px 0;text-underline-offset:4px}
.zip .z-slip-gaps dl>div{grid-template-columns:minmax(0,1fr) auto;align-items:center;padding-top:11px;padding-bottom:11px} .zip .z-slip-gaps dt{font-size:18px;font-weight:650} .zip .z-slip-gaps dd{font-weight:750}
@media (max-width:820px){
.zip .z-how .z-in{grid-template-columns:minmax(0,1fr);gap:26px} .zip .z-how .z-btn{width:100%}
.zip .z-slip{border-radius:22px} .zip .z-slip dl>div{grid-template-columns:50px minmax(0,1fr)} .zip .z-slip>p strong{font-size:21px} .zip .z-slip dt{font-size:20px} .zip .z-slip dd{font-size:17px}
.zip .z-slip-gaps dl>div{grid-template-columns:minmax(0,1fr) auto} .zip .z-slip-gaps dt{font-size:17px}
}
.zip.z-land .z-stick{width:clamp(84px,7.4vw,112px);margin-bottom:12px}
/* 누르는 자리는 가로세로 44px 이상 */
.zip.z-land .z-lbar a{min-width:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center}
.zip.z-land .z-lbar>a{justify-content:flex-start}
.zip.z-land footer a{min-width:44px}
.zip.z-land .z-credits h2{font-size:clamp(36px,4.8vw,68px)}
.zip.z-land .z-plan{margin-top:22px}
.zip.z-land .z-terms{margin-top:22px}
.zip.z-land .z-credits .z-pile span{height:calc(var(--c)*6px)}
.zip.z-land .z-find .z-q,.zip.z-land .z-jl .z-q{margin:18px 0 10px}
.zip.z-land .z-tip{margin-top:18px;min-height:0}
.zip.z-land .z-days ul{min-height:0;margin:18px 0 8px}
.zip.z-land .z-tier{padding:24px 28px 26px}
/* 장학금 판은 첫 화면에선 몇 개만, 나머지는 "더 보기" */
.zip.z-land .z-later{display:none !important}
.zip.z-land .z-more{display:block;width:100%;min-height:48px;margin-top:14px;border:0;border-radius:14px;background:rgba(255,255,255,.5);font-weight:750;font-size:17px}
.zip .z-nw{white-space:nowrap}
@media (min-width:1081px){
.zip.z-land .z-find h2{font-size:clamp(32px,2.9vw,44px)}
.zip.z-land .z-find .z-in{grid-template-columns:minmax(0,4fr) minmax(0,8fr);align-items:start}
.zip.z-land .z-fits{min-height:0}
}
/* 다음 칸으로 가는 단추 */
.zip .z-next{display:flex;align-items:center;justify-content:center;gap:10px;width:max-content;max-width:100%;min-height:48px;margin:clamp(22px,3vw,40px) auto 0;padding:0 22px;border-radius:999px;border:2px solid currentColor;font-weight:750;font-size:17px;text-decoration:none;color:inherit;opacity:.85}
.zip .z-next:hover{opacity:1;background:rgba(255,255,255,.35)}
.zip .z-next i{width:10px;height:10px;border:solid currentColor;border-width:0 2.5px 2.5px 0;transform:translateY(-3px) rotate(45deg)}
.zip .z-cta .z-peek-next{margin:0;border-width:0;padding:0 6px;min-height:44px;font-size:16px;text-decoration:underline;text-underline-offset:5px}
.zip .z-cta .z-peek-next i{width:8px;height:8px}
/* 칸이 화면에 들어올 때 살짝 떠오른다(손으로 내릴 때만, 스크롤을 붙잡지 않는다) */
.zip.z-rise main>section:not(.z-hero)>*{transition:opacity .6s ease,transform .7s cubic-bezier(.2,.8,.2,1)}
.zip.z-rise main>section:not(.z-hero):not(.z-seen)>*{opacity:0;transform:translateY(36px)}
@media (max-width:820px){
.zip.z-land :is(.z-credits,.z-find,.z-jobs,.z-days){padding-top:44px;padding-bottom:28px}
.zip.z-land .z-no{padding-top:48px;padding-bottom:48px}
.zip.z-land .z-stick{width:84px}
.zip.z-land .z-credits h2{font-size:min(9.4vw,40px)}
.zip.z-land .z-cta .z-peek-next{margin:2px auto 0}
.zip.z-mypage .z-bar{padding-top:14px}
.zip.z-land .z-days .z-desk{display:none}
.zip.z-land .z-tier{padding:20px 18px 22px}
.zip.z-land .z-find .z-fits{gap:16px}
}
/* 학기 상자 속 과목 이름이 길면 칸 밖으로 튀어나오지 않고 줄을 바꾼다. 상자는 글이 들어갈 만큼 늘어난다 */
.zip .z-pile span{white-space:normal;word-break:keep-all;overflow-wrap:anywhere;height:auto;min-height:max(42px,calc(var(--c)*17px));padding-bottom:8px}
.zip .z-credits .z-pile span{min-height:max(42px,calc(var(--c)*8px))}
.zip.z-land .z-credits .z-pile span{min-height:max(42px,calc(var(--c)*6px))}
/* 상·중·하 판: 개수는 크게, 모바일에선 세 판을 같은 모양으로. 판 너비(cqw)에 맞춰야 옆에 메뉴가 있는 내 대학생활에서도 글자가 눌리지 않는다 */
.zip .z-tier{container-type:inline-size}
.zip .z-tier>header .z-cnt{display:flex;align-items:baseline;gap:2px;margin-left:auto;padding:6px 16px;border-radius:999px;background:rgba(255,255,255,.55);color:var(--deep);font-size:18px;line-height:1}
.zip .z-tier>header .z-cnt b{font-size:34px;font-weight:850;line-height:1}
@media (max-width:820px){
.zip .z-fits{gap:20px}
.zip .z-fits .z-tier>header{display:grid;grid-template-columns:84px minmax(0,1fr) auto;align-items:center;gap:12px;flex-wrap:nowrap}
.zip .z-fits .z-tier>header img{width:84px;margin:-26px 0 -4px -6px}
.zip .z-fits .z-tier h3{font-size:17px;line-height:1.3}
.zip .z-fits .z-tier h3 span{display:block;font-size:42px;line-height:1.05;margin:0}
.zip .z-fits .z-tier>header .z-cnt{padding:6px 14px;font-size:16px}
.zip .z-fits .z-tier>header .z-cnt b{font-size:30px}
.zip .z-fits .z-tier ul{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;margin-top:18px}
.zip .z-fits .z-tier li{display:grid;grid-template-columns:minmax(0,1fr);gap:2px;padding-top:16px;border-top:2px dashed rgba(16,42,70,.22)}
.zip .z-fits .z-tier li:first-child{padding-top:0;border-top:0}
.zip .z-fits .z-tier li b{order:0;font-size:23px;font-weight:850;text-align:left}
.zip .z-fits .z-tier li strong{order:1;font-size:17px;font-weight:700;text-align:left;margin:0}
.zip .z-fits .z-tier li span{display:block;order:2;font-size:15px;color:inherit}
.zip .z-fits .z-tier li em{order:3;grid-column:auto;font-size:15px}
.zip .z-fits .z-tier .z-none{margin-top:16px;font-size:17px}
}
/* "2개"처럼 붙여 읽는 말은 숫자와 글자 크기를 같게 하고, 강조는 굵기로 준다 */
.zip.z-land .z-fits .z-tier>header .z-cnt,.zip.z-land .z-fits .z-tier>header .z-cnt b{font-size:24px;line-height:1.1}
.zip.z-land .z-fits .z-tier>header .z-cnt{font-weight:600}
/* 휴대폰 첫 화면: 가방, 예시 숫자, 단추 두 개가 들어오자마자 다 보이게 한다. 카드를 가방 위로 끌어올려 겹치지 않고, 가방을 납작하게 해 그림을 한 줄로 담는다 */
@media (max-width:820px){
.zip .z-hero{padding-bottom:36px;row-gap:0}
.zip .z-hero-text{display:contents}
.zip .z-hero .z-bag{order:1;margin:12px 0 0;border-radius:28px;box-shadow:0 0 0 2px var(--line),0 12px 28px rgba(16,42,70,.12)}
.zip .z-hero .z-peek{order:2;margin-top:14px}
.zip .z-hero .z-cta{order:3;margin-top:14px}
.zip .z-hero .z-versus{order:4;margin-top:14px}
.zip .z-cta .z-peek-next{min-height:44px}
.zip .z-cta p{margin-top:0}
}
@media (max-width:560px){
.zip .z-hero .z-bag{aspect-ratio:12/5}
.zip .z-bag>img{top:auto}
.zip .z-in-credits{width:19%;left:4%;bottom:5%;transform:rotate(-8deg)} .zip .z-in-books{width:23%;left:20%;bottom:6%;transform:rotate(-3deg)}
.zip .z-in-career{width:21%;left:40%;bottom:16%;transform:rotate(3deg)} .zip .z-in-coins{width:21%;left:57.5%;bottom:6%;transform:rotate(4deg)}
.zip .z-in-calendar{width:17%;left:74.5%;bottom:5%;transform:rotate(8deg)}
}
/* 키가 작은 휴대폰: 가방을 더 낮춰 단추를 첫 화면에 남긴다 */
@media (max-width:560px) and (max-height:655px){.zip .z-hero .z-bag{aspect-ratio:12/3.4}}
/* 작은 태블릿이나 반쪽 창: 가방을 제목 옆으로 옮긴다. 아래에 두면 너무 커져 숫자와 단추를 밀어낸다 */
@media (min-width:561px) and (max-width:820px){
.zip .z-hero{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);column-gap:24px}
.zip .z-hero h1{align-self:end;font-size:min(6.4vw,52px)} .zip .z-lead{align-self:start}
.zip .z-hero .z-bag{order:0;grid-column:2;grid-row:1/3;align-self:center;margin:0}
.zip .z-hero :is(.z-peek,.z-cta,.z-versus){grid-column:1/-1}
.zip .z-hero .z-peek{margin-top:20px}
/* 휴대폰용 단추는 화면 끝까지 늘어난다. 넓은 화면에서는 나란히 놓고, 글자만큼만 넓힌다 */
.zip .z-cta .z-btn{flex:1 1 0;width:auto}
.zip .z-acts{gap:10px 24px}
.zip .z-acts .z-btn,.zip .z-acts .z-did{flex:0 1 auto;padding:0 34px}
.zip .z-acts .z-src{flex-basis:auto}
.zip .z-fill:has(>img){grid-template-columns:48px minmax(0,1fr) auto}
.zip .z-fill:has(>img) .z-btn{grid-column:auto;width:auto;margin:0}
}
/* 남은 학점 학기 칸(휴대폰·PC 같게): 학기 이름이 위, 과목 칸은 모두 같은 높이로 한 줄을 채운다 */
.zip .z-terms{align-items:start}
.zip .z-terms li{display:grid;grid-template-columns:auto 1fr;align-items:baseline;gap:0 10px}
.zip .z-terms li b{order:-2;margin:0 0 10px}
.zip .z-terms li small{order:-1}
.zip .z-terms .z-pile{grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,152px),1fr));gap:8px}
.zip .z-terms .z-pile span,.zip .z-terms .z-pile span:nth-child(n),.zip .z-credits .z-terms .z-pile span,.zip.z-land .z-credits .z-terms .z-pile span{height:auto;min-height:50px;margin:0;padding:8px 14px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:16px;line-height:1.3;border-radius:12px;white-space:normal;word-break:keep-all}
/* "선택 과목 15학점"이 한 줄에 들어가는 너비(152px)를 지켜야 칸 높이가 같다. 모자라면 한 줄에 놓는 학기 수를 줄인다 */
@media (min-width:821px){.zip .z-terms:not(.z-rows){grid-template-columns:repeat(auto-fit,minmax(max(160px,(100% - (var(--n) - 1)*28px)/var(--n)),1fr));row-gap:26px} .zip .z-terms.z-many{grid-template-columns:repeat(auto-fit,minmax(max(160px,22%),1fr))}}
@media (max-width:820px){.zip .z-pane .z-terms{gap:24px}}
/* 장학금 상·중·하(PC): 칸이 좁아도 낱말 중간에서 줄이 바뀌지 않게, 세 판 머리를 같은 모양으로 */
.zip .z-tier :is(h3,li b,li strong,li em,.z-none){word-break:keep-all;overflow-wrap:break-word}
@media (min-width:821px){
.zip .z-fits{grid-template-columns:repeat(auto-fit,minmax(min(100%,max(330px,34%)),1fr))}
.zip .z-fits .z-tier>header,.zip .z-fits .z-t-high>header{display:grid;grid-template-columns:clamp(76px,31cqw,132px) minmax(0,1fr) auto;align-items:center;gap:clamp(10px,4cqw,16px)}
.zip .z-fits .z-tier>header img,.zip .z-fits .z-t-high>header img{width:100%;margin:-30px 0 -6px -6px}
.zip .z-fits .z-tier h3{font-size:clamp(18px,1.5vw,22px);line-height:1.3}
.zip .z-fits .z-tier h3 span{display:block;font-size:clamp(38px,3vw,50px);line-height:1.05;margin:0}
.zip .z-fits .z-t-high ul{grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr))}
.zip .z-fits .z-t-high li b{font-size:clamp(23px,1.9vw,30px)}
}
@container (max-width:300px){.zip .z-fits .z-tier>header .z-cnt{padding:5px 11px;font-size:16px} .zip .z-fits .z-tier>header .z-cnt b{font-size:26px}}
/* 유리해지는 스펙: 같은 설명은 한 번만, 항목은 한 줄씩 짧게 */
.zip .z-jroad-mini>p{margin:-4px 0 12px;font-size:15px;color:var(--soft)}
.zip .z-jroad-mini li{padding:12px 16px}
.zip .z-jroad-mini li strong{font-size:18px}
@media (max-width:820px){.zip .z-jroad-mini ul{grid-template-columns:minmax(0,1fr);gap:8px}}
/* 자격증이 이어지는 길: 데님 주머니에 주황 실. 이어진 칸 사이는 실로 꿰매져 있고, 아직인 칸은 빈 단추와 점선으로 남는다 */
.zip .z-side{display:grid;gap:22px;align-content:start;min-width:0}
.zip .z-path{position:relative;min-width:0;padding:36px 34px 30px;border-radius:34px;background:var(--navy);color:#fff}
.zip .z-path:before{content:"";position:absolute;inset:11px;border:2px dashed var(--orange);border-radius:25px;opacity:.75;pointer-events:none}
.zip .z-path h3,.zip.z-mypage .z-path h3{margin:0;font-size:25px;line-height:1.3;word-break:keep-all}
.zip .z-path ol{list-style:none;padding:0;margin-top:24px}
.zip .z-path ol>li{position:relative;padding:0 0 24px 38px}
.zip .z-path ol>li:before{content:"";position:absolute;box-sizing:border-box;left:0;top:1px;width:22px;height:22px;border-radius:50%;border:2.5px solid rgba(255,255,255,.6)}
.zip .z-path ol>.z-sewn:before{border:0;background:radial-gradient(circle,var(--navy) 0 3.5px,var(--orange) 4.2px);box-shadow:inset 0 0 0 2px var(--lining-shade)}
.zip .z-path ol>li:not(:last-child):after{content:"";position:absolute;left:9.5px;top:29px;bottom:5px;width:3px;background:repeating-linear-gradient(to bottom,rgba(255,255,255,.5) 0 3px,transparent 3px 9px)}
.zip .z-path ol>.z-thread:not(:last-child):after{background:repeating-linear-gradient(to bottom,var(--orange) 0 10px,transparent 10px 15px);transform-origin:0 0} .zip .z-path .z-resew>.z-thread:after{animation:z-sew .5s ease-out backwards}
.zip .z-path .z-resew>li:nth-child(2):after{animation-delay:.2s} .zip .z-path .z-resew>li:nth-child(3):after{animation-delay:.4s} .zip .z-path .z-resew>li:nth-child(4):after{animation-delay:.6s}
@keyframes z-sew{from{transform:scaleY(0)}}
.zip .z-path ol p{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 12px;font-size:16px;font-weight:650;line-height:1.5}
.zip .z-path ol a{padding:10px 0;margin:-10px 0;font-size:15px;font-weight:650;text-underline-offset:4px;white-space:nowrap}
.zip .z-path ol a:hover{text-decoration-thickness:2px}
.zip .z-path ol strong{display:block;margin-top:2px;font-size:25px;line-height:1.25;word-break:keep-all;overflow-wrap:break-word}
.zip .z-path ol>.z-sewn strong{color:#FFC36E}
.zip .z-path em{display:block;font-size:15px;font-weight:500;line-height:1.5;color:#DCE6EF}
.zip .z-path ol strong+em{margin-top:4px}
.zip .z-path h4{margin:4px 0 0;padding-top:22px;border-top:2px dashed rgba(255,255,255,.3);font-size:18px;font-weight:750;line-height:1.35}
.zip .z-path-how{margin-top:4px;font-size:15px;line-height:1.5;color:#DCE6EF}
.zip .z-path ul{list-style:none;padding:0;margin-top:14px;display:grid;gap:8px}
.zip .z-path ul button{width:100%;min-height:60px;display:grid;grid-template-columns:26px minmax(0,1fr);gap:12px;align-items:center;padding:9px 14px;border:0;border-radius:14px;background:rgba(255,255,255,.1);color:#fff;text-align:left;transition:background-color .15s}
.zip .z-path ul strong{display:block;font-size:17px;font-weight:700;line-height:1.35;word-break:keep-all;overflow-wrap:anywhere}
.zip .z-path ul em b{font-weight:750;color:#FFC36E;white-space:nowrap} .zip .z-path ul button[aria-pressed=true] em b{color:#FFDDA8}
.zip .z-path ul .z-check-box{background:none;border-color:#fff}
.zip .z-path ul button[aria-pressed=true]{background:rgba(255,255,255,.2)} .zip .z-path ul button[aria-pressed=true]>.z-check-box{background:var(--orange);border-color:var(--orange);color:var(--deep)}
.zip .z-path .z-src{margin-top:8px;font-size:15px}
.zip .z-path :focus-visible{outline-color:#fff}
@media (hover:hover){.zip .z-path ul button:hover{background:rgba(255,255,255,.18)}}
@media (max-width:820px){
.zip .z-side{gap:20px} .zip .z-path{padding:28px 24px 24px;border-radius:28px} .zip .z-path:before{inset:8px;border-radius:21px}
.zip .z-path h3,.zip.z-mypage .z-path h3{font-size:23px} .zip .z-path ol strong{font-size:23px}
}
/* 첫 화면 예시: 넓으면 실이 옆으로 간다 */
.zip .z-path-row{margin-top:22px} .zip .z-path-row ol>li:last-child{padding-bottom:0}
@media (min-width:821px){
.zip .z-path-row ol{display:grid;grid-template-columns:repeat(5,minmax(0,1fr))}
.zip .z-path-row ol>li{padding:34px 14px 0 0}
.zip .z-path-row ol>li:not(:last-child):after{left:29px;right:7px;top:10.5px;bottom:auto;width:auto;height:3px;background:repeating-linear-gradient(to right,rgba(255,255,255,.5) 0 3px,transparent 3px 9px)}
.zip .z-path-row ol>.z-thread:not(:last-child):after{background:repeating-linear-gradient(to right,var(--orange) 0 10px,transparent 10px 15px)} .zip .z-path-row .z-resew>.z-thread:after{animation-name:z-sew-row}
.zip .z-path-row ol strong{font-size:21px}
}
@keyframes z-sew-row{from{transform:scaleX(0)}}
/* 할 일에 붙는 준비함 서류 */
.zip .z-tasks .z-prep{display:inline-flex;align-items:center;min-height:36px;font-size:16px;font-weight:650;text-underline-offset:4px;text-decoration-thickness:1px}
/* 졸업요건에서 내 자격증이 쓰이는 곳, 내 정보로 저절로 채워진 영역 */
.zip .z-grad-detail .z-grad-mine{margin-top:6px;font-weight:750;color:var(--deep)}
.zip .z-grad-checklist button:disabled{cursor:default}
/* 띄어쓰기 없이 긴 과목 이름, 접는 휴대폰의 바깥 화면(폭 280)과 아주 큰 글자 */
.zip .z-pool-chips button{max-width:100%;overflow-wrap:anywhere}
@media (max-width:480px){.zip .z-seg{flex-wrap:wrap}}
`;
