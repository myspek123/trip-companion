"""Synthetic tests for the private travel draft; no wiki or passphrase required."""
from prepare_travel_doc import prepare

def run():
    data={"days":[{"label":"Day","title":"Sample","stops":[{"t":"09:00","text":"Walk","p":"p","opt":True}]}],"places":{"p":{"address":"Example address","hours":"09:00","lat":1,"lon":2}},"bookings":[{"lines":["PIN: 4567890", "Confirmation: PRIVATE-CONFIRM-TEST"]}]}
    output=prepare(data,"Old draft\n## Trip notes\nKeep these notes\n","synthetic-secret")
    assert "Keep these notes" in output
    assert "Optional: Walk" in output
    assert "https://maps.google.com/?q=1,2" in output
    assert "https://waze.com/ul?ll=1,2&navigate=yes" in output
    assert "4567890" not in output and "PRIVATE-CONFIRM-TEST" not in output
    print("PASS notes and optional stops preserved; navigation links valid; booking credentials excluded")
    for label,value in [("passphrase","synthetic-secret"),("PIN","4567890")]:
        try:prepare(data,"## Trip notes\n"+value,"synthetic-secret")
        except RuntimeError:print("PASS retained notes containing "+label+" refused before write")
        else:raise AssertionError(label+" accepted")
    print("3 private-draft checks passed")

if __name__=="__main__":run()
