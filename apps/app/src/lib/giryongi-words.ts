/**
 * 학생이 적은 글을 낱말로 알아듣는다. AI를 부르지 않는다.
 *
 * 아는 낱말(장학금 이름, 학사일정)과 묻는 말(언제, 얼마)을 지우고, 남는 말이 없을 때만 "알아들었다"고 한다.
 * "국가장학금 언제까지야?"는 남는 말이 없지만 "국가장학금 1차 깜빡했는데 망한거임?"은 남는다. 그런 질문은 AI에게 맡긴다.
 * 틀린 답을 바로 내놓는 것보다 한 번 더 확인하는 편이 낫다.
 */
import { certificatesIn } from "./certificates.ts";
import type { GrAsk, GrId } from "./giryongi.ts";
import type { Scholarship } from "./manager-engine.ts";

export type Heard = {
  /** 바로 답해도 되는 것. 확실하지 않으면 null */
  readonly id: GrId | null;
  readonly ask: GrAsk;
  /** 확실하지 않지만 비슷한 말이 나온 것 */
  readonly near: readonly GrId[];
  /** 묻는 말만 있고 무엇인지가 없다("얼마야?") */
  readonly vague?: boolean;
};

// ── 묻는 말 ──────────────────────────────────────────────────────────────────

/** rule은 조건을 묻는 말이다. 학사일정은 날짜만 알아서 이것에는 답하지 않는다 */
type Asked = GrAsk | "rule";

const ASKS: readonly (readonly [Asked, RegExp])[] = [
  // "몇 점부터 줘?"의 부터는 날짜가 아니다
  ["amount", /몇\s*(?:점|급|등급)\s*(?:이면|부터|이상|까지|이상이면)?/g],
  ["when", /언제\s*(?:부터|까지|쯤|나\s*와\S*|나옴|나오\S*|떠\S*|뜸|뜨\S*)?|며칠|몇\s*일|몇\s*월|날짜|기간|마감\s*일?|마감|까지|부터|시작/g],
  // "돈 줘?", "뭐 줘?"도 금액을 묻는 말이다
  [
    "amount",
    /돈\s*(?:(?:을|도|은|이|좀|많이|얼마나?)\s*)*(?:줘|주|줌|준|나와|나오|나옴|나올|받|됨|되|돼|생기|벌)[가-힣]*|(?:뭐|뭘|무엇을?)\s*(?:줘|주|줌|준)[가-힣]*|얼마(?:나|씩|정도)?|금액|몇\s*만\s*원|몇\s*원|액수|시급/g,
  ],
  ["where", /어디(?:서|에|에서|로)?|링크|주소/g],
  ["how", /어떻게|방법|절차/g],
  ["docs", /(?:필요한\s*|준비할\s*|제출할\s*|낼\s*)?서류|준비물|(?:필요한|준비할)\s*(?:거|것)/g],
  ["rule", /자격(?!증)|조건|대상|기준/g],
  ["can", /받을\s*수\s*(?:있|잇)|해당\s*(?:되|돼)|가능|나와|되나|돼/g],
  ["what", /뭐(?:야|예요|에요|지|임|니|냐|가)?|뭔가요|뭔데|뭔지|무엇|무슨|어떤|설명|소개|알려\s*(?:줘|주세요|줄래)?/g],
];

