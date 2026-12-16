"""Resolve the private editable source; configured locally, never published."""
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "data" / "source-path.txt"
SOURCE = Path(CONFIG.read_text(encoding="utf-8").strip()) if CONFIG.exists() else ROOT / "data"
DATA = SOURCE / "trip.json"
PASSFILE = SOURCE / "PASSPHRASE.txt"
