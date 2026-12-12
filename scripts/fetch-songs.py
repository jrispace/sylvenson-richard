#!/usr/bin/env python3
"""Refresh the public Songs catalogue from verified artist profiles.
Apple Music and Deezer are live; Spotify requires the configured repository secrets.
No provider can bypass the global exclusions or publish a second card for a matched recording.
"""
from __future__ import annotations

import argparse
import base64
import datetime
import os
import json
import pathlib
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
SONGS_DIR = ROOT / "songs"
OUT = ROOT / "songs.json"

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36")

# Apple Music artist profiles that carry Sylvenson Richard's music
ARTIST_IDS = [
    "1450464033",   # Richaerly (Christian)
    "1332065881",   # Sylvenson Richard (Richaerly) (Gospel)
    "1737295384",   # Sylvenson Richard
    "1332065888",   # Sylvenson Richard
]
NAME_TERMS = ["Richaerly", "Sylvenson Richard"]
COUNTRY = "US"

BLOCKED_CREDIT = re.compile(r"\b(?:kerencia|querencia)\s+(?:borgelin|bojelin)\b")
BLOCKED_TITLE = "vivate la vida"
BLOCKED_APPLE_IDS = {"1332065887"}


def normalized(value: object) -> str:
    text = unicodedata.normalize("NFKD", str(value or "")).casefold()
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def is_excluded(row: dict) -> bool:
    title = row.get("trackName") or row.get("title")
    return (
        str(row.get("trackId") or row.get("id")) in BLOCKED_APPLE_IDS
        or normalized(title) == BLOCKED_TITLE
        or normalized(title).startswith(BLOCKED_TITLE + " feat ")
        or any(BLOCKED_CREDIT.search(normalized(row.get(k))) for k in (
            "artist", "artistName", "artists", "credits", "album", "collectionName", "title", "trackName"
        ))
    )



def api(params: dict) -> dict:
    url = "https://itunes.apple.com/" + params.pop("_path") + "?" + urllib.parse.urlencode(params)
    r = subprocess.run(["curl", "-s", "-m", "30", "-A", UA, url], capture_output=True, text=True, errors="ignore")
    try:
        return json.loads(r.stdout)
    except Exception:
        return {"resultCount": 0, "results": []}


def shrink(src: pathlib.Path, dest: pathlib.Path, max_px: int) -> None:
    """sips on macOS, Pillow elsewhere, plain copy as the last resort."""
    if shutil.which("sips"):
        subprocess.run(["sips", "-Z", str(max_px), str(src), "--out", str(dest)], capture_output=True)
        if dest.exists():
            return
    try:
        from PIL import Image  # noqa: PLC0415
        with Image.open(src) as im:
            im.thumbnail((max_px, max_px))
            im.convert("RGB").save(dest, "JPEG", quality=86, optimize=True)
        return
    except Exception:
        pass
    shutil.copyfile(src, dest)


def save_art(track: dict) -> str | None:
    art = track.get("artworkUrl100")
    if not art:
        return None
    big = art.replace("100x100bb", "1000x1000bb").replace("100x100", "1000x1000")
    SONGS_DIR.mkdir(exist_ok=True)
    dest = SONGS_DIR / f"{track['trackId']}.jpg"
    tmp = SONGS_DIR / f"{track['trackId']}.raw"
    subprocess.run(["curl", "-s", "-m", "45", "-A", UA, big, "-o", str(tmp)], capture_output=True)
    if not tmp.exists() or tmp.stat().st_size < 3000:
        tmp.unlink(missing_ok=True)
        return None
    shrink(tmp, dest, 600)
    tmp.unlink(missing_ok=True)
    return f"songs/{dest.name}" if dest.exists() else None



# Only artist profiles attributed to the owner are added to the catalogue.
DEEZER_IDS = {255387412, 72792512}
SPOTIFY_IDS = {"68ZIuMDZmP2zcZzdtB07NY"}
APPLE_ALIASES = {"sylvenson richard", "richaerly", "sylvenson richard richaerly"}
PLATFORM_DOMAINS = {
    "apple": {"music.apple.com", "itunes.apple.com"},
    "deezer": {"www.deezer.com", "deezer.com"},
    "spotify": {"open.spotify.com"},
}


class RejectRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def json_request(url, *, data=None, headers=None):
    # Do not resend authorization headers to destinations supplied in redirects.
    req = urllib.request.Request(url, data=data, headers={
        "Accept": "application/json",
        "User-Agent": "JRiSpace Music Catalogue/1.0 (https://ceo.jrispace.com/)",
        **(headers or {}),
    })
    opener = urllib.request.build_opener(RejectRedirect)
    for attempt in range(2):
        try:
            with opener.open(req, timeout=9) as response:
                return json.load(response)
        except urllib.error.HTTPError as err:
            if attempt or err.code not in (429, 502, 503, 504):
                raise
            retry_after = err.headers.get("Retry-After") or ""
            if err.code == 429 and not retry_after.isdigit():
                raise
            delay = int(retry_after) if retry_after.isdigit() else 2
            if delay > 15:
                raise
            time.sleep(max(2, delay))


