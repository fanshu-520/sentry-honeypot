"""Read only socket metadata. Never read from, write to, or retain client sockets."""
import os,sys,socket,selectors,time
if int(os.environ.get('LISTEN_PID','0'))!=os.getpid() or os.environ.get('LISTEN_FDS')!='3':
    raise RuntimeError('Expected three systemd sockets')
selector=selectors.DefaultSelector()
expected={23,3389,6379}
for fd in (3,4,5):
    s=socket.socket(fileno=fd)
    if s.family!=socket.AF_INET or s.getsockname()[1] not in expected:
        raise RuntimeError('Unexpected systemd socket')
    expected.remove(s.getsockname()[1])
    s.setblocking(False)
    selector.register(s,selectors.EVENT_READ)
second=0
budget=0
while True:
    for slot,_ in selector.select():
        try:
            conn,(addr,src)=slot.fileobj.accept()
        except (BlockingIOError,ConnectionAbortedError,ConnectionResetError):
            continue
        conn.close()
        now=int(time.time())
        if now!=second:
            budget=40
            second=now
        if budget>0 and os.fstat(1).st_size < 10*1024*1024:
            dest=slot.fileobj.getsockname()[1]
            os.write(1,f'{now} TCP {addr} {src} {dest}\n'.encode('ascii'))
            budget-=1
