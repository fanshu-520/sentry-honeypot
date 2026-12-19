"""Offline tests with documentation addresses and generated events only."""
import sys
import time
import unittest
import types
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace

source = Path(__file__).resolve().parents[1] / 'dashboard' / 'server.py'
app = types.ModuleType('app')
app.__file__ = str(source)
read = Path.read_text
def local_read(path, *args, **kwargs):
    if path.name == 'web.token':
        return 'x' * 64
    return read(path, *args, **kwargs)

with patch.object(Path, 'read_text', local_read):
    code = source.read_text(encoding='utf8').split('for n in range(7,0,-1):')[0]
    exec(compile(code, str(source), 'exec'), app.__dict__)

class DashboardTests(unittest.TestCase):
    def setUp(self):
        app.events.clear()
        app.recent.clear()
        app.now = int(time.time())
        for msg in ['Connection from 192.0.2.1 port 58000 on 192.0.2.2 port 22 ',
                    'Invalid user demo from 192.0.2.1 port 58000',
                    'TCP 198.51.100.7 58001 23', 'TCP 203.0.113.8 58002 6379',
                    'TCP 203.0.113.8 58003 3389', 'TCP 127.0.0.1 59004 23',
                    'TCP 192.0.2.9 58000 99']:
            app.consume(f'{app.now} {msg}test\n'.encode() if msg.endswith(' ') else f'{app.now} {msg}\n'.encode())

    def snap(self, dest=0, scope='all'):
        with patch.object(app,'ingest'), patch.object(app.subprocess,'run',return_value=SimpleNamespace(returncode=0)):
            return app.snapshot(86400,'',dest,scope)

    def test_ports(self):
        d=self.snap()
        self.assertEqual((d['total'],d['sources'],d['attempts']),(4,3,1))
        self.assertEqual(set(d['ports']),{22,23,3389,6379})
        self.assertEqual(self.snap(3389)['total'],1)
        self.assertEqual(self.snap(22)['rows'][0][3],'demo')
        self.assertEqual(self.snap(scope='cn')['total'],0)

    def test_province_only_map(self):
        with patch.object(app,'locate',return_value=('CN-GD','广东省',23,113,'广东省','广州市')):
            d=self.snap(scope='cn')
            self.assertEqual(d['rows'][0][6],'广州市')
            self.assertNotIn('city',d['points'][0])
            self.assertEqual(d['points'][0]['count'],4)

if __name__=='__main__':
    unittest.main()
