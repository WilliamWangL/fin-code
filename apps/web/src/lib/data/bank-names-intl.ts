/**
 * Bank display-name overlays for locales beyond zh/en.
 *
 * Keys mirror zh-names.ts: institution slugs, plus the exact exported
 * nameEn for slug-less US routing rows. Only banks with an established
 * local form are listed; international brands keep their original spelling
 * in Latin-script locales (HSBC, BNP Paribas, Banco Santander…), which is
 * how they are referred to in those languages anyway. Anything missing
 * falls back to nameEn.
 */

const ja: Record<string, string> = {
  // Japanese institutions
  "mufg-bank": "三菱UFJ銀行",
  "sumitomo-mitsui-banking-corporation": "三井住友銀行",
  "mizuho-bank": "みずほ銀行",
  // Chinese institutions
  icbc: "中国工商銀行",
  "bank-of-china": "中国銀行",
  "china-construction-bank": "中国建設銀行",
  "agricultural-bank-of-china": "中国農業銀行",
  "bank-of-communications": "交通銀行",
  "china-merchants-bank": "招商銀行",
  psbc: "中国郵政儲蓄銀行",
  "industrial-and-commercial-bank-of-china": "中国工商銀行",
  "bank-of-china-30": "中国銀行",
  "hsbc-hong-kong": "香港上海銀行",
  // Global brands
  "jpmorgan-chase-bank": "JPモルガン・チェース",
  "bank-of-america": "バンク・オブ・アメリカ",
  citibank: "シティバンク",
  "wells-fargo-bank": "ウェルズ・ファーゴ",
  barclays: "バークレイズ",
  "hsbc-uk": "HSBC",
  "lloyds-bank": "ロイズ銀行",
  "deutsche-bank": "ドイツ銀行",
  commerzbank: "コメルツ銀行",
  "bnp-paribas": "BNPパリバ",
  "societe-generale": "ソシエテ・ジェネラル",
  "ubs-switzerland": "UBS",
  "ing-bank": "ING銀行",
  "abn-amro": "ABNアムロ",
  "banco-santander": "サンタンデール銀行",
  bbva: "BBVA",
  "intesa-sanpaolo": "インテーザ・サンパオロ",
  "dbs-bank": "DBS銀行",
  "united-overseas-bank": "UOB銀行",
  ocbc: "OCBC銀行",
  "state-bank-of-india": "インド国立銀行",
  "hdfc-bank": "HDFC銀行",
  "icici-bank": "ICICI銀行",
  "commonwealth-bank": "コモンウェルス銀行",
  westpac: "ウエストパック銀行",
  "national-australia-bank": "ナショナル・オーストラリア銀行",
  anz: "ANZ銀行",
  "toronto-dominion-bank": "トロント・ドミニオン銀行",
  scotiabank: "スコシア銀行",
  "bank-of-montreal": "モントリオール銀行",
  // GB / IE / AU directories
  halifax: "ハリファックス銀行",
  "hsbc-bank-plc": "HSBC銀行",
  "national-westminster-bank-plc": "ナショナル・ウェストミンスター銀行",
  "the-royal-bank-of-scotland-plc": "ロイヤル・バンク・オブ・スコットランド",
  "bank-of-scotland-plc": "バンク・オブ・スコットランド",
  santander: "サンタンデール銀行",
  "macquarie-bank-limited": "マッコーリー銀行",
  // US routing rows (no slug)
  "BANK OF AMERICA, N.A.": "バンク・オブ・アメリカ",
  "JPMORGAN CHASE BANK, NA": "JPモルガン・チェース銀行",
  "WELLS FARGO BANK": "ウェルズ・ファーゴ銀行",
};