/** 낱말 하나가 통째로 이것이면 뜻을 바꾸지 않는 말로 본다 */
const SMALL_WORD =
  /^(?:나|난|나는|내|내가|나한테|나의|저|저는|제|제가|저의|저한테|혹시|근데|그럼|그리고|그|이|이번|이번에|지금|올해|다음|이제|좀|더|또|아직|진짜|그냥|오늘|학교|경기대|경기대학교|대학생|학생|재학생|신청|신청하|신청해|신청해야|접수|일정|학기|1학기|예|예를|예를들어|예시로|들어|그러면|이거|그거|이것도|그것도|하고|싶어|싶어요|싶은데|싶은데요|하려고|하려는데|하는데|해야|해야돼|해야해|해요|하나|하나요|있어|있어요|있나|있나요|있음|있지|되나요|되요|되|수|거|건|것|게|줘|주세요|보여줘|찾아줘|궁금해|궁금해요|궁금한데|야|요|인가요|인가|이야|예요|이에요|따면|따고|따도|따|딴|땄는데|땄어|땄음|따야|취득|취득하면|붙으면|합격하면|있으면|있는데|되는|되는지|되는거|된대|됨|되냐|되려나|받|받아|받음|받냐|받는거|받는지|좋아|좋아요|좋을까|좋나|좋은|켜|켜요|켜는|끄|꺼|끄는|받아요|받나요|받을|준대|준다는데|줘요|주나요|주나|주냐|줌|나오나요|나와요|어|어요|을까|을까요|까|까요|내야|내야돼|내야해|내면|필요|필요해|필요해요|필요하나요|필요한가요|필요한지|준비해|준비해야|준비해요|넣어야|넣고|추가|연결|추천|추천해|추천해줘|뽑아|뽑아요|뽑나요|모집|모집해|모집해요|넣어|넣어요|넣나요|봐|봐요|보나요|내|내요|내나요|가|가요|가야|할|한|해|함|하면|하는|되면|끝나|끝나요|열려|열려요)$/;
/** 알아본 낱말 뒤에 붙는 조사와 끝말 */
const TAIL =
  /(?:하고\s*싶(?:어요?|은데요?|다)|하려(?:면|고요?|는데요?)|하는데요?|해야\s*(?:되|돼|하|해)(?:나요?|요|지)?|하나요|하면|하는|했는데|인가요?|이에요|예요|에요|이야|이란|이랑|인데요?|은요|는요|나요|까요|신청|접수|일정|학기|날|일|은|는|이|가|을|를|의|에|도|만|로|으로|요|야|음|임|함|해|하|돼|되|지|냐|니|면|따면|따)+$/;

const letters = (text: string): string => text.replace(/[^가-힣a-z0-9]/g, "");

/** 아는 낱말과 묻는 말을 지우고 남은 글자 수 */
function leftover(text: string): number {
  return text
    .split(/\s+/)
    .map(letters)
    .filter((word) => word && !SMALL_WORD.test(word))
    .map((word) => word.replace(TAIL, ""))
    .reduce((sum, word) => sum + word.length, 0);
}

// ── 아는 낱말 ────────────────────────────────────────────────────────────────

type Topic = {
  readonly words: RegExp;
  /** 물은 것에 따라 답할 것. 없는 물음이면 이 낱말로는 답하지 못한다 */
  readonly answers: Partial<Record<Asked | "bare", GrId>>;
};

const every = (id: GrId): Topic["answers"] => ({ bare: id, when: id, amount: id, where: id, how: id, can: id, rule: id, what: id });
const card = (id: string): Topic["answers"] => ({ ...every(`card:${id}`), when: `date:${id}`, docs: `card:${id}` });
/** 학사일정은 날짜만 안다. 방법이나 조건을 물으면 모른다 */
const day = (id: string): Topic["answers"] => ({ bare: `day:${id}`, when: `day:${id}`, can: `day:${id}` });
/** 어학 시험. 점수 없이 물으면 몇 점부터 얼마인지를 답한다. "토익 언제야?"는 시험 날을 묻는 말이라, 장학금이라고 적었을 때만 신청 기간을 답한다 */
const lang = (names: string, test: string): readonly Topic[] => [
  { words: new RegExp(`(?:${names})\\s*(?:점수|성적)?\\s*장학금`), answers: { ...card("mj1"), bare: `lang:${test}`, amount: `lang:${test}`, can: `lang:${test}`, rule: `lang:${test}`, what: `lang:${test}` } },
  { words: new RegExp(`(?:${names})\\s*(?:점수|성적|급수)?`), answers: { bare: `lang:${test}`, amount: `lang:${test}`, can: `lang:${test}`, rule: `lang:${test}`, what: `lang:${test}` } },
];
/** 돈 이야기일 때만 장학금으로 알아듣는 말. "봉사시간 얼마나 채워야 해?"는 아니다 */
const paid = (words: string, id: GrId): Topic => ({ words: new RegExp(`(?:${words})(?=.*(?:돈|장학금|만\\s*원|(?:뭐|얼마나?)\\s*(?:줘|주|줌|준|받)))`), answers: { amount: id, can: id, what: id, bare: id } });
const page = (id: string): Topic["answers"] => ({ bare: `page:${id}`, where: `page:${id}`, how: `page:${id}`, what: `page:${id}` });

