import sys,time,os,re
for line in sys.stdin.buffer:
    if os.fstat(1).st_size > 12*1024*1024:
        continue
    if line.startswith((b'Connection from ', b'Connection closed by ', b'Disconnected from ', b'Invalid user ', b'Server listening', b'Accepted ', b'Bind to port', b'fatal:', b'error:')):
        sys.stdout.buffer.write(str(int(time.time())).encode()+b' '+line.strip()[:512]+b'\n')
