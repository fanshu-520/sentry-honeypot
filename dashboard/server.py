import threading, re, json, time, secrets, subprocess, ipaddress, hmac, stat
from collections import Counter, deque
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

import sys, gzip, os
from urllib.parse import parse_qs
assets = Path(__file__).resolve().parent
base = assets.parent
sys.path.insert(0, str(assets/'geo'))
import geo
import china, supplement
from functools import lru_cache

@lru_cache(maxsize=16384)
def locate(addr):
    country, label, lat, lon = geo.lookup(addr)
    if country not in ('CN','HK','MO','TW','ZZ'):
        return country,label,lat,lon,None,None
    province,city=china.lookup(addr) or ('','')
    if country in ('HK','MO','TW') and china.PROVINCES.get(province,[''])[0]!=country:
        province,city=supplement.names[country],''
    if not province or not city:
        extra,locality=supplement.lookup(addr)
        if extra and (not province or extra==province or locality or extra in ('北京市','天津市','上海市','重庆市')):
            province,city=extra,locality
    if province in china.PROVINCES:
        suffix,plat,plon=china.PROVINCES[province]
        if suffix in ('BJ','SH','CQ','TJ'): city=province
        if suffix in ('HK','MO'): city={'HK':'香港','MO':'澳门'}[suffix]
        return 'CN-'+suffix,province,plat,plon,province,city or None
    if country == 'CN':
        return country, '中国 · 省份未知', None, None, None, None
    return country, label, lat, lon, None, None

