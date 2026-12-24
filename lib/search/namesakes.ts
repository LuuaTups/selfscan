import { isFirstName, type HandleVariants } from '../handles';
import type { EmailTarget } from '../target';

// Telling a person apart from everybody else with their name. Used by ./web.ts and ./direct.ts on matches that rest on a name
// alone (no address, no username): those are only theirs when the name is rare, and never when the page is about a death or a
// crime, which would put a stranger's obituary or arrest in front of the person as their own.

/**
 * The most frequent surnames in the US census (top ~1,000) and in the UK. Many are also ordinary words or places ("Best",
 * "Houston", "Young"), which is the other reason a page naming them says little.
 */
const SURNAMES = (
  'smith johnson williams brown jones garcia miller davis rodriguez martinez hernandez lopez gonzalez wilson anderson thomas taylor moore jackson martin lee perez thompson white harris sanchez clark ramirez lewis robinson walker young allen king wright scott torres nguyen hill flores green adams nelson baker hall rivera campbell mitchell carter roberts gomez phillips evans turner diaz parker cruz edwards collins reyes stewart morris morales murphy cook rogers gutierrez ortiz morgan cooper peterson bailey reed kelly howard ramos kim cox ward richardson watson brooks chavez wood james bennett gray grey mendoza ruiz hughes price alvarez castillo sanders patel myers long ross foster jimenez powell jenkins perry russell sullivan bell coleman butler henderson barnes gonzales fisher vasquez simmons romero jordan patterson alexander hamilton graham reynolds griffin wallace moreno west cole hayes bryant herrera gibson ellis tran medina aguilar stevens murray ford castro marshall owens harrison fernandez mcdonald woods washington kennedy wells vargas henry chen freeman webb tucker guzman burns crawford olson simpson porter hunter gordon mendez silva shaw snyder mason dixon munoz hunt hicks holmes palmer wagner black robertson boyd rose stone salazar fox warren mills meyer rice schmidt garza daniels ferguson nichols stephens soto weaver ryan gardner payne grant dunn kelley spencer hawkins arnold pierce vazquez hansen peters santos hart bradley knight elliott cunningham duncan armstrong hudson carroll lane riley andrews alvarado ray delgado berry perkins hoffman johnston matthews pena richards contreras willis carpenter lawrence sandoval guerrero george chapman rios estrada ortega watkins greene nunez wheeler valdez harper burke larson santiago maldonado morrison franklin carlson austin dominguez carr lawson jacobs obrien lynch singh vega bishop montgomery oliver jensen harvey williamson gilbert dean sims espinoza howell li wong reid hanson le mccoy garrett burton fuller wang weber welch rojas lucas marquez fields park yang little banks padilla day walsh bowman schultz luna fowler mejia davidson acosta brewer may holland juarez newman pearson curtis cortez douglas schneider joseph barrett navarro figueroa keller avila wade molina stanley hopkins campos barnett bates chambers caldwell beck lambert miranda byrd craig ayala lowe frazier powers neal leonard gregory carrillo sutton fleming rhodes shelton schwartz norris jennings watts duran walters cohen mcdaniel moran parks steele vaughn becker holt deleon barker terry hale leon benson haynes horton miles lyons pham graves bush thornton wolfe warner cabrera mckinney mann zimmerman dawson lara fletcher page mccarthy love robles cervantes solis erickson reeves chang klein salinas fuentes baldwin daniel simon velasquez hardy higgins aguirre lin cummings chandler sharp barber bowen ochoa dennis robbins liu ramsey francis griffith paul blair oconnor cardenas pacheco cross calderon quinn moss swanson chan rivas khan rodgers serrano fitzgerald rosales stevenson christensen manning gill curry mclaughlin harmon mcgee gross doyle garner newton burgess reese walton blake trujillo adkins brady goodman roman webster goodwin fischer huang potter delacruz montoya todd wu hines mullins castaneda malone cannon tate mack sherman hubbard hodges zhang guerra wolf valencia saunders franco rowe gallagher farmer hammond hampton townsend ingram wise gallegos clarke barton schroeder maxwell waters logan camacho strickland norman person colon parsons frank harrington glover osborne buchanan casey floyd patton ibarra ball tyler suarez bowers orozco salas cobb gibbs andrade bauer conner moody escobar mcguire lloyd mueller muller hartman french kramer mcbride pope lindsey velazquez norton mccormick sparks flynn yates hogan marsh macias villanueva zamora pratt stokes owen ballard lang brock villarreal charles drake barrera cain patrick pineda burnett mercado santana shepherd bautista ali shaffer lamb trevino mckenzie hess olsen cochran morton nash wilkins petersen briggs shah roth nicholson holloway lozano rangel flowers hoover short arias mora valenzuela bryan meyers weiss underwood bass greer summers houston carson morrow clayton whitaker decker yoder collier zuniga carey wilcox melendez poole roberson larsen conley davenport copeland massey lam huff rocha cameron jefferson hood monroe anthony pittman huynh randall singleton kirk combs mathis christian skinner bradford richard galvan wall boone kirby wilkinson bridges bruce atkinson velez meza roy vincent york hodge villa abbott allison tapia gates chase sosa sweeney farrell wyatt dalton horn barron phelps yu dickerson heath foley atkins mathews bonilla acevedo benitez zavala hensley glenn cisneros harrell shields rubio choi huffman boyer garrison arroyo bond kane hancock callahan dillon cline wiggins grimes arellano melton oneill savage ho beltran pitts parrish ponce rich booth koch golden ware brennan mcdowell marks cantu humphrey baxter sawyer clay tanner hutchinson kaur berg wiley gilmore russo villegas hobbs keith wilkerson ahmed beard mcclain montes mata rosario vang walter henson oneal mosley mcclure beasley stephenson snow huerta preston vance barry johns eaton blackwell dyer prince macdonald solomon guevara stafford english hurst woodard cortes shannon kemp nolan mccullough merritt murillo moon salgado strong kline cordova barajas roach rosas winters jacobson lester knox bullock kerr leach meadows orr davila whitehead pruitt kent conway mckee barr david dejesus marin berger mcintyre blankenship gaines palacios cuevas bartlett durham dorsey mccall odonnell stein browning stout lowery sloan mclean hendricks calhoun sexton chung gentry hull duarte ellison nielsen gillespie buck middleton sellers leblanc esparza hardin bradshaw mcintosh howe livingston frost glass morse knapp herman stark bravo noble spears weeks corona frederick buckley mcfarland hebert enriquez hickman quintero randolph schaefer walls trejo house reilly pennington michael conrad giles benjamin crosby fitzpatrick donovan mays mahoney valentine raymond medrano hahn mcmillan small bentley felix peck lucero boyle hanna pace rush hurley harding mcconnell bernal nava ayers everett ventura avery pugh mayer bender shepard mcmahon landry case sampson moses magana blackburn dunlap gould duffy vaughan herring mckay espinosa rivers farley bernard ashley friedman potts truong costa correa blevins nixon clements fry delarosa best benton lugo portillo dougherty crane haley phan villalobos blanchard horne finley quintana lynn esquivel bean dodson mullen xiong hayden cano levy huber richmond moyer lim frye sheppard mccarty avalos booker waller parra woodward jaramillo krueger rasmussen brandt peralta donaldson stuart faulkner maynard galindo coffey estes sanford burch maddox vo oconnell vu andersen spence mcpherson church schmitt stanton leal cherry compton dudley sierra pollard alfaro hester proctor lu hinton novak good madden mccann terrell jarvis dickson reyna cantrell mayo branch hendrix rollins rowland whitney duke odom daugherty travis tang archer davies hughes jackson wood' +
  // the UK and the rest of Europe
  ' walsh byrne ryan oconnor kelly doyle mccarthy gallagher lynch murray quinn moore schulz hoffmann koch richter klein wolf schroder neumann schwarz zimmermann braun kruger hofmann hartmann lange schmitt werner krause meier lehmann kaiser fuchs peters scholz moller weiss jung hahn vogel friedrich keller gunther frank berger winkler roth beck lorenz baumann franke albrecht schuster simon ludwig bohm winter kraus martin schumacher vogt stein jager otto sommer gross seidel heinrich brandt haas schreiber graf dietrich ziegler kuhn pohl engel horn busch bergmann thomas voigt sauer arnold wolff pfeiffer rossi russo ferrari esposito bianchi romano colombo ricci marino greco bruno gallo conti deluca costa giordano mancini rizzo lombardi moretti dubois durand leroy moreau laurent lefebvre michel garcia david bertrand roux vincent fournier morel girard andre mercier dupont lambert bonnet francois martinez dejong jansen devries vandenberg bakker visser smit meijer mulder bos vos peters hendriks dekker brouwer nowak kowalski wisniewski wojcik kowalczyk kaminski lewandowski zielinski szymanski woznia ivanov smirnov kuznetsov popov petrov sokolov lebedev novikov kozlov morozov volkov hansen johansen olsen larsen andersen pedersen nielsen kristensen jensen johansson karlsson nilsson eriksson larsson olsson persson svensson gustafsson virtanen korhonen nieminen makinen tamm saar sepp magi kask kukk rebane ilves'
)
  .split(' ')
    .filter(Boolean);
