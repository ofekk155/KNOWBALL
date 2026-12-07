# Round 2 (Dec 2026): NBA team sets. Source: FastModel PlayBank (open); video: contributor's short clip.
import json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib_nba_diagrams import DG
PB = "https://playbank.fastmodelsports.com/library/basketball/fastdraw/"
META = json.load(open(os.path.join(os.path.dirname(__file__), "round2_meta.json")))
NOTE = "הסרטוט שלנו, משורטט לפי הסרטוט המקורי ב-PlayBank (אותם מיקומים ותנועות)."

def P(id, pb, name, cat, desc, tags, season=""):
    team, slug, yt, ylen, frames, by = META[pb]
    dg = DG[pb]
    d = {"kind": "play", "category": cat, "name": team + " – " + name, "level": "בוגרים", "players": "5 על 5",
         "leagues": ["NBA"], "minutes": None, "description": desc,
         "points": [s["caption"] for s in dg["steps"]],
         "tags": tags + [team.lower(), "nba"],
         "source": PB + pb + "/play-" + slug, "sourceName": "FastModel PlayBank – " + by + (" (" + season + ")" if season else ""),
         "diagram": dg, "sourceNote": NOTE, "pbId": pb, "pbFrames": frames}
    if yt: d["youtube"] = yt; d["ytLen"] = ylen
    return {"id": id, "data": d}