def paged(start, host, field, *, headers=None):
    url, scanned = start, set()
    while url and url not in scanned:
        p = urllib.parse.urlsplit(url)
        if p.scheme != "https" or p.netloc != host or len(scanned) >= 40:
            raise ValueError("Unexpected catalogue pagination")
        scanned.add(url)
        payload = json_request(url, headers=headers)
        if "error" in payload or not isinstance(payload.get(field), list):
            raise ValueError("Catalogue source returned no list")
        yield from payload[field]
        url = payload.get("next")


def safe_link(provider, url):
    if not isinstance(url, str):
        return None
    p = urllib.parse.urlsplit(url)
    return url if p.scheme == "https" and p.netloc in PLATFORM_DOMAINS[provider] else None


def title_key(title):
    # Normalize typography, but retain version labels such as Live, Remix, and Kompa Version.
    clean = re.sub(r"[\[(]\s*(?:feat(?:uring)?|ft)\.?\s+[^)\]]+[\])]", "", title or "", flags=re.I)
    return normalized(clean)


def finish(provider, sid, title, artist, *, url, album="", released="", duration=None,
           genre=None, art=None, preview=None, isrc=None, credits=None):
    home = safe_link(provider, url)
    if not sid or not title or not artist or not home:
        return None
    return {
        "id": str(sid) if provider == "apple" else f"{provider}-{sid}", "title": title,
        "album": album or "", "artist": artist, "genre": genre, "released": (released or "")[:10],
        "duration_ms": duration, "art": art, "preview": preview, "url": home,
        "links": {provider: home}, "isrc": isrc, "credits": credits or [],
    }


def collect_apple(country):
    by_id = {}
    for aid in ARTIST_IDS:
        rows = api({"_path": "lookup", "id": aid, "entity": "song", "limit": 200, "country": country}).get("results", [])
        for row in rows:
            if row.get("wrapperType") == "track" and row.get("trackId"):
                by_id.setdefault(str(row["trackId"]), row)
    for term in NAME_TERMS:
        for row in api({"_path": "search", "term": term, "entity": "song", "limit": 200, "country": country}).get("results", []):
            names = re.split(r"\s*(?:[&,;]|\bfeat\.?\s+)\s*", row.get("artistName") or "", flags=re.I)
            if row.get("trackId") and (str(row.get("artistId")) in ARTIST_IDS or any(normalized(n) in APPLE_ALIASES for n in names)):
                by_id.setdefault(str(row["trackId"]), row)
    for sid, row in by_id.items():
        art_path = SONGS_DIR / f"{sid}.jpg"
        song = finish("apple", sid, row.get("trackName"), row.get("artistName"),
                      url=row.get("trackViewUrl") or row.get("collectionViewUrl"),
                      released=row.get("releaseDate"), album=row.get("collectionName"),
                      duration=row.get("trackTimeMillis"), genre=row.get("primaryGenreName"),
                      preview=row.get("previewUrl"),
                      art=(f"songs/{art_path.name}" if art_path.is_file() else (None if is_excluded(row) else save_art(row))))
        if song:
            yield song


def deezer_album_tracks(album):
    tracks = album.get("tracks") or {}
    yield from tracks.get("data", [])
    if tracks.get("next"):
        yield from paged(tracks["next"], "api.deezer.com", "data")


def collect_deezer():
    origin = "https://api.deezer.com"
    album_ids = {
        item["id"] for aid in sorted(DEEZER_IDS)
        for item in paged(f"{origin}/artist/{aid}/albums?limit=75", "api.deezer.com", "data")
        if item.get("id")
    }
    emitted = set()
    for album_id in sorted(album_ids):
        album = json_request(f"{origin}/album/{album_id}")
        album_credits = album.get("contributors", [])
        for brief in deezer_album_tracks(album):
            sid = brief.get("id")
            if not sid or sid in emitted:
                continue
            track = json_request(f"{origin}/track/{sid}")
            artists = [track.get("artist") or {}, *track.get("contributors", [])]
            if not any(x.get("id") in DEEZER_IDS for x in artists):
                continue
            emitted.add(sid)
            credits = sorted({x["name"] for x in artists + album_credits if x.get("name")})
            song = finish("deezer", sid, track.get("title"), (track.get("artist") or {}).get("name"),
                          url=track.get("link"), album=album.get("title"),
                          released=album.get("release_date"), duration=(track.get("duration") or 0)*1000 or None,
                          art=album.get("cover_big"), preview=track.get("preview"),
                          isrc=track.get("isrc"), credits=credits)
            if song:
                yield song


