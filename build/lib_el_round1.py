# Round 1 (Dec 2026): 8 more EuroLeague teams. Source: FastModel PlayBank (open); video: contributor's short clip.
import json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib_el2_diagrams import DG
PB = "https://playbank.fastmodelsports.com/library/basketball/fastdraw/"
META = json.load(open(os.path.join(os.path.dirname(__file__), "round1_meta.json")))
NOTE = "הסרטוט שלנו, משורטט לפי הסרטוט המקורי ב-PlayBank (אותם מיקומים ותנועות)."

def P(id, pb, name, cat, desc, tags):
    team, slug, yt, ylen, frames, by = META[pb]
    dg = DG[pb]
    return {"id": id, "data": {
        "kind": "play", "category": cat, "name": team + " – " + name, "level": "בוגרים", "players": "5 על 5",
        "leagues": ["EuroLeague"], "minutes": None, "description": desc,
        "points": [s["caption"] for s in dg["steps"]],
        "tags": tags + [team.lower(), "euroleague", "יורוליג"],
        "source": PB + pb + "/play-" + slug, "sourceName": "FastModel PlayBank – " + by,
        "youtube": yt, "ytLen": ylen, "diagram": dg, "sourceNote": NOTE, "pbId": pb, "pbFrames": frames}}

