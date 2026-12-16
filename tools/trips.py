"""Manage future trips in the approved wiki-backed source folder.

Examples: py -3 tools/trips.py add "Japan" --start 2027-04-01 --end 2027-04-10
          py -3 tools/trips.py archive TRIP_ID
          py -3 tools/trips.py restore TRIP_ID
Then build, verify and publish. No browser data is uploaded by this tool.
"""
import argparse, json, uuid, datetime
from pathlib import Path
PRIMARY_ID = "portugal-2026-12"

def validate(entries):
    if not isinstance(entries, list): raise ValueError("Trip library must be a list")
    ids = {PRIMARY_ID}
    for data in entries:
        ident = data["trip"]["id"]
        if not isinstance(ident,str) or not ident or ident in ids: raise ValueError("Trip IDs must be unique and nonempty")
        ids.add(ident)
        if not data["trip"].get("title", "").strip(): raise ValueError("Every trip needs a name")
        for key in ("days", "bookings", "todo"):
            if not isinstance(data[key], list): raise ValueError(key + " must be a list")
        if not isinstance(data["places"], dict): raise ValueError("places must be an object")
    return entries

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source-dir",type=Path)
    subs=p.add_subparsers(dest="action",required=True)
    subs.add_parser("list")
    for action in ("add","update"):
        a=subs.add_parser(action);a.add_argument("value");a.add_argument("--name");a.add_argument("--start");a.add_argument("--end");a.add_argument("--notes")
    for action in ("archive","restore","delete"):
        a=subs.add_parser(action);a.add_argument("id")
        if action=="delete":a.add_argument("--confirm-id",required=True)
    a=p.parse_args()
    if a.source_dir is None:
        from trip_source import DATA
        a.source_dir=DATA.parent
    target=a.source_dir/"trips.json"
    entries=validate(json.loads(target.read_text(encoding="utf-8"))) if target.exists() else []
    if a.action=="list":
        for d in entries: print(d["trip"]["id"],d["trip"]["title"],"archived" if d["trip"].get("archived") else "active")
        return
    if a.action=="add":
        meta={"id":str(uuid.uuid4()),"title":a.value.strip(),"dates":"","notes":"","archived":False}
        record={"trip":meta,"days":[],"places":{},"bookings":[],"todo":[]};entries.append(record)
    else:
        ident=a.value if a.action=="update" else a.id
        record=next((d for d in entries if d["trip"]["id"]==ident),None)
        if not record: p.error("Trip ID was not found; Portugal's original source is managed in trip.json")
        meta=record["trip"]
    if a.action in ("add","update"):
        if a.name is not None:meta["title"]=a.name.strip()
        for field in ("start","end"):
            value=getattr(a,field)
            if value is not None:meta[field]=datetime.date.fromisoformat(value).isoformat()
        if meta.get("start") and meta.get("end"):
            if meta["start"]>meta["end"]:p.error("End date must be on or after start date")
            meta["dates"]=" to ".join(datetime.date.fromisoformat(meta[k]).strftime("%d.%m.%Y") for k in ("start","end"))
        if a.notes is not None:meta["notes"]=a.notes
    elif a.action=="delete":
        if a.confirm_id!=a.id:p.error("Confirmation must match the exact trip ID")
        entries.remove(record)
    else:meta["archived"]=a.action=="archive"
    validate(entries)
    if target.exists():
        history=target.parent/"trip-library-history";history.mkdir(exist_ok=True)
        (history/("trips-"+datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")+".json")).write_bytes(target.read_bytes())
    temporary=target.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    temporary.replace(target)
    print("Trip library saved:",meta["id"])

if __name__=="__main__": main()