def read_token(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or (os.name == 'posix' and info.st_mode & 0o037):
        raise PermissionError('Expected a private, regular web.token file (0640)')
    key = path.read_text(encoding='ascii').rstrip('\r\n')
    if not re.fullmatch('[0-9a-f]{64}', key):
        raise ValueError('Invalid web.token')
    return key


class Access:
    """Only the SSH launcher uses the long-lived credential."""
    def __init__(self, key):
        self.key = key
        self.tickets = {}
        self.sessions = {}
        self.lock = threading.Lock()

    @staticmethod
    def _issue(pool, now, lifetime):
        for old in list(pool):
            if pool[old] <= now:
                del pool[old]
        if len(pool) >= 64:
            del pool[next(iter(pool))]
        value = secrets.token_hex(32)
        pool[value] = now + lifetime
        return value

    def launch(self, key):
        if not secrets.compare_digest(key, self.key):
            return None
        with self.lock:
            return self._issue(self.tickets, time.monotonic(), 60)

    def redeem(self, ticket):
        with self.lock:
            now = time.monotonic()
            if self.tickets.pop(ticket, 0) <= now:
                return None
            return self._issue(self.sessions, now, 8 * 3600)

    def authorized(self, key):
        with self.lock:
            return (secrets.compare_digest(key, self.key)
                    or self.sessions.get(key, 0) > time.monotonic())


alias_key = secrets.token_bytes(32)


def alias(kind, value):
    if not value:
        return ''
    digest = hmac.digest(alias_key, (kind + '\0' + value).encode(), 'sha256')
    return kind + '-' + digest.hex()[:12]


folder = Path('/var/log/ssh-sentry')
log = folder/'events.log'
incoming = re.compile(r'Connection from ([\da-fA-F.:]+) port (\d+) on \S+ port 22(?: |$)')
invalid = re.compile(r'Invalid user (.*?) from ([\da-fA-F.:]+) port (\d+)$')
end = re.compile(r'(?:Connection closed by|Disconnected from) (?:invalid user |authenticating user |user )?(.*?) ([\da-fA-F.:]+) port (\d+) \[preauth\]$')
events = deque(maxlen=60000)
recent = {}
lastdrop = 0
def consume(line):
    global lastdrop
    try:
        ts,msg = line.decode('utf8','replace').rstrip().split(' ',1)
        ts=int(ts)
    except ValueError: return
    if ts < now-86400 or ts > now+5: return
    if msg.startswith('TCP '):
        try:
            _,ip,src,dest=msg.split()
            src,dest=int(src),int(dest)
            if not 0 < src <= 65535 or dest not in (23,3389,6379) or ipaddress.ip_address(ip).is_loopback:return
        except ValueError:return
        if len(events)==events.maxlen:lastdrop=events[0][0]
        events.append([ts,ip,src,'',dest])
        return
    match=incoming.match(msg)
    if match:
        addr,port=match.groups()
        try:
            if not 0 < int(port) <= 65535 or ipaddress.ip_address(addr).is_loopback: return
        except ValueError: return
        if len(events)==events.maxlen: lastdrop=events[0][0]
        event=[ts,addr,int(port),'',22]
        events.append(event)
        recent[addr,port]=event
        if len(recent)>2048:
            for key in list(recent)[:1024]: del recent[key]
    else:
        match=invalid.match(msg) or end.match(msg)
        if match:
            name,addr,port=match.groups()
            ev=recent.get((addr,port))
            if ev and 0<=ts-ev[0]<=30 and name:
                ev[3]=re.sub(r'[^a-zA-Z0-9.@_+/-]', '?', name[:48])
offset=0
stamp=b''
def ingest():
    global now, offset, stamp
    now=int(time.time())
    while events and events[0][0]<now-86400: events.popleft()
    with log.open('rb') as f:
        if offset:
            f.seek(max(0,offset-64))
            if f.read(min(64,offset))!=stamp:
                offset=0
        f.seek(offset)
        for line in f:
            if not line.endswith(b'\n'): break
            consume(line)
            offset+=len(line)
        f.seek(max(0,offset-64))
        stamp=f.read(min(64,offset))
def snapshot(span, country, destfilter, scope, *, reveal=False):
    ingest()
    step,count={3600:(120,30),21600:(600,36),86400:(1800,48)}[span]
    start=now-span
    hist=[[0,0] for i in range(count)]
    ips=Counter()
    users=Counter()
    places={}
    seen=set()
    attempts=0
    rows=[]
    ports=Counter()
    for ts,addr,port,user,dest in reversed(events):
        if ts<start: break
        code,name,lat,lon,province,city=locate(addr)
        if scope=='cn' and not (code=='CN' or code.startswith('CN-')):continue
        if not country or country==code: ports[dest]+=1
        if destfilter and dest!=destfilter:continue
        if code not in places:
            places[code]=dict(code=code,name=name,lat=lat,lon=lon,count=0,ips=0,attempts=0)
        p=places[code]
        p['count']+=1
        p['attempts']+=int(bool(user))
        if addr not in seen:
            p['ips']+=1
            seen.add(addr)
        if country and code!=country: continue
        if len(rows)<1000:
            note=''
            if code=='CN' or code.startswith('CN-'):
                primary,pcity=china.lookup(addr) or ('','')
                if primary and primary!=province:
                    note='库间有分歧 · ip2region 为 '+primary+'，采用 '+('DB-IP 的完整省市对' if code not in ('CN-HK','CN-MO','CN-TW') else 'DB-IP 地区归属')
                elif not pcity and city and code not in ('CN-BJ','CN-SH','CN-TJ','CN-CQ','CN-HK','CN-MO'):
                    note='DB-IP 补充城市'
            rows.append([ts,addr,port,user,code,province,city,dest,note])
        ips[addr]+=1
        if user:
            users[user]+=1
            attempts+=1
        hist[min(count-1,(ts-start)//step)][int(bool(user))]+=1
    up=subprocess.run(['/usr/bin/systemctl','is-active','--quiet','ssh-sentry.service'],timeout=3).returncode==0
    tcp=subprocess.run(['/usr/bin/systemctl','is-active','--quiet','sentry-tcp.service'],timeout=3).returncode==0
    top_ips, top_names = ips.most_common(10), users.most_common(10)
    if not reveal:
        for row in rows:
            row[1], row[3] = alias('ip', row[1]), alias('user', row[3])
        top_ips = [(alias('ip', key), n) for key,n in top_ips]
        top_names = [(alias('user', key), n) for key,n in top_names]
    return dict(now=now,online=up,tcp=tcp,ports=ports,dest=destfilter,scope=scope,start=start,step=step,hist=hist,rows=rows,total=sum(ips.values()),sources=len(ips),attempts=attempts,accounts=len(users),ips=top_ips,names=top_names,masked=not reveal,partial=lastdrop>=start,
        points=sorted(places.values(),key=lambda p:-p['count']),country=country,version=geo.VERSION+' / '+china.VERSION)
static={'/':('index.html','text/html'),'/ui.js':('ui.js','text/javascript'),'/ui.css':('ui.css','text/css'),
        '/map.js':('map.js','text/javascript'),'/map.css':('map.css','text/css'),'/world.json':('world.json','application/json')}
files={k:(m,(assets/f).read_bytes()) for k,(f,m) in static.items()}
lock=threading.Lock()
class Handler(BaseHTTPRequestHandler):
    server_version = 'Sentry'
    sys_version = ''
    def log_message(self,*args): pass
    def reply(self,code,kind,body):
        self.send_response(code)
        self.send_header('Content-Type',kind+'; charset=utf-8')
        if len(body)>1800 and 'gzip' in self.headers.get('Accept-Encoding',''):
            body=gzip.compress(body,compresslevel=3)
            self.send_header('Content-Encoding','gzip')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('Cross-Origin-Opener-Policy','same-origin')
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('Referrer-Policy','no-referrer')
        self.end_headers()
        self.wfile.write(body)
    def valid_host(self):
        port = str(self.server.server_port)
        return self.headers.get_all('Host', []) in (['127.0.0.1:'+port], ['localhost:'+port])

    def credential(self):
        headers = self.headers.get_all('Authorization', [])
        if len(headers) == 1 and re.fullmatch(r'Bearer [0-9a-f]{64}', headers[0]):
            return headers[0][7:]
        return ''

    def do_POST(self):
        if not self.valid_host():
            return self.reply(403,'text/plain',b'Forbidden')
        access = self.server.access
        if self.path == '/api/launch':
            result = access.launch(self.credential())
        elif self.path == '/api/session':
            result = access.redeem(self.credential())
        else:
            return self.reply(404,'text/plain',b'Not found')
        if not result:
            return self.reply(401,'application/json',b'{}')
        return self.reply(200,'application/json',json.dumps({'value': result}).encode())

    def do_GET(self):
        if not self.valid_host():
            return self.reply(403,'text/plain',b'Forbidden')
        if self.path in files:
            return self.reply(200,*files[self.path])
        path,_,query=self.path.partition('?')
        if path in ('/api/3600','/api/21600','/api/86400','/api/detail'):
            if not self.server.access.authorized(self.credential()):
                return self.reply(401,'application/json',b'{}')
            if path == '/api/detail':
                if len(query)>192:
                    return self.reply(400,'text/plain',b'Bad query')
                addr=parse_qs(query).get('ip',[''])[0]
                try:
                    ipaddress.ip_address(addr)
                except ValueError:
                    return self.reply(400,'text/plain',b'Bad IP')
                with lock:
                    ingest()
                    if not any(row[1] == addr for row in events):
                        return self.reply(404,'application/json',b'{}')
                    code,name,_,_,province,city=locate(addr)
                    result=json.dumps(dict(code=code,name=name,province=province,city=city)).encode()
                return self.reply(200,'application/json',result)
            if len(query)>85:
                return self.reply(400,'text/plain',b'Bad query')
            country=parse_qs(query).get('country',[''])[0]
            if country and not re.fullmatch(r'(?:[A-Z]{2}|CN-[A-Z]{2})', country):
                return self.reply(400,'text/plain',b'Bad region')
            params=parse_qs(query)
            dest=params.get('dest',['0'])[0]
            scope=params.get('scope',['all'])[0]
            reveal=params.get('reveal',['0'])
            if dest not in ('0','22','23','3389','6379') or scope not in ('cn','all') or reveal not in (['0'],['1']):
                return self.reply(400,'text/plain',b'Bad filter')
            with lock:
                result=json.dumps(snapshot(int(path[5:]),country,int(dest),scope,reveal=reveal==['1'])).encode()
            return self.reply(200,'application/json',result)
        return self.reply(404,'text/plain',b'Not found')
class Server(ThreadingHTTPServer):
    def get_request(self):
        sock,addr=super().get_request()
        sock.settimeout(3)
        return sock,addr
    def handle_error(self,request,client_address):
        import sys
        if not isinstance(sys.exception(),(BrokenPipeError,ConnectionResetError)):
            super().handle_error(request,client_address)
now=int(time.time())


def main():
    access = Access(read_token(base/'web.token'))
    for n in range(7,0,-1):
        old=folder/('events.log.'+str(n))
        if old.exists() and old.stat().st_mtime>=now-86400:
            with old.open('rb') as f:
                for line in f: consume(line)
    ingest()
    port=int(os.environ.get('SENTRY_PORT','18660'))
    with Server(('127.0.0.1',port),Handler) as server:
        server.access = access
        server.serve_forever()


if __name__ == '__main__':
    main()