const COMMON_SURNAMES = new Set(SURNAMES);

/**
 * A full name thousands of people share: a common first name with a common surname ("John Smith", "James Best", "Kelly
 * Houston"). A page naming it is about one of them, so the name alone never ties it to this person.
 */
export function isCommonName(first: string, last: string): boolean {
  return isFirstName(first.toLowerCase()) && COMMON_SURNAMES.has(last.toLowerCase());
}

/** The full name an address spells out, and whether thousands of people share it ("john.smith" → John Smith). */
export function spelledName(t: EmailTarget, v: HandleVariants | null): { first: string; last: string; common: boolean } | null {
  const parts = t.nameParts ?? v?.name;
  if (!parts || parts.length < 2) return null;
  const first = parts[0];
  const last = parts[parts.length - 1];
  return { first, last, common: isCommonName(first, last) };
}

/** A username that is nothing but a common full name ("john.smith", "johnsmith"): the name of thousands of people, not a username of one. */
export function commonNameHandle(t: EmailTarget, v: HandleVariants | null): boolean {
  const n = spelledName(t, v);
  if (!n?.common || !t.handle) return false;
  return /^[a-z]+([._-][a-z]+)*$/.test(t.handle) && t.handle.replace(/[._-]/g, '') === `${n.first}${n.last}`;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The text cut where a name can't run across: "Josh Kelly | Houston Texans" is two pieces, so it never reads as "Kelly
 * Houston". Each piece is letters and digits only, with its commas kept for "Smith, John". Lower-case, accent-free input.
 */
export function phrases(text: string): string[] {
  return text
    .split(/\s[-–—|•·]\s|[|•·–—:;()[\]{}<>!?"“”]/)
    .map((p) => p.replace(/,/g, ' , ').replace(/[^a-z0-9,]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** The name written as one: first and last side by side (a middle name or initial between them is fine), or "Last, First". */
export function nameSideBySide(text: string, firsts: string[], last: string): boolean {
  if (!firsts.length || !last) return false;
  const f = `(?:${firsts.map(escapeRe).join('|')})`;
  const l = escapeRe(last);
  const re = new RegExp(`(?<![a-z0-9])(?:${f} (?:[a-z]+ )?${l}|${l} (?:, )?${f})(?![a-z0-9])`);
  return phrases(text).some((p) => re.test(p));
}

/** A page about somebody's death. Never shown as the person (who is alive and scanning themselves) on a name alone. */
const DEATH_TEXT =
  /\b(obituar(y|ies)|obits?|passed away|funeral|in loving memory|celebration of life|condolences|memorial service|survived by|rest in peace|notable deaths|died peacefully|tribute wall)\b/;
const DEATH_HOST = /(^|\.)(legacy\.com|dignitymemorial\.com|tributearchive\.com|echovita\.com|everloved\.com|currentobituary\.com|obituare\.com|obittree\.com|forevermissed\.com|funeral[a-z-]*\.[a-z.]+|[a-z-]*funeral(home|s)?[a-z-]*\.[a-z.]+|[a-z-]*obits?[a-z-]*\.[a-z.]+)$/;
const DEATH_PATH = /\/(obituar(y|ies)|obits?|tributes?|memorials?)(\/|$|-)/;

/** A crime, an arrest, a court case or an accident: news a stranger with the same name is in. */
const INCIDENT_TEXT =
  /\b(arrest(ed|s)?|police (log|blotter|say|said|report)|charged with|charges (filed|dropped)|sentenced|convicted|indicted|pleaded (guilty|not guilty|no contest)|plea deal|murder(ed|s)?|homicide|manslaughter|shooting|shot dead|stabb(ed|ing)|assault(ed)?|burglary|robbery|kidnapp(ed|ing)|mugshots?|inmates?|jail(ed)?|behind bars|bail|bond hearing|held on \$?[\d.,]+ ?(m|million|k)? ?bond|booked into|arrest warrant|dui|owi|sex offender|felony|misdemeanou?r|fatal (crash|accident|collision)|killed in|died in (a|the) (crash|accident|collision|fire)|car crash|drown(ed|ing))\b/;
const INCIDENT_HOST = /(^|\.)(mugshots\.com|arrests\.org|bustednewspaper\.com|jailbase\.com|vinelink\.com|courtlistener\.com|justia\.com|unicourt\.com|trellis\.law|judyrecords\.com)$/;
const INCIDENT_PATH = /\/(police-?(log|blotter|reports?)|crime|arrests?|mugshots?|court-?(records?|cases?)|inmates?)(\/|$|-)/;

export type Sensitive = 'death' | 'incident';

/**
 * What kind of page this is, when it is one that must never be passed off as the person on a name alone: a death (obituary,
 * funeral home, memorial) or an incident (crime, arrest, police log, court case, accident). Null for any other page.
 * `text` is the title and snippet, lower-case without accents.
 */
export function sensitivePage(text: string, url: string | undefined): Sensitive | null {
  let host = '';
  let path = '';
  try {
    const u = new URL(url ?? '');
    host = u.hostname.toLowerCase().replace(/^www\./, '');
    path = decodeURIComponent(u.pathname).toLowerCase();
  } catch {}
  if (DEATH_HOST.test(host) || DEATH_PATH.test(path) || DEATH_TEXT.test(text)) return 'death';
  if (INCIDENT_HOST.test(host) || INCIDENT_PATH.test(path) || INCIDENT_TEXT.test(text)) return 'incident';
  return null;
}
