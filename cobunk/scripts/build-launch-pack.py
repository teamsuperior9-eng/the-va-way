"""Builds CoBunk's Launch Pack library from Brandi Jones's "Everything Done-for-You Launch Pack"
(used with her written permission). Her words are kept exactly as written; this only tidies the
extra blank lines Google Docs adds to a plain-text export, and splits a file with several emails or
scripts into one piece per email or script so each can be used on its own.

Usage:  python -I scripts/build-launch-pack.py <folder with pdf/ and text/>
Writes: src/lib/launch-pack-data.ts and public/launch-pack/<id>.pdf
"""

import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1])

# id, lesson title (as the course names it), kind. Kinds: email, text, script, document, guide.
# Lesson 10's own page is left out: it's a pasted email draft with other people's addresses and
# phone numbers. Its lease and amendment are 10-1 and 10-7. Lesson 45 links to lesson 01's file.
FILES = [
    ("01", "4 Email Templates for Roommate Communication", "email"),
    ("02", "4 Email Templates for Tenant Communication", "email"),
    ("03", "4 Email Templates for Community Partnerships", "email"),
    ("04", "Facebook DM Script", "script"),
    ("05", "1 (Classy) Script for Landlord Objections", "script"),
    ("06", "1 Editable Room Rental Flyer", "document"),
    ("07", "3 Instructions On How To Properly Use These Scripts", "guide"),
    ("08", "Two Minute Tour Script", "script"),
    ("09", "1 Email I Always Send to Fill the House Fast", "email"),
    ("10-1", "1 Plug and Play Co-living Lease Agreement", "document"),
    ("10-7", "Co-living Lease Amendment Form", "document"),
    ("11", "1 Member Agreement", "document"),
    ("12", "1 Script to Cancel a Member Agreement", "email"),
    ("13", "My Grand Opening Emails to Caseworkers", "email"),
    ("14", "1 Veteran Welcome Kit List (under $20)", "guide"),
    ("15", "1 List of My 7 Daily Action Prompts", "guide"),
    ("16", "My Post Grand Opening Emails to Always Stay Full", "email"),
    ("17", "1 Travel Nurse Welcome Kit List", "guide"),
    ("18", "Tips on How to Say “No Pets”", "script"),
    ("19", "1 Script to Ask for Referrals", "script"),
    ("20", "1 “Tour Today?” Text Script", "text"),
    ("21", "1 Email I Always Send before a Grand Opening", "email"),
    ("22", "1 Step by Step Checklist to Fill your First Room in 7 Days", "guide"),
    ("23", "1 Link to the Audio that I Listened to Daily to Attract Money", "guide"),
    ("24", "1 List of 72 Manifesting Mantras that Helped Me Hit 7 Figures", "guide"),
    ("25", "2 Ways to Never Have to Clean the Coliving", "guide"),
    ("26", "2 Ways to Find Hidden Money in your Coliving", "guide"),
    ("27", "4 Signs You're Ready to Quit your 9-5", "guide"),
    ("28", "1 List of 10 Words to Fill a Room Fast", "guide"),
    ("29", "1 Follow Up After a Tour Text Script", "text"),
    ("30", "1 Quick Start Checklist", "guide"),
    ("31", "1 Tenant Application Template", "document"),
    ("32", "1 Script and SOP to Handle the Landlord Who's Never Heard of Coliving", "script"),
    ("33", "1 Marketing Planner to Help You Market your New Business", "document"),
    ("33-1", "Marketing Office Planner", "document"),
    ("34", "1 Rent Ledger Template for 10 Tenants", "document"),
    ("34-1", "Rent Ledger for 10 Tenants", "document"),
    ("35", "1 Checklist for Starting a Successful Business", "guide"),
    ("36", "3 Scripts to Start Talking About Your Business", "script"),
    ("37", "1 Business Goal Tracker Template", "document"),
    ("38", "1 Checklist to Make a Room Feel Like Home", "guide"),
    ("39", "Parking Space Lease Template", "document"),
    ("39-1", "Parking Space Lease", "document"),
    ("40", "1 Room Inventory Form", "document"),
    ("41", "1 Script to Welcome New Caseworkers", "email"),
    ("42", "Access to 21 Other of My Best Trainings and Resources", "guide"),
    ("42-1", "Sample Q & A from Veteran or Govt. Agency, Shelter, etc.", "script"),
    ("42-2", "Medical Foster Home Locations", "guide"),
    ("42-3", "Example House Rules and Intake Forms", "guide"),
    ("42-4", "Sample Q and A Script for Calling Agencies", "script"),
    ("43", "1 List of the 3 Questions You Need to Spot a Good Renter", "guide"),
    ("44", "1 Tour Day Info Sheet (Handout or Textable)", "document"),
    ("46", "1 Outreach Script to Find Perfect Houses for You", "email"),
    ("47", "4 Emails to Get Funding for Your Co-living", "email"),
    ("48", "3 Ways to Get a Waitlist in 24 Hours", "guide"),
    ("49", "3 Scripts to Create Urgency", "script"),
    ("50", "1 Email Template to Attract Travel Nurses", "email"),
    ("51", "2 Emails That I Use to Attract Flight Attendants", "email"),
    ("52", "1 Copy of The “Do This First” Worksheet So You Don't Miss a Step", "document"),
    ("53", "3 Holiday Pre-Launch Emails to Build Hype", "email"),
    ("54", "2 Emails That Always Get Loads of Replies", "email"),
]

