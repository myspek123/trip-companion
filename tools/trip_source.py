"""Resolve canonical trip files inside WB; never fall back to project-local data."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "data" / "source-path.txt"
WIKI_ROOT = Path(r"C:/Users/2simp/OneDrive/Documents/OBSIDIAN/VAULTS/wiki-llm-vault").resolve()
if not CONFIG.is_file():
    raise RuntimeError("Trip source is not configured. Set data/source-path.txt to the wiki app-data folder.")
configured = CONFIG.read_text(encoding="utf-8").strip()
if not configured:
    raise RuntimeError("Trip source is empty. Set data/source-path.txt to the wiki app-data folder.")
source_path = Path(configured)
if any(re.search(r"no[_ -]?agent", part, re.IGNORECASE) for part in source_path.parts):
    raise RuntimeError("Protected trip source skipped. Use an unprotected wiki folder.")
SOURCE = source_path.resolve()
if not SOURCE.is_relative_to(WIKI_ROOT):
    raise RuntimeError("Trip source must live inside the WB wiki so its daily backup includes every trip.")
DATA = SOURCE / "trip.json"
PASSFILE = SOURCE / "PASSPHRASE.txt"
