"""Build the dashboard's offline DB-IP Country Lite index. See THIRD_PARTY_NOTICES.md."""
import argparse
import gzip
import hashlib
import json
import re
import socket
import struct
import tempfile
import urllib.request
from pathlib import Path

BASE = Path(__file__).resolve().parent
RELEASE = "2026-12"
SHA256 = "e6737dffa9fa0b5586ae25ccfebfd8fcc3d81bcc85e842735d414495a1c50fa0"
HEADER = struct.Struct(">4s7sII")


def build(src, release, checksum):
    places = json.loads((BASE / "places.json").read_text(encoding="utf-8"))
    known = {key.encode("ascii") for key in places} | {b"ZZ"}
    data = {4: bytearray(), 16: bytearray()}
    last = {4: -1, 16: -1}
    sha = hashlib.sha256()
    with gzip.open(src, "rb") as gz:
        size = 0
        for row in gz:
            size += len(row)
            if size > 128 * 1024 * 1024 or len(row) > 128:
                raise ValueError("Unexpected CSV size")
            sha.update(row)
            a, b, code = row.rstrip().split(b",")
            family = socket.AF_INET6 if b":" in a else socket.AF_INET
            start = socket.inet_pton(family, a.decode("ascii"))
            end = int.from_bytes(socket.inet_pton(family, b.decode("ascii")), "big")
            width = len(start)
            if code not in known or int.from_bytes(start, "big") != last[width] + 1 or end <= last[width]:
                raise ValueError(f"Invalid, missing, or overlapping range: {row!r}")
            # Input fully covers both address spaces, so the next start bounds this entry.
            data[width].extend(start)
            data[width].extend(code)
            last[width] = end
    if sha.hexdigest() != checksum.lower():
        raise ValueError("Uncompressed CSV SHA256 mismatch")
    if any(last[w] != (1 << (8 * w)) - 1 for w in (4, 16)):
        raise ValueError("Incomplete address space")
    n4, n6 = len(data[4]) // 6, len(data[16]) // 18
    with tempfile.NamedTemporaryFile(dir=BASE, delete=False) as out:
        out.write(HEADER.pack(b"GEO1", release.encode("ascii"), n4, n6))
        out.write(data[4])
        out.write(data[16])
    tmp = Path(out.name)
    tmp.chmod(0o644)
    tmp.replace(BASE / "geo.bin")
    print(f"DB-IP Lite {release}: {n4} IPv4 and {n6} IPv6 ranges")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", type=Path, help="Use a downloaded .csv.gz")
    parser.add_argument("--release", default=RELEASE, help="DB-IP month, YYYY-MM")
    parser.add_argument("--sha256", default=SHA256, help="SHA256 of the decompressed CSV")
    options = parser.parse_args()
    if not re.fullmatch(r"20[0-9]{2}-(0[1-9]|1[0-2])", options.release):
        parser.error("Invalid release month")
    if options.file:
        build(options.file, options.release, options.sha256)
    else:
        url = f"https://download.db-ip.com/free/dbip-country-lite-{options.release}.csv.gz"
        with urllib.request.urlopen(url, timeout=45) as stream:
            build(stream, options.release, options.sha256)