def collect_spotify(country, client_id, secret):
    encoded = base64.b64encode(f"{client_id}:{secret}".encode()).decode()
    auth = json_request("https://accounts.spotify.com/api/token",
                        data=b"grant_type=client_credentials",
                        headers={"Authorization": f"Basic {encoded}", "Content-Type": "application/x-www-form-urlencoded"})
    headers = {"Authorization": "Bearer " + auth["access_token"]}
    origin = "https://api.spotify.com/v1"
    albums = {}
    for aid in sorted(SPOTIFY_IDS):
        path = f"{origin}/artists/{aid}/albums?market={country}&limit=10&include_groups=album,single,appears_on"
        for item in paged(path, "api.spotify.com", "items", headers=headers):
            if item.get("id"):
                albums[item["id"]] = item
    emitted = set()
    for aid, album in sorted(albums.items()):
        for track in paged(f"{origin}/albums/{aid}/tracks?market={country}&limit=10",
                           "api.spotify.com", "items", headers=headers):
            sid = track.get("id")
            credits = track.get("artists", [])
            if not sid or sid in emitted or not any(x.get("id") in SPOTIFY_IDS for x in credits):
                continue
            emitted.add(sid)
            detail = json_request(f"{origin}/tracks/{sid}?market={country}", headers=headers)
            names = ", ".join(x["name"] for x in credits if x.get("name"))
            # Keep the official Spotify link; do not download or re-host its art or audio.
            song = finish("spotify", sid, track.get("name"), names, url=track.get("external_urls", {}).get("spotify"),
                          album=album.get("name"), released=album.get("release_date"),
                          duration=track.get("duration_ms"), isrc=detail.get("external_ids", {}).get("isrc"),
                          credits=[x.get("name") for x in credits if x.get("name")])
            if song:
                yield song


def provider_links(row):
    links = row.get("links", {}).copy()
    if not links and safe_link("apple", row.get("url")):
        links["apple"] = row["url"]
    return {k: v for k, v in links.items() if k in PLATFORM_DOMAINS and safe_link(k, v)}


def recording_match(a, b):
    if set(provider_links(a).values()) & set(provider_links(b).values()):
        return True
    ia, ib = a.get("isrc"), b.get("isrc")
    if ia and ib:
        return ia.upper() == ib.upper()
    title = title_key(a.get("title"))
    duration_a, duration_b = a.get("duration_ms"), b.get("duration_ms")
    return bool(title and title == title_key(b.get("title")) and duration_a and duration_b
                and abs(duration_a - duration_b) <= 2500)


def assemble(raw, previous):
    all_rows = [*raw, *previous]
    excluded = [row for row in all_rows if is_excluded(row)]
    clean = []
    for row in all_rows:
        if is_excluded(row) or any(recording_match(row, bad) for bad in excluded):
            continue
        links = provider_links(row)
        if not links:
            continue
        match = next((i for i, other in enumerate(clean) if recording_match(row, other)), None)
        out = dict(row, links=links)
        if match is None:
            clean.append(out)
        else:
            first = clean[match]
            first["links"] = {**links, **first["links"]}
            first["credits"] = sorted(set((first.get("credits") or []) + (out.get("credits") or [])))
            for field in ("isrc", "art", "preview", "released", "genre", "duration_ms"):
                if not first.get(field) and out.get(field):
                    first[field] = out[field]
    return sorted(clean, key=lambda row: (row.get("released") or "", row["id"]), reverse=True)


def main() -> int:
    cli = argparse.ArgumentParser()
    cli.add_argument("--country", default=COUNTRY, type=str.upper)
    cli.add_argument("--dry-run", action="store_true")
    args = cli.parse_args()
    if not re.fullmatch("[A-Z]{2}", args.country):
        cli.error("country must be a two-letter market code")
    previous = json.loads(OUT.read_text()) if OUT.exists() else {}
    raw = []
    status = {}
    providers = {"apple": lambda: collect_apple(args.country), "deezer": collect_deezer}
    client, secret = os.getenv("SPOTIFY_CLIENT_ID"), os.getenv("SPOTIFY_CLIENT_SECRET")
    if client and secret:
        providers["spotify"] = lambda: collect_spotify(args.country, client, secret)
    else:
        print("Spotify not connected: repository credentials are not configured.")
    for name, fetch in providers.items():
        try:
            songs = list(fetch())
            if not songs:
                raise ValueError("no attributed songs returned")
            status[name] = len(songs)
            print(f"{name}: {len(songs)} attributed tracks")
            raw.extend(songs)
        except urllib.error.HTTPError as err:
            print(f"{name}: HTTP {err.code} at {urllib.parse.urlsplit(err.url).hostname}; keeping previous tracks from this source")
        except (OSError, ValueError, KeyError, TypeError) as err:
            print(f"{name}: {type(err).__name__}; keeping previous tracks from this source")
    songs = assemble(raw, previous.get("songs", []))
    if not songs and not previous:
        print("All sources unavailable; leaving catalogue untouched.")
        return 1
    print(f"Public catalogue: {len(songs)} recordings after exclusions and deduplication")
    for name in PLATFORM_DOMAINS:
        print(f"{name} links in public catalogue: {sum(name in row['links'] for row in songs)}")
    if args.dry_run or songs == previous.get("songs"):
        return 0
    output = {
        "artists": ARTIST_IDS, "count": len(songs), "songs": songs,
        "synced_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
    }
    tmp = OUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(output, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(OUT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
