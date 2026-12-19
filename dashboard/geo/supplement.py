"""Supplement missing labels only. DB-IP City Lite 2026-12, CC BY 4.0, https://db-ip.com/."""
import china, json, mmap, ipaddress
from pathlib import Path
base=Path(__file__).parent
names={v[0]:k for k,v in china.PROVINCES.items()}
with (base/'cities.bin').open('rb') as handle:
    table=mmap.mmap(handle.fileno(),0,access=mmap.ACCESS_READ)
labels=json.loads((base/'labels.json').read_text(encoding='utf8'))
def lookup(ip):
    addr=ipaddress.ip_address(ip)
    if addr.version==6 and addr.ipv4_mapped: addr=addr.ipv4_mapped
    val=addr.packed.rjust(16,b'\x00')
    lo,hi=0,len(table)//34
    while lo<hi:
        mid=(lo+hi)//2
        if table[mid*34:mid*34+16]<=val:lo=mid+1
        else:hi=mid
    pos=lo*34
    if not pos or table[pos-18:pos-2]<val:return '',''
    return labels[int.from_bytes(table[pos-2:pos],'big')]