/** 먼저 적은 것이 먼저다. 긴 이름을 앞에 둔다(국가근로 → 국가장학금) */
const TOPICS: readonly Topic[] = [
  // 장학금. 그냥 "근로"는 국가근로다
  { words: /국가\s*근로\s*(?:장학금)?|국근|교내\s*근로|교외\s*근로|(?<![가-힣])(?<!행정\s*)근로(?!\s*(?:장려|소득|계약|기준|복지|자(?![가-힣])))\s*(?:장학금|장학생)?/, answers: card("natwork") },
  { words: /다자녀\s*(?:국가)?\s*(?:장학금)?/, answers: card("nat3") },
  { words: /국가\s*우수\s*장학금|이공계\s*(?:국가)?\s*장학금|인문\s*100년\s*(?:장학금)?/, answers: card("natbest") },
  // 서류를 내는 날은 신청 마감과 다르다. "서류 뭐 내?"는 날짜가 아니라 서류 이름을 묻는 것이다
  { words: /가구원\s*(?:정보\s*제공\s*)?동의|(?:국가\s*장학금|국장)\s*서류[는은]?\s*(?:제출|(?=.*(?:언제|까지|기간|며칠|마감)))/, answers: day("consent") },
  { words: /국가\s*장학금\s*(?:1\s*차|1\s*유형|Ⅰ\s*유형)?|국장\s*(?:1\s*차)?/, answers: card("nat1") },
  { words: /미래\s*잡끼\s*(?:장학금)?\s*(?:유형)?\s*(?:Ⅰ|1)\s*(?:유형)?|어학\s*장학금/, answers: card("mj1") },
  // 돈을 보내는 토스와 헷갈리지 않게 "토스로", "토스뱅크"는 뺀다
  ...lang("토익\\s*스피킹|토스(?=[은는이가도만랑]?(?:$|[^가-힣]))|toeic\\s*speaking", "toeic_speaking_after_2022_06_04"),
  ...lang("오픽|opic", "opic"),
  ...lang("토플|toefl", "toefl_ibt"),
  ...lang("텝스|teps", "new_teps"),
  ...lang("jlpt|일본어\\s*능력\\s*시험", "jlpt"),
  ...lang("jpt", "jpt"),
  ...lang("hsk", "hsk"),
  ...lang("한자\\s*(?:자격증|급수|시험)", "hanja"),
  ...lang("토익|toeic", "toeic"),
  { words: /미래\s*잡끼\s*(?:장학금)?\s*(?:유형)?\s*(?:Ⅱ|2)\s*(?:유형)?/, answers: card("mj2") },
  { words: /미래\s*잡끼\s*(?:장학금)?|잡끼/, answers: { ...every("mirae"), docs: "card:mj1" } },
  { words: /성적\s*우수\s*(?:장학금)?|진성애\s*장학금|성적\s*장학금/, answers: card("cmerit") },
  { words: /성적\s*향상\s*(?:장학금)?/, answers: card("cimprove") },
  { words: /다솜\s*(?:장학금)?/, answers: card("cneed") },
  { words: /행정\s*근로\s*(?:장학금)?/, answers: card("cwork") },
  { words: /사회\s*봉사\s*장학금|봉사\s*장학금/, answers: card("cserve") },
  paid("봉사\\s*(?:활동|시간)?\\s*(?:많이\\s*)?(?:하면|해도)?", "card:cserve"),
  paid("성적\\s*이?\\s*(?:오르|올리|올라)[가-힣]*", "card:cimprove"),
  paid("성적\\s*이?\\s*(?:좋|잘\\s*나오)[가-힣]*|과탑[가-힣]*|과\\s*수석[가-힣]*|(?:학과|과)\\s*1\\s*등[가-힣]*", "card:cmerit"),
  paid("비교과\\s*(?:활동|포인트)?\\s*(?:많이\\s*)?(?:하면|해도)?", "plus"),
  { words: /가족\s*장학금|형제\s*(?:자매)?\s*장학금/, answers: card("csib") },
  { words: /보훈\s*(?:대상자)?\s*(?:자녀)?\s*(?:장학금|교육\s*지원)/, answers: card("vet") },
  { words: /장애\s*(?:인|학생|대학생)?\s*장학금/, answers: card("dis") },
  { words: /한부모\s*(?:가족|가정)?\s*(?:자녀)?\s*장학금/, answers: card("single") },
  { words: /(?:저소득층?|기초생활수급자?|차상위)\s*(?:대학생)?\s*장학금/, answers: card("lowinc") },
  // 신청 기간만 안다. 금액이나 서류를 물으면 모른다
  { words: /근로\s*장려금|장려금/, answers: { bare: "tax", when: "tax", where: "tax", what: "tax" } },
  // 학사일정
  { words: /성적\s*(?:공시|확인|정정|이의\s*신청)\s*(?:기간)?/, answers: day("grade") },
  { words: /성적(?!\s*(?:장학|우수|향상|증명))/, answers: { when: "day:grade" } },
  { words: /소망\s*가방|예비\s*수강\s*신청/, answers: day("wish") },
  { words: /수강\s*정정|정정\s*기간/, answers: day("adjust") },
  { words: /수강\s*신청|수신/, answers: day("register") },
  { words: /휴학\s*(?:신청)?/, answers: day("leave") },
  { words: /복학\s*(?:신청)?/, answers: day("return") },
  { words: /전과\s*(?:신청)?/, answers: day("transfer") },
  { words: /등록금\s*(?:납부)?|등록\s*기간/, answers: { when: "day:enroll" } },
  { words: /학위\s*수여식|졸업식/, answers: day("ceremony") },
  { words: /(?:수원\s*)?(?:기숙사|긱사|경기\s*드림타워)\s*(?:입사)?\s*신청/, answers: day("dorm") },
  { words: /기숙사|긱사/, answers: { when: "day:dorm" } },
  { words: /학사\s*일정|학교\s*일정/, answers: every("academic") },
  { words: /(?:중간|기말)\s*(?:고사|시험)|^시험(?![가-힣])/, answers: { bare: "exam", when: "exam" } },
  // 모아 보기
  { words: /(?:몇\s*학점|학점)\s*(?:이|을|은)?\s*(?:더|나|이나|몇\s*(?:개|점)?|얼마나?)?\s*(?:남|채워|들어야)\S*|남은\s*학점|졸업\s*까지\s*(?:얼마나|몇\s*학점)?\s*(?:남\S*)?/, answers: every("credits") },
  { words: /(?:내가|나한테|나에게|제가|저한테)?\s*(?:받을\s*수\s*있는|받을\s*만한|받을|맞는|해당되는|신청할\s*수\s*있는|신청할\s*만한)\s*(?:교내\s*|교외\s*)?(?:장학금|지원금)|장학금\s*(?:추천|찾아|골라)\S*|장학금\s*뭐\s*(?:있|받)\S*|^(?:나|난|내가|저)?\s*뭐\s*(?:받을\s*수\s*(?:있|잇)|받[을아나])\S*|^(?:나|난|나도|내가|저|저는|저도|제가)\s*(?:돈|장학금|지원금)\s*(?:좀|도)?\s*(?:받을\s*수\s*(?:있|잇)|나와|나오|줘|주|줌|줄)\S*/, answers: every("scholarships") },
  {
    words: /(?:이번\s*주|이번\s*달|오늘|내일|곧|다가오는|임박한?)\s*(?:에|까지)?\s*(?:마감\S*|끝나는\s*\S*|할\s*일|해야\s*할\s*(?:일|거|것)|일정|뭐\s*(?:챙겨|해야|내야|신청해야)\S*(?:\s*(?:돼|되|하|해)\S*)?)\s*(?:장학금|것|거)?|마감\s*(?:임박|되는\s*(?:거|것)|되는\s*장학금)|^(?:나|난|저|지금|이제|요즘)?\s*(?:뭐|뭘)\s*(?:해야|챙겨야|신청해야)\S*(?:\s*(?:돼|되|하|해)\S*)?$/,
    answers: every("deadlines"),
  },
  { words: /자격증\s*(?:장학금|추천|따면\s*(?:돈|장학금))?/, answers: every("certs") },
  { words: /(?:kgu|케이지유)\s*(?:\+|플러스)?\s*(?:포인트)?\s*(?:장학금)?|포인트\s*장학금/, answers: every("plus") },
  { words: /포인트/, answers: { bare: "plus", amount: "plus", can: "plus", rule: "plus", what: "plus" } },
  // 이 사이트
  { words: /시간표/, answers: page("timetable") },
  { words: /신청\s*준비함|준비함/, answers: page("prepare") },
  { words: /서류함/, answers: page("vault") },
  { words: /내\s*정보|소득\s*분위\s*(?:입력|넣)\S*|학과\s*(?:변경|바꾸)\S*/, answers: page("info") },
  { words: /구글\s*캘린더|캘린더|달력|마감\s*알림|알림/, answers: page("calendar") },
  { words: /인턴|채용\s*(?:공고)?|취업\s*공고/, answers: page("jobs") },
  { words: /청년\s*정책|지원금/, answers: page("recommend") },
  { words: /회원\s*탈퇴|탈퇴|로그인|로그아웃|회원\s*가입/, answers: page("login") },
  { words: /문의\s*(?:하기)?|오류\s*신고/, answers: page("contact") },
  { words: /개인\s*정보\s*(?:처리\s*방침)?/, answers: page("privacy") },
];

