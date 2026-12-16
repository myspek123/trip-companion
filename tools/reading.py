"""Reading links per sight: travel writers, history sites and Portugal blogs instead of Wikipedia and Tripadvisor.

Each link is checked (opens, right page) before it is saved. Run: py -3 -X utf8 tools/reading.py
Writes p["links"] = official site (if any) + checked articles + Google Images.
"""
import json, re, sys, urllib.parse
from pathlib import Path
import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
from trip_source import DATA  # noqa: E402

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"}

# (site name shown on the button, url, words that must appear on the page)
READ = {
    "jeronimos": [("History Hit", "https://www.historyhit.com/locations/jeronimos-monastery/", "Jer"),
                  ("Atlas Obscura", "https://www.atlasobscura.com/places/jeronimos-monastery", "Jer"),
                  ("Culture Trip", "https://theculturetrip.com/europe/portugal/articles/8-things-to-know-before-visiting-the-jeronimos-monastery", "Jer")],
    "pasteis": [("Leite's Culinaria", "https://leitesculinaria.com/10264/blog-history-pasteis-de-nata.html", "Bel"),
                ("Pastéis de Belém history", "https://pasteisdebelem.pt/en/history/", "18"),
                ("Atlas Obscura", "https://www.atlasobscura.com/places/pasteis-de-belem-lisbon-portugal", "Bel")],
    "padrao": [("Culture Trip", "https://theculturetrip.com/europe/portugal/articles/a-history-of-padrao-dos-descobrimentos-in-60-seconds", "Padr"),
               ("Culture Trip: Belém architecture", "https://theculturetrip.com/europe/portugal/articles/an-architectural-tour-of-belem-lisbon", "Bel")],
    "torre-belem": [("Journey Jots", "https://journeyjots.substack.com/p/the-tower-at-the-edge-of-the-known", "Tower"),
                    ("Odyssey Traveller", "https://www.odysseytraveller.com/articles/tower-of-belem-portugal/", "Bel"),
                    ("Culture Trip: Belém architecture", "https://theculturetrip.com/europe/portugal/articles/an-architectural-tour-of-belem-lisbon", "Bel")],
    "lx-factory": [("Lisbon Lux", "https://lisbonlux.com/lisbon/lx-factory.html", "LX"),
                   ("Time Out: Ler Devagar", "https://www.timeout.com/lisbon/shopping/ler-devagar", "Devagar")],
    "chiado": [("Lisboa Secreta: Bertrand", "https://lisboasecreta.co/en/historic-stores-lisbon-bookshop-bertrand-chiado/", "Bertrand"),
               ("The secrets of Chiado", "https://medium.com/onjapartments/the-secrets-of-lisbons-chiado-d49e153d20d0", "Chiado"),
               ("Roadbook: Baixa and Chiado", "https://roadbook.com/lisbon/city-guide/baixa-and-chiado-lisbon-neighbourhood-guide/", "Chiado")],
    "rua-augusta": [("Rough Guides: Baixa", "https://www.roughguides.com/portugal/lisbon-around/baixa/", "Baixa"),
                    ("Roadbook: Baixa and Chiado", "https://roadbook.com/lisbon/city-guide/baixa-and-chiado-lisbon-neighbourhood-guide/", "Baixa")],
    "comercio": [("Rough Guides: Baixa", "https://www.roughguides.com/portugal/lisbon-around/baixa/", "Baixa"),
                 ("Roadbook: Baixa and Chiado", "https://roadbook.com/lisbon/city-guide/baixa-and-chiado-lisbon-neighbourhood-guide/", "Baixa")],
    "tram-stop": [("Free Tours by Foot", "https://freetoursbyfoot.com/tram-28-lisbon/", "28"),
                  ("Lisbon Lisboa Portugal", "https://lisbonlisboaportugal.com/lisbon-transport/lisbon-tram-28.html", "28")],
    "portas-sol": [("Rough Guides: Alfama walks", "https://www.roughguides.com/destinations/europe/portugal/lisbon-around/alfama/alfama-walks-viewpoints/", "Alfama"),
                   ("Jetsetting Fools: Alfama walk", "https://jetsettingfools.com/self-guided-alfama-walking-tour/", "Alfama")],
    "castelo": [("Medievalists.net", "https://www.medievalists.net/2015/10/medieval-lisbon-castelo-de-sao-jorge/", "Jorge"),
                ("Rough Guides", "https://www.roughguides.com/portugal/castelo-de-sao-jorge-travel-guide/", "Jorge"),
                ("Time Out", "https://www.timeout.com/lisbon/attractions/sao-jorge-castle", "Jorge")],
    "alfama-lanes": [("Culture Trip: Alfama walk", "https://theculturetrip.com/europe/portugal/articles/a-walking-tour-of-alfama-lisbon", "Alfama"),
                     ("Jetsetting Fools: Alfama walk", "https://jetsettingfools.com/self-guided-alfama-walking-tour/", "Alfama"),
                     ("Lonely Planet: Alfama", "https://www.lonelyplanet.com/articles/lonely-planet-guide-to-alfama-lisbon", "Alfama")],
    "judiaria": [("Times of Israel: Jewish Lisbon", "https://blogs.timesofisrael.com/discover-the-jewish-heritage-of-lisbon-portugal/", "Jewish"),
                 ("Jewish Guide Europe: Lisbon", "https://jguideeurope.org/en/region/portugal/lisbon/", "Lisbon")],
    "se": [("Rough Guides: Alfama", "https://www.roughguides.com/destinations/europe/portugal/lisbon-around/alfama/", "S")],
    "rossio": [("Urbs Travel: history of Rossio", "https://www.urbstravel.com/post/history-of-the-praca-do-rossio", "Rossio"),
               ("Essential: history of Rossio", "https://www.essential-algarve.com/discover/essential-explores-the-history-of-rossio-one-of-europes-most-famous-squares/", "Rossio")],
    "memorial-1506": [("Times of Israel: Jewish Lisbon", "https://blogs.timesofisrael.com/discover-the-jewish-heritage-of-lisbon-portugal/", "1506"),
                      ("Historical Marker Database", "https://www.hmdb.org/m.asp?m=246160", "1506")],
    "sao-domingos": [("Time Out", "https://www.timeout.com/lisbon/attractions/igreja-de-sao-domingos", "Domingos")],
    "santa-justa": [("Culture Trip", "https://theculturetrip.com/europe/portugal/articles/a-history-of-elevador-de-santa-justa-in-60-seconds", "Justa"),
                    ("Amusing Planet", "https://www.amusingplanet.com/2015/08/the-santa-justa-elevator-in-lisbon.html", "Justa"),
                    ("Atlas Obscura", "https://www.atlasobscura.com/places/santa-justa-lift", "Justa")],
    "carmo": [("Atlas Obscura", "https://www.atlasobscura.com/places/carmo-convent-ruins", "Carmo"),
              ("The Vintage News", "https://www.thevintagenews.com/2017/11/23/ancient-carmo-convent-and-church-bear-poignant-witness-to-lisbons-catastrophic-earthquake-of-1755-that-killed-thousands/", "Carmo")],
    "time-out": [("Devour Tours: Mercado da Ribeira", "https://devourtours.com/blog/mercado-da-ribeira-lisbon", "Ribeira"),
                 ("Culture Trip", "https://theculturetrip.com/europe/portugal/articles/an-insiders-guide-to-mercado-de-ribeiras-time-out-market", "Ribeira")],
    "sao-pedro": [("Lonely Planet", "https://www.lonelyplanet.com/portugal/lisbon/attractions/miradouro-de-sao-pedro-de-alcantara/a/poi-sig/1155394/360366", "Alc")],
    "bairro-alto": [("Mr & Mrs Smith: Bairro Alto", "https://www.mrandmrssmith.com/editorial/travel-guides/neighbourhood-guide-bairro-alto", "Bairro")],
    "pena": [("History Hit", "https://www.historyhit.com/locations/pena-national-palace/", "Pena"),
             ("Parques de Sintra: history", "https://www.parquesdesintra.pt/en/parks-monuments/park-and-national-palace-of-pena/history/", "Pena"),
             ("Atlas Obscura", "https://www.atlasobscura.com/places/pena-national-palace", "Pena")],
    "sintra-town": [("Not Quite Nigella: travesseiros", "https://www.notquitenigella.com/2020/02/02/travesseiro-sintra/", "ravesseir"),
                    ("Parques de Sintra: the National Palace", "https://www.parquesdesintra.pt/en/parks-monuments/national-palace-of-sintra/history/", "Sintra")],
    "regaleira": [("Third Eye Traveller: the Initiation Well", "https://thirdeyetraveller.com/initiation-well-quinta-da-regaleira-sintra/", "Initiation"),
                  ("Walks: Regaleira facts", "https://www.takewalks.com/blog/quinta-da-regaleira-facts", "Regaleira")],
    "cabo-roca": [("Atlas Obscura", "https://www.atlasobscura.com/places/cabo-da-roca-portugal", "Roca"),
                  ("Devour Tours", "https://devourtours.com/blog/day-trip-to-cabo-da-roca", "Roca"),
                  ("The Occasional Traveller", "https://theoccasionaltraveller.com/cabo-da-roca-western-most-point-portugal/", "Roca")],
    "boca-inferno": [("A Portuguese Affair", "https://www.aportugueseaffair.com/boca-do-inferno/", "Inferno")],
    "cidadela": [("GPSmyCity: exploring Cascais", "https://www.gpsmycity.com/blog/exploring-cascais-a-charming-seaside-haven-8877.html", "Cascais"),
                 ("Travel Signposts: Cascais", "https://www.travelsignposts.com/Portugal/destinations/cascais-travel-destination", "Cascais")],
    "praia-rainha": [("GPSmyCity: exploring Cascais", "https://www.gpsmycity.com/blog/exploring-cascais-a-charming-seaside-haven-8877.html", "Cascais")],
    "paula-rego": [("Time Out", "https://www.timeout.com/lisbon/museums/paula-rego-house-of-stories", "Rego")],
    "obidos-walls": [("Odyssey Traveller", "https://odysseytraveller.com/articles/obidos-portugal/", "bidos"),
                     ("GoNOMAD: the joys of Óbidos", "https://www.gonomad.com/?p=152429", "bidos")],
    "vila-natal": [("Lisboa Secreta", "https://lisboasecreta.co/en/obidos-medieval-christmas-village-event/", "bidos"),
                   ("Discover Portugal", "https://www.discover-portugal.com/christmas-obidos", "bidos")],
    "lagoa-obidos": [("Live the World", "https://livetheworld.com/post/foz-do-arelho-gazing-at-the-beautiful-lagoa-de-obidos-3nl5", "Lagoa")],
    "foz-arelho": [("Live the World", "https://livetheworld.com/post/foz-do-arelho-the-sea-the-village-and-the-lagoon-qsyy", "Foz"),
                   ("LiveLUSO", "https://www.liveluso.com/post/travel_guide_foz_do_arelho_portugal", "Foz")],
}


def check(url, must):
    try:
        r = requests.get(url, headers=UA, timeout=60, allow_redirects=True)
    except Exception as e:
        return False, f"error {e.__class__.__name__}"
    if r.status_code != 200:
        return False, f"HTTP {r.status_code}"
    if must.lower() not in r.text.lower():
        return False, f"page does not mention '{must}'"
    return True, r.url


def main():
    d = json.loads(DATA.read_text(encoding="utf-8"))
    cache, report = {}, []
    for pid, items in READ.items():
        p = d["places"].get(pid)
        if not p:
            continue
        good = []
        for site, url, must in items:
            if url not in cache:
                cache[url] = check(url, must)
            ok, why = cache[url]
            (good.append({"site": site, "url": url}) if ok else report.append(f"{pid}: dropped {site} ({why})"))
        q = p["name"].split(":")[0] + " Portugal"
        links = ([{"site": "Official site", "url": p["web"]}] if p.get("web") else []) + good + \
                [{"site": "Photos", "url": "https://www.google.com/search?tbm=isch&q=" + urllib.parse.quote(q)}]
        p["links"] = links
        print(f"{pid}: {len(good)} articles")
    DATA.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
    for r in report:
        print(r)


if __name__ == "__main__":
    main()