const ko: Record<string, string> = {
  // Chinese institutions
  icbc: "중국공상은행",
  "bank-of-china": "중국은행",
  "china-construction-bank": "중국건설은행",
  "agricultural-bank-of-china": "중국농업은행",
  "bank-of-communications": "교통은행",
  "china-merchants-bank": "초상은행",
  "industrial-and-commercial-bank-of-china": "중국공상은행",
  "bank-of-china-30": "중국은행",
  // Japanese institutions
  "mufg-bank": "미쓰비시UFJ은행",
  "sumitomo-mitsui-banking-corporation": "미쓰이 스미토모 은행",
  "mizuho-bank": "미즈호 은행",
  // Global brands
  "jpmorgan-chase-bank": "JP모건 체이스",
  "bank-of-america": "뱅크 오브 아메리카",
  citibank: "씨티은행",
  "wells-fargo-bank": "웰스파고",
  barclays: "바클레이스",
  "hsbc-uk": "HSBC",
  "lloyds-bank": "로이즈 은행",
  "deutsche-bank": "도이체방크",
  "bnp-paribas": "BNP 파리바",
  "societe-generale": "소시에테 제네랄",
  "ubs-switzerland": "UBS",
  "banco-santander": "산탄데르 은행",
  "dbs-bank": "DBS 은행",
  "united-overseas-bank": "UOB 은행",
  ocbc: "OCBC 은행",
  "state-bank-of-india": "인도 국립은행",
  "hdfc-bank": "HDFC 은행",
  "icici-bank": "ICICI 은행",
  "commonwealth-bank": "커먼웰스 은행",
  westpac: "웨스트팩",
  "national-australia-bank": "내셔널 오스트레일리아 은행",
  anz: "ANZ 은행",
  // GB / AU directories
  halifax: "핼리팩스 은행",
  "hsbc-bank-plc": "HSBC 은행",
  "macquarie-bank-limited": "매쿼리 은행",
  // US routing rows (no slug)
  "BANK OF AMERICA, N.A.": "뱅크 오브 아메리카",
  "JPMORGAN CHASE BANK, NA": "JP모건 체이스 은행",
  "WELLS FARGO BANK": "웰스파고 은행",
};

const ru: Record<string, string> = {
  // Chinese institutions
  icbc: "Торгово-промышленный банк Китая",
  "bank-of-china": "Банк Китая",
  "china-construction-bank": "Китайский строительный банк",
  "agricultural-bank-of-china": "Сельскохозяйственный банк Китая",
  "bank-of-communications": "Банк коммуникаций",
  "industrial-and-commercial-bank-of-china": "Торгово-промышленный банк Китая",
  "bank-of-china-30": "Банк Китая",
  // Japanese institutions
  "mufg-bank": "Мицубиси UFJ банк",
  "sumitomo-mitsui-banking-corporation": "Сумитомо Мицуи",
  "mizuho-bank": "Мидзухо",
  // Global brands
  "jpmorgan-chase-bank": "Джей-Пи Морган Чейс",
  citibank: "Ситибанк",
  "wells-fargo-bank": "Уэллс Фарго",
  barclays: "Барклайс",
  "hsbc-uk": "HSBC",
  "lloyds-bank": "Ллойдс",
  "deutsche-bank": "Дойче банк",
  commerzbank: "Коммерцбанк",
  "bnp-paribas": "БНП Париба",
  "societe-generale": "Сосьете Женераль",
  "ubs-switzerland": "ЮБС",
  "ing-bank": "ИНГ банк",
  "abn-amro": "АБН АМРО",
  "banco-santander": "Сантандер",
  bbva: "ББВА",
  "intesa-sanpaolo": "Интеза Санпаоло",
  "dbs-bank": "ДБС",
  "state-bank-of-india": "Государственный банк Индии",
  "hdfc-bank": "ХДФК банк",
  westpac: "Уэстпак",
  "national-australia-bank": "Национальный банк Австралии",
  anz: "АНЗ",
  "toronto-dominion-bank": "Торонто-Доминион",
  scotiabank: "Скотиабанк",
  "bank-of-montreal": "Банк Монреаля",
  // GB / IE / AU directories
  halifax: "Галифакс",
  "hsbc-bank-plc": "HSBC",
  "national-westminster-bank-plc": "Национальный Вестминстерский банк",
  "the-royal-bank-of-scotland-plc": "Королевский банк Шотландии",
  "bank-of-scotland-plc": "Банк Шотландии",
  santander: "Сантандер",
  "macquarie-bank-limited": "Маккуори",
  // US routing rows (no slug)
  "JPMORGAN CHASE BANK, NA": "Джей-Пи Морган Чейс",
  "WELLS FARGO BANK": "Уэллс Фарго",
};

/** Accent-corrected local forms where the English export strips them. */
const fr: Record<string, string> = {
  "societe-generale": "Société Générale",
};

export const BANK_NAME_OVERLAYS: Record<string, Record<string, string>> = {
  ja,
  ko,
  ru,
  fr,
};