R2 = [
 P("nba-bos-elbow-pnr", "464338", "Elbow PnR", "Pick & Roll",
   "בוסטון, פלייאוף 2024: הורנס – בק סקרין לרכז שמתפנה לפינה, ואז פיק אנד רול מהמרפק של ה-4 עם 5 כשהפורוורד קורא את האופציות.",
   ["horns", "elbow", "back screen", "pick and roll", "מרפק"], "2023-24"),
 P("nba-bos-gg-pnr-iso", "464836", "Screen Away to Guard-Guard PnR Iso", "Pick & Roll",
   "בוסטון: סטפ-אפ, חסימה הרחק מהכדור, ופיק אנד רול בין שני גארדים כדי לכפות החלפה – ובידוד לטייטום בקו העונשין עם ריווח מלא.",
   ["step up", "screen away", "guard guard", "iso", "switch", "בידוד"]),
 P("nba-bos-double-high-chicago", "413728", "Double High Chicago", "Pin-Down",
   "בוסטון, גמר 2022: סידור Double High – פין דאון שנכנס למסירה (Chicago), ונגמר בפיק אנד פופ 2-4.",
   ["double high", "chicago", "pin down", "pick and pop"], "2021-22"),
 P("nba-den-iverson-pnr", "389178", "Iverson to PnR", "Pick & Roll",
   "דנבר, מהלך אחרי פסק זמן: חיתוך איברסון של הקלע שמנקה את הצד, ופיק אנד רול 1-5 – הרכז קורא את ההגנה.",
   ["iverson", "pick and roll", "ato", "איברסון"], "2021-22"),
 P("nba-den-stagger-post", "379236", "Stagger to Post Up", "Stagger",
   "דנבר, פלייאוף 2021: סידור Box – מסירת יד מהביג, וסטאגר שמביא את יוקיץ' לפוסט ל-1 על 1.",
   ["box", "stagger", "post up", "dho", "need a 2", "פוסט"], "2020-21"),
 P("nba-den-horns-quick", "389179", "Horns Quick Hitter", "Horns",
   "דנבר: הורנס מהיר – חסימת הטעיה לרכז שחותך, ומסירת יד מהסנטר ל-4 לזריקה מהירה.",
   ["horns", "dho", "quick hitter", "need a 3", "הורנס"], "2021-22"),
 P("nba-okc-curl-pin-slob", "281471", "Curl – Pin Down SLOB (Game Winner)", "SLOB",
   "אוקלהומה סיטי (בילי דונובן) מול פילדלפיה, 6.9 שניות לסיום ופיגור 2: הוצאה מהצד שהביאה שלשת ניצחון של פול ג'ורג'.",
   ["slob", "ato", "need a 3", "game winner", "late game", "הוצאה מהצד"]),
 P("nba-okc-slide-slob", "287121", "Slide Action SLOB", "SLOB",
   "אוקלהומה סיטי (דונובן), סוף משחק: סטאגר למקבל, ואז 'Slide' – חסימה מזויפת שהופכת לפתיחה לרווח, מכריחה את x2 לעזור ומשאירה שלשה פתוחה בפינה.",
   ["slob", "slip", "need a 3", "late game", "הוצאה מהצד"]),
 P("nba-okc-ram-pnr", "480945", "Ram PnR", "Ram",
   "אוקלהומה סיטי בדרך לאליפות 2025: פין דאון לקלע, ואז הקלע עצמו חוסם לרכז – השומר שנגרר נתקע בפיק אנד רול; הרכז משתמש או דוחה ותוקף.",
   ["ram", "pin down", "pick and roll", "reject", "ראם"], "2024-25"),
 P("nba-gsw-pin-twirl", "459722", "Pin Down Twirl", "Pin-Down",
   "גולדן סטייט: פיק אנד פופ הטעיה, פין דאון וטוויירל – ה-4 יוצא לזריקה.",
   ["pin down", "twirl", "pick and pop", "need a 3"], "2023-24"),
 P("nba-gsw-sts-post", "413805", "STS Post", "Off-Ball Screens & Cuts",
   "גולדן סטייט, גמר 2022: חסימה רוחבית לפוסט של ה-4, ואז חסימה לחוסם (דאון סקרין לרכז שחסם).",
   ["sts", "cross screen", "post up", "down screen", "חסימה לחוסם"], "2021-22"),
 P("nba-gsw-veer-stagger", "388834", "Veer – Stagger", "Stagger",
   "גולדן סטייט: דאון סקרין, חסימת וויר (גוסט) לרכז, וסטאגר שמביא את הקלע לשלשה בכנף.",
   ["veer", "ghost", "stagger", "need a 3", "וויר"], "2021-22"),
 P("nba-mia-45-cut-pnr", "460557", "45 Cut PnR", "Pick & Roll",
   "מיאמי: דאון סקרין לסנטר, מסירת יד מזויפת וחיתוך 45, פין דאון לשוטינג גארד – ופיק אנד רול בראש.",
   ["45 cut", "pin down", "pick and roll", "fake dho"], "2023-24"),
 P("nba-mia-rip-post", "460558", "Rip Post", "Off-Ball Screens & Cuts",
   "מיאמי: פעולת Rip שמביאה את הרכז לפוסט, ופלייר לשוטינג גארד כשהרכז קורא.",
   ["rip", "post up", "flare", "back screen", "פוסט"], "2023-24"),
 P("nba-mia-chicago", "441589", "Chicago Action", "Pin-Down",
   "מיאמי, גמר 2023: פין דאון שנכנס ישר לפיק אנד רול (Chicago) – הקלע קורא את האופציות.",
   ["chicago", "pin down", "pick and roll"], "2022-23"),
 P("nba-sas-horns-stagger-pnr", "388835", "Horns – Stagger – PnR", "Horns",
   "סן אנטוניו: הורנס, בק סקרין לרכז, סטאגר לקלע שעולה לראש – ופיק אנד רול 2-5.",
   ["horns", "back screen", "stagger", "pick and roll", "הורנס"], "2021-22"),
 P("nba-sas-stagger-pnr", "391869", "Stagger to PnR", "Stagger",
   "סן אנטוניו: סטאגר לפורוורד שעולה לראש, ופיק אנד רול 3-5.",
   ["stagger", "pick and roll", "סטאגר"], "2021-22"),
 P("nba-sas-iso-slob", "388836", "Iso SLOB", "SLOB",
   "סן אנטוניו: הוצאה מהצד – זיפר, חסימת הטעיה וקרל שמנקה את הצד, ובידוד לקלע בכנף.",
   ["slob", "zipper", "iso", "ato", "הוצאה מהצד"], "2021-22"),
]