/** 이름이 정해진 장학금 말고, 공지로 올라온 것(에몬스, 우양재단)은 이름에서 낱말을 뽑는다 */
const COMMON = /^(?:\d.*|\d{4}년도?|장학금?|장학생|장학|신청|선발|모집|신규|제|재단|학기|대학생|청년|지원|반기신청|하반기|상반기|소득|국가\S*|교내|교외|미래\S*|마루·?|나래·?|다솜)$/;

function noticeTopics(catalog: readonly Scholarship[]): Topic[] {
  return catalog
    .filter((one) => one.id.startsWith("sched_") && !one.custom)
    .flatMap((one) => {
      const words = one.name
        .replace(/\([^)]*\)/g, " ")
        .split(/[\s·,]+/)
        .map((word) => word.replace(/(?:재단|장학생|장학금|장학)$/, ""))
        .filter((word) => word.length >= 2 && !COMMON.test(word));
      if (words.length === 0) return [];
      return [{ words: new RegExp(`(?:${words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\s*(?:재단)?\\s*(?:장학금|장학생|장학재단)?`), answers: card(one.id) }];
    });
}

/** 어학 시험을 부르는 말과 점수 모양. 표로 계산할 수 있는 시험만 둔다 */
const SCORES: readonly (readonly [string, RegExp])[] = [
  ["toeic_speaking_after_2022_06_04", /(?:토익\s*스피킹|토스|toeic\s*speaking)\s*(nl|nm|nh|il|im\s*[123]|ih|al|am|ah)/],
  ["opic", /(?:오픽|opic)\s*(nl|nm|nh|il|im\s*[123]|ih|al|am|ah)/],
  ["toeic", /(?:토익|toeic)\s*(?:점수\s*)?(?:이|가)?\s*(\d{3})/],
  ["toefl_ibt", /(?:토플|toefl)\s*(?:ibt)?\s*(\d{2,3})/],
  ["new_teps", /(?:텝스|teps)\s*(\d{3})/],
  ["hsk", /hsk\s*(\d)\s*급/],
];

