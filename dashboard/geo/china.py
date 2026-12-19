"""Offline China-only details. Derived from pinned ip2region public source (see LICENSE)."""
import bisect
import gzip
import ipaddress
import json
from functools import lru_cache
from pathlib import Path

_DB = Path(__file__).with_name("china.json.gz")
with gzip.open(_DB,"rt",encoding="utf-8") as _f:
    _DATA = json.load(_f)
VERSION = _DATA["version"]
PROVINCES = _DATA["provinces"]
_RANGES = {int(k): v for k,v in _DATA["ranges"].items()}
_STARTS = {k:[row[0] for row in v] for k,v in _RANGES.items()}


@lru_cache(maxsize=16384)
def lookup(ip):
    """(province, city), or None when the source has no matching range."""
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return None
    if addr.version == 6 and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    if not addr.is_global or addr.is_multicast or addr.is_reserved:
        return None
    ipnum = int(addr)
    i = bisect.bisect_right(_STARTS[addr.version],ipnum)-1
    if i < 0:
        return None
    start,end,province,city = _RANGES[addr.version][i]
    if ipnum > end:
        return None
    return province,city