R1 = [
 # Partizan
 P("el-par-ucla-stagger-ram", "474198", "UCLA – Stagger – Ram Exit", "Ram",
   "פרטיזן: חיתוך UCLA של הרכז, יציאה מסטאגר לראש, ראם לביג וגוסט – הרכז חודר ומוצא את 5 שנועל (Seal) מתחת לסל.",
   ["ucla", "stagger", "ram", "ghost", "seal", "ראם"]),
 P("el-par-flex-back-dho", "449403", "Flex – Back Screen – DHO", "Zoom & DHO",
   "פרטיזן: חסימת פלקס, דאון סקרין לביג, חסימה בגב – ונגמר במסירת יד עם שתי אופציות: הביג מזייף ותוקף, או פיק אנד רול בראש.",
   ["flex", "back screen", "dho", "פלקס"]),
 P("el-par-horns-delay", "458398", "Horns Delay", "Delay",
   "פרטיזן: הורנס עם מסירה לביג, פינים רחבים וטוויירל, מסירת יד לרכז וחדירה עם דאון סקרין לקלע.",
   ["horns", "delay", "twirl", "dho", "הורנס"]),
 # Crvena Zvezda
 P("el-czv-dho-sts", "473990", "DHO – STS", "Zoom & DHO",
   "הכוכב האדום: מסירת יד מהביג לקלע לפיק אנד רול, ובמקביל חסימה לחוסם (STS) – הקלע קורא בין מסירה לחותך או לזורק.",
   ["dho", "sts", "pick and roll", "חסימה לחוסם"]),
 P("el-czv-flash-double-drag", "471675", "Flash Double Drag", "Drag",
   "הכוכב האדום: פלאש של הקלע לראש ודאבל דראג – הרכז פותח והביג צולל.",
   ["flash", "double drag", "דאבל דראג"]),
 P("el-czv-stagger-spain", "469859", "Stagger – Touch Back – Spain PnR", "Pick & Roll",
   "הכוכב האדום: סטאגר לקלע, מסירה חזרה לרכז, ונגמר בספיין פיק אנד רול בראש.",
   ["stagger", "touch back", "spain", "ספיין"]),
 # Zalgiris
 P("el-zal-side-spain", "449404", "Euro Ball Screen – Side Spain", "Pick & Roll",
   "ז'לגיריס: פיק אנד רול בצד, חיתוך UCLA – ונגמר בספיין פיק אנד רול בצד.",
   ["side pick and roll", "ucla", "spain", "ספיין"]),
 P("el-zal-iverson-pnr", "453394", "Iverson PnR", "Pick & Roll",
   "ז'לגיריס: חיתוך איברסון, פיק אנד פופ הטעיה ואז פיק אנד רול אמיתי לרכז.",
   ["iverson", "pick and pop", "pick and roll", "איברסון"]),
 P("el-zal-zipper-choice", "470900", "Zipper – Choice Exit", "Pin-Down",
   "ז'לגיריס: זיפר לקלע, חסימה בגב ויציאת Choice – זריקה, או מסירה לביג בפוסט אם ההגנה מחליפה.",
   ["zipper", "choice", "back screen", "זיפר"]),
 # Anadolu Efes
 P("el-efs-veer", "454746", "Veer Screen", "Ghost",
   "אנדולו אפס: מסירת יד בין הרכז ל-4, ואז חסימת וויר של הביג לקלע שעולה מהפינה.",
   ["veer", "dho", "וויר"]),
 P("el-efs-stagger-top-pnr", "460696", "Stagger Top PnR", "Stagger",
   "אנדולו אפס: סטאגר לקלע שעולה לראש, ופיק אנד רול מרכזי נגד הדג'.",
   ["stagger", "pick and roll", "hedge", "סטאגר"]),
 P("el-efs-stagger-zoom", "472605", "Stagger to Zoom", "Zoom & DHO",
   "אנדולו אפס: מסירה לביג, סטאגר לזום (מסירת יד), פיק אנד רול בראש וחסימה חוזרת (Re-screen).",
   ["stagger", "zoom", "re-screen", "pick and roll", "זום"]),
 # Baskonia
 P("el-bas-iverson-diag-post", "448760", "Iverson – Diagonal Screen – Post Up", "Off-Ball Screens & Cuts",
   "בסקוניה: חיתוך איברסון, חסימה אלכסונית לביג שעולה לפוסט, ובזמן ה-1 על 1 בפוסט – פין דאון לקלע לריווח ולאופציית זריקה.",
   ["iverson", "diagonal screen", "post up", "pin down", "פוסט"]),
 P("el-bas-stack-iverson-pnr", "449321", "Stack – Iverson – PnR", "Pick & Roll",
   "בסקוניה: חסימה רוחבית, יציאה מסטאק לראש, איברסון לרכז ופיק אנד רול 2-5.",
   ["stack", "cross screen", "iverson", "pick and roll", "סטאק"]),
 P("el-bas-pin-choice", "463536", "Pin Down to Choice Exit", "Pin-Down",
   "בסקוניה: שני פין דאונים ברצף ויציאת Choice לקלע – בוחר מאיזה ביג לצאת, לשלשה פתוחה.",
   ["pin down", "choice", "need a 3", "פין דאון"]),
 # Virtus Bologna
 P("el-vir-choice-stagger", "456285", "Choice – Stagger Exit", "Stagger",
   "וירטוס בולוניה: יציאת Choice, מסירות חזרה (touch back), סטאגר לביג ופין דאון לקלע לזריקה פתוחה.",
   ["choice", "stagger", "touch back", "pin down", "need a 3"]),
 P("el-vir-twirl-diag-post", "461098", "Stagger Twirl – Diagonal Post", "Off-Ball Screens & Cuts",
   "וירטוס בולוניה: סטאגר עם טוויירל, דאון סקרין ל-4, וחסימה אלכסונית של הרכז ל-4 לבידוד בפוסט.",
   ["stagger", "twirl", "diagonal screen", "post up", "פוסט"]),
 P("el-vir-flash-double-drag", "473193", "Flash Double Drag", "Drag",
   "וירטוס בולוניה: חסימה לקלע שעולה לכנף ודאבל דראג – הרכז פותח (Pop) והביג צולל.",
   ["flash", "double drag", "pick and pop", "דאבל דראג"]),
 # Bayern
 P("el-bay-sts-ato", "430874", "STS ATO", "Off-Ball Screens & Cuts",
   "באיירן מינכן (טרינקיירי), מהלך אחרי פסק זמן: דאון סקרין ל-4, היפוך צד – וחסימה לחוסם (בק סקרין ואז דאון סקרין) עם שתי אופציות מסירה ל-5.",
   ["sts", "ato", "back screen", "down screen", "חסימה לחוסם"]),
 P("el-bay-pin-pnr", "449322", "Pin – PnR", "Pick & Roll",
   "באיירן מינכן: חסימה לקלע שעולה לראש, פלייר לרכז ופיק אנד רול 2-5.",
   ["pin down", "flare", "pick and roll", "פלייר"]),
 P("el-bay-turnout-blob", "469335", "Turn Out BLOB", "BLOB",
   "באיירן מינכן, הוצאה מהבסיס: בק סקרין לרכז, דאון סקרין לקלע וסטאגר למוציא – לשלשה מהכנף, עם הביג צולל.",
   ["blob", "back screen", "stagger", "turnout", "הוצאה מהבסיס"]),
 # Paris
 P("el-prs-iverson-pnp", "472521", "Iverson PnPop", "Pick & Roll",
   "פריז: איברסון לקלע, פיק אנד פופ עם השוטינג גארד ופלייר לרכז – 3 בוחר אופציה.",
   ["iverson", "pick and pop", "flare", "איברסון"]),
]