const HELLO = /^(?:안녕\S*|하이|ㅎㅇ|헬로|hi|hello|반가\S*|기룡(?:아|이)?|기룡이\s*안녕\S*)[\s!~?.^ㅎㅋ]*$/;
const THANKS = /^(?:고마\S*|감사\S*|땡큐|ㄱㅅ|thx|thank\S*)(?:\s*기룡\S*)?[\s!~.^ㅎㅋ]*$/;
const WHO = /^(?:(?:너|넌|너는|기룡이?는?|챗봇|이거|여기)\s*)?(?:진짜\s*|혹시\s*)?(?:누구|사람|ai|로봇|봇|챗봇|학교\s*공식|공식|학교가?\s*(?:에서)?\s*(?:만든|운영하는)\s*(?:거|것)?)\s*(?:이야|야|예요|이에요|에요|인가요?|이니|니|냐|임|맞아|맞나요)?[\s?!~]*$/;

/** "그럼 얼마야?"처럼 무엇인지 빼고 물으면 바로 앞에 이야기한 것을 이어서 묻는 것이다. 답할 수 없는 물음이면 null */
function sameThing(before: GrId, asked: Asked, asks: readonly Asked[]): GrId | null {
  const at = before.indexOf(":");
  const [kind, rest] = [before.slice(0, at), before.slice(at + 1)];
  // "서류는 언제까지?"는 신청 마감과 날이 다르다. 국가장학금만 그 날을 안다
  if (asks.includes("docs") && asks.includes("when")) return /^nat[13]$/.test(rest) ? "day:consent" : null;
  if (kind === "date" || kind === "card") return asked === "when" ? `date:${rest}` : `card:${rest}`;
  // 학사일정은 날짜만 안다
  return kind === "day" && asked === "when" ? before : null;
}