HEAD = re.compile(r"^\W{0,4}\s*((e-?mail|script)\s*#?\d+|\d+\.\s+email\b)", re.I)
SUBJECT = re.compile(r"^subject\b[^:]*:\s*", re.I)
WHEN = re.compile(r"^when to send\s*:\s*", re.I)
# Where the sendable part of a message ends: tips and the "if they reply" branches stay in the full text.
BODY_END = re.compile(r"^(\W{0,3}\s*)?(pro tip|if they respond|this works because)", re.I)


def tidy(t: str) -> str:
    t = t.replace("﻿", "").replace("\r\n", "\n").replace("\r", "\n")
    t = "\n".join(l.rstrip() for l in t.split("\n"))
    t = re.sub(r"\n{3,}", "\n\n", t)
    return t.strip()


def pieces(text: str, kind: str):
    lines = text.split("\n")
    nonblank = [i for i, l in enumerate(lines) if l.strip()]
    starts = [i for i in nonblank[1:] if HEAD.match(lines[i].strip())]
    if not starts and kind == "email":
        subj = [i for i in nonblank[1:] if SUBJECT.match(lines[i].strip())]
        if len(subj) > 1:
            starts = [max(j for j in nonblank if j < i) for i in subj]
    if not starts:
        return [whole(text, kind)]
    out = []
    for a, b in zip(starts, starts[1:] + [len(lines)]):
        seg = tidy("\n".join(lines[a:b]))
        out.append(one(seg, kind))
    return out


def one(seg: str, kind: str):
    L = seg.split("\n")
    head = L[0].strip()
    title = HEAD.sub("", head).strip(" :.-–—“”\"") if HEAD.match(head) else ""
    rest = L[1:] if HEAD.match(head) else L
    if not title:
        for l in rest:
            s = l.strip()
            if s and not SUBJECT.match(s) and not WHEN.match(s):
                title = s.strip("“”\"")
                break
    p = cut(rest, kind)
    p["title"] = title[:120]
    p["text"] = seg
    return p


def whole(text: str, kind: str):
    L = text.split("\n")
    p = cut(L[1:], kind)
    p["title"] = ""
    p["text"] = text
    return p


def cut(L, kind):
    subject, when, body, started = None, None, [], False
    for l in L:
        s = l.strip()
        if subject is None and SUBJECT.match(s):
            subject = SUBJECT.sub("", s).strip()
            started = True
            body = []
            continue
        if when is None and WHEN.match(s):
            when = WHEN.sub("", s).strip()
            continue
        if BODY_END.match(s) and (subject is not None or kind == "text"):
            break
        body.append(l)
    b = tidy("\n".join(body))
    p = {"body": b}
    if subject:
        p["subject"] = subject
    if when:
        p["when"] = when
    return p


def main():
    out_pdf = ROOT / "public" / "launch-pack"
    out_pdf.mkdir(parents=True, exist_ok=True)
    data = []
    for n, (fid, title, kind) in enumerate(FILES):
        pdf = SRC / "pdf" / f"{fid}.pdf"
        txt = SRC / "text" / f"{fid}.txt"
        csv = SRC / "text" / f"{fid}.csv"
        rec = {"id": fid, "order": n, "lesson": int(fid.split("-")[0]), "title": title, "kind": kind}
        if pdf.exists() and pdf.read_bytes()[:5] == b"%PDF-":
            shutil.copyfile(pdf, out_pdf / f"{fid}.pdf")
            rec["pdf"] = f"/launch-pack/{fid}.pdf"
        if txt.exists():
            text = tidy(txt.read_text(encoding="utf-8-sig"))
            rec["text"] = text
            if kind in ("email", "text", "script"):
                rec["pieces"] = pieces(text, kind)
        elif csv.exists():
            rec["text"] = tidy(csv.read_text(encoding="utf-8-sig"))
        if "pdf" not in rec and "text" not in rec:
            raise SystemExit(f"{fid}: no file")
        data.append(rec)
    body = json.dumps(data, ensure_ascii=False, indent=1)
    head = (
        "// Generated by scripts/build-launch-pack.py from Brandi Jones's Everything Done-for-You Launch Pack,\n"
        "// used with her written permission. Her words, exactly as written. Don't edit by hand: rerun the script.\n\n"
        'import type { LpFile } from "./launch-pack";\n\n'
    )
    (ROOT / "src" / "lib" / "launch-pack-data.ts").write_text(head + f"export const LP_FILES: LpFile[] = {body};\n", encoding="utf-8")
    n_pieces = sum(len(r.get("pieces", [])) for r in data)
    print(f"{len(data)} files, {n_pieces} messages and scripts, {sum(1 for r in data if 'pdf' in r)} PDFs")


main()
