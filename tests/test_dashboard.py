"""Offline tests with documentation addresses and generated events only."""
import json
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dashboard import server as app
from deploy.ssh.stamp import event_line

class DashboardTests(unittest.TestCase):
    def setUp(self):
        app.events.clear()
        app.recent.clear()
        app.lastdrop = 0
        app.now = int(time.time())
        for msg in ['Connection from 192.0.2.1 port 58000 on 192.0.2.2 port 22 ',
                    'Invalid user demo from 192.0.2.1 port 58000',
                    'TCP 198.51.100.7 58001 23', 'TCP 203.0.113.8 58002 6379',
                    'TCP 203.0.113.8 58003 3389', 'TCP 127.0.0.1 59004 23',
                    'TCP 192.0.2.9 58000 99']:
            app.consume(f'{app.now} {msg}test\n'.encode() if msg.endswith(' ') else f'{app.now} {msg}\n'.encode())

    def snap(self, dest=0, scope='all', reveal=False):
        with patch.object(app,'ingest'), patch.object(app.subprocess,'run',return_value=SimpleNamespace(returncode=0)):
            return app.snapshot(86400,'',dest,scope,reveal=reveal)

    def test_ports(self):
        d=self.snap()
        self.assertEqual((d['total'],d['sources'],d['attempts']),(4,3,1))
        self.assertEqual(set(d['ports']),{22,23,3389,6379})
        self.assertEqual(self.snap(3389)['total'],1)
        self.assertEqual(self.snap(22,reveal=True)['rows'][0][3],'demo')
        self.assertEqual(self.snap(scope='cn')['total'],0)

    def test_private_by_default(self):
        masked = self.snap()
        raw = self.snap(reveal=True)
        self.assertTrue(masked['masked'])
        self.assertFalse(raw['masked'])
        for row in raw['rows']:
            self.assertNotIn(row[1], json.dumps(masked))
        self.assertNotIn('demo', json.dumps(masked))
        self.assertEqual(masked['names'][0][0], self.snap(22)['rows'][0][3])
        self.assertEqual({ip for ip, count in masked['ips']}, {row[1] for row in masked['rows']})
        self.assertEqual(masked['total'], raw['total'])
        self.assertEqual(masked['attempts'], raw['attempts'])
        self.assertEqual(self.snap()['rows'], masked['rows'])

    def test_log_minimization_and_age(self):
        raw = b'Connection from 192.0.2.80 port 45700 on 198.51.100.5 port 22 rdomain ""'
        line = event_line(raw)
        self.assertNotIn(b'198.51.100.5', line)
        self.assertIsNone(event_line(b'Server listening on 198.51.100.5 port 22.'))
        timestamp = str(app.now).encode()
        app.consume(timestamp + b' ' + line)
        self.assertEqual(self.snap(22)['total'], 2)
        for bad in [b'TCP 192.0.2.1 0 23', b'TCP 192.0.2.1 99999 23', b'TCP 127.0.0.1 1234 3389']:
            app.consume(timestamp + b' ' + bad)
        for t in (app.now - 86401, app.now + 60):
            app.consume(str(t).encode() + b' ' + line)
        self.assertEqual(self.snap()['total'], 5)

    def test_province_only_map(self):
        with patch.object(app,'locate',return_value=('CN-GD','广东省',23,113,'广东省','广州市')):
            d=self.snap(scope='cn')
            self.assertEqual(d['rows'][0][6],'广州市')
            self.assertNotIn('city',d['points'][0])
            self.assertEqual(d['points'][0]['count'],4)

if __name__=='__main__':
    unittest.main()