/**
 * 낱말로 알아듣는다.
 * @param catalog 공지로 올라온 장학금의 이름을 찾을 목록
 * @param before 바로 앞에 답한 것
 */
export function readByWords(question: string, catalog: readonly Scholarship[], before: GrId | null = null): Heard {
  const text = question.normalize("NFC").toLowerCase().trim();
  const plain: Heard = { id: null, ask: "what", near: [] };
  if (HELLO.test(text)) return { ...plain, id: "hello" };
  if (THANKS.test(text)) return { ...plain, id: "thanks" };
  if (WHO.test(text)) return { ...plain, id: "who" };

  const scored = SCORES.flatMap(([test, words]) => {
    const hit = words.exec(text);
    return hit ? [{ id: `score:${test}:${(hit[1] ?? "").replace(/\s/g, "").toUpperCase()}` as GrId, word: hit[0] }] : [];
  })[0];
  // 졸업인증에도 토익을 쓴다. 장학금이나 돈을 물었거나, 점수만 적었을 때 답한다
  if (scored && !/졸업|인증/.test(text) && (/장학금|얼마|돈|금액|줘|주나|받/.test(text) || leftover(text.replace(scored.word, " ")) === 0)) return { id: scored.id, ask: "amount", near: [] };

  // 자격증 이름부터 떼어 낸다. "AT자격시험"의 자격, "회계관리"의 관리 같은 글자를 묻는 말로 읽지 않게 한다
  const cert = certificatesIn(text);

  const found: { readonly topic: Topic; readonly word: string }[] = [];
  let rest = cert?.rest ?? text;
  for (const topic of [...noticeTopics(catalog), ...TOPICS]) {
    const word = topic.words.exec(rest)?.[0].trim();
    if (!word) continue;
    found.push({ topic, word });
    rest = rest.replace(word, " ");
  }

  const asks: Asked[] = [];
  for (const [ask, words] of ASKS) {
    const next = rest.replace(words, " ");
    if (next !== rest && !asks.includes(ask)) asks.push(ask);
    rest = next;
  }
  const asked = asks[0] ?? "what";
  const ask: GrAsk = asked === "rule" ? "can" : asked;

  // 자격증으로 받는 것은 미래잡끼 유형Ⅰ이다. 이름만 적었거나 돈, 되는지를 물었으면 금액으로 답한다
  const named: GrId | null = cert && `cert:${[...(cert.missing ? [cert.missing] : []), ...cert.found.slice(0, 5).map(({ label }) => label)].join("|")}`;
  if (named && found.every(({ topic }) => topic.answers.bare === "certs" || topic.answers.bare === "mirae" || topic.answers.bare === "card:mj1")) {
    const id = named;
    const others = leftover(rest.replace(/장학금|포인트|등급|돈|나오\S*|나옴/g, " "));
    const aboutMoney = /장학금|등급|돈|잡끼/.test(text);
    if (others > 0) return { id: null, ask, near: [id] };
    if (asks.every((one) => one === "amount" || one === "can" || one === "what")) return { id, ask, near: [] };
    // "정처기 장학금 언제 신청해?"는 신청을, "정처기 어떻게 따?"는 공부를 묻는 말이다
    return aboutMoney ? { id: asked === "when" ? "date:mj1" : "card:mj1", ask, near: [id] } : { id: null, ask, near: [id] };
  }

  const [first] = found;
  if (!first) {
    const bare = asks.length > 0 && leftover(rest) === 0;
    const id = bare && before ? sameThing(before, asked, asks) : null;
    return { id, ask: id?.startsWith("day:") ? "when" : ask, near: [], vague: bare && id === null };
  }
  const near = [...new Set([...(named ? [named] : []), ...found.flatMap(({ topic }) => topic.answers[asked] ?? topic.answers.bare ?? Object.values(topic.answers)[0] ?? [])])].slice(0, 3);
  // "국가근로 서류 언제까지 내?"에 신청 마감일을 답하면 틀린다
  const mixed = asks.includes("docs") && asks.includes("when");
  const direct = mixed ? null : (first.topic.answers[asks.length > 0 ? asked : "bare"] ?? null);
  // "전과 돼?"는 조건을 묻는 말이다. 날짜로 답할 수 있는 것은 "지금 돼?"뿐이다
  const id = direct?.startsWith("day:") && asked === "can" && !/지금|아직|이번|오늘|벌써/.test(text) ? null : direct;
  // 두 가지를 함께 물었거나(국장이랑 근로 같이 돼?) 못 알아본 말이 남았으면 확실하지 않다
  return { id: found.length === 1 && asks.length <= 2 && leftover(rest) === 0 ? id : null, ask, near };
}

// ── AI로 보내지 않는 말 ─────────────────────────────────────────────────────

/** 가정 형편이나 자격을 알 수 있는 말과 건강 이야기. 민감한 정보라 AI로 보내지 않고 여기서 멈춘다 */
const FAMILY = /기초\s*(?:생활)?\s*수급|수급자|차상위|장애|보훈|국가\s*유공|한\s*부모/;
const HEALTH = /우울|공황|정신과|진단서|입원|수술|질병|질환|아파|아픈|아프|다쳤|다쳐|병원|생리|임신|유산|투병/;

export function keptHere(question: string): "family" | "health" | null {
  return FAMILY.test(question) ? "family" : HEALTH.test(question) ? "health" : null;
}
