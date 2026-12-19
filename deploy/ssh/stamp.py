"""Write only the SSH events used by the dashboard."""
import os
import re
import sys
import time

connection = re.compile(rb'(Connection from [\da-fA-F.:]+ port \d+) on \S+ port 22(?:\s|$)')


def event_line(raw):
    match = connection.match(raw)
    if match:
        return match[1] + b' on local port 22'
    if raw.startswith((b'Connection closed by ', b'Disconnected from ', b'Invalid user ')):
        return raw.strip()[:512]
    return None


if __name__ == '__main__':
    for raw in sys.stdin.buffer:
        if os.fstat(1).st_size > 12 * 1024 * 1024:
            continue
        event = event_line(raw)
        if event:
            sys.stdout.buffer.write(str(int(time.time())).encode() + b' ' + event + b'\n')
