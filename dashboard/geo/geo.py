"""Offline country-level lookup. Derived from DB-IP Lite (CC BY 4.0), https://db-ip.com."""
import ipaddress
import json
import mmap
import struct
from functools import lru_cache
from pathlib import Path

_ROOT = Path(__file__).resolve().parent
_UNKNOWN = ("ZZ", "未知地区", None, None)
_PLACES = {
    k.encode("ascii"): (k, *v)
    for k, v in json.loads((_ROOT / "places.json").read_text(encoding="utf-8")).items()
}
_HEADER = struct.Struct(">4s7sII")
with (_ROOT / "geo.bin").open("rb") as _file:
    _DATA = mmap.mmap(_file.fileno(), 0, access=mmap.ACCESS_READ)
_magic, _release, _n4, _n6 = _HEADER.unpack_from(_DATA)
if _magic != b"GEO1" or not _n4 or not _n6 or len(_DATA) != _HEADER.size + 6 * _n4 + 18 * _n6:
    raise ValueError("Invalid geo.bin")
VERSION = _release.decode("ascii")


@lru_cache(maxsize=16384)
def lookup(ip):
    """Return (code, Chinese name, latitude, longitude), using a region label point."""
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return _UNKNOWN
    if addr.version == 6 and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    if not addr.is_global or addr.is_multicast or addr.is_reserved:
        return _UNKNOWN
    packed = addr.packed
    if len(packed) == 4:
        offset, count, stride = _HEADER.size, _n4, 6
    else:
        offset, count, stride = _HEADER.size + _n4 * 6, _n6, 18
    low, high = 0, count
    while low + 1 < high:
        middle = (low + high) // 2
        pos = offset + middle * stride
        if _DATA[pos:pos + len(packed)] <= packed:
            low = middle
        else:
            high = middle
    end = offset + (low + 1) * stride
    return _PLACES.get(_DATA[end - 2:end], _UNKNOWN)
