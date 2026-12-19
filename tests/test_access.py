"""Exercise the dashboard handler in memory. No listeners, SSH or web requests."""
import json
import sys
import unittest
from email.message import Message
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dashboard import server as app


class AccessTests(unittest.TestCase):
    def setUp(self):
        self.key = 'a' * 64
        self.access = app.Access(self.key)

    def request(self, path, key=None, method='GET', host='127.0.0.1:18660'):
        handler = object.__new__(app.Handler)
        handler.server = SimpleNamespace(access=self.access, server_port=18660)
        handler.path = path
        handler.headers = Message()
        handler.headers['Host'] = host
        if key is not None:
            handler.headers['Authorization'] = 'Bearer ' + key
        handler.reply = lambda code, kind, body: (code, body)
        return getattr(handler, 'do_' + method)()

    def test_launch_and_redeem(self):
        self.assertEqual(self.request('/api/launch', 'b'*64, 'POST')[0], 401)
        status, body = self.request('/api/launch', self.key, 'POST')
        self.assertEqual(status, 200)
        ticket = json.loads(body)['value']
        self.assertNotEqual(ticket, self.key)
        self.assertFalse(self.access.authorized(ticket))
        status, body = self.request('/api/session', ticket, 'POST')
        self.assertEqual(status, 200)
        session = json.loads(body)['value']
        self.assertTrue(self.access.authorized(session))
        self.assertEqual(self.request('/api/session', ticket, 'POST')[0], 401)
        self.assertEqual(self.request('/api/launch', session, 'POST')[0], 401)

    def test_expiry_and_limits(self):
        with patch.object(app.time, 'monotonic', return_value=1) as clock:
            ticket = self.access.launch(self.key)
            session = self.access.redeem(self.access.launch(self.key))
            clock.return_value += 60
            self.assertIsNone(self.access.redeem(ticket))
            self.assertTrue(self.access.authorized(session))
            clock.return_value += 8 * 3600
            self.assertFalse(self.access.authorized(session))
            for _ in range(70):
                self.access.launch(self.key)
            self.assertEqual(len(self.access.tickets), 64)

    def test_authenticated_filters(self):
        self.assertEqual(self.request('/api/3600')[0], 401)
        self.assertEqual(self.request('/api/detail')[0], 401)
        self.assertEqual(self.request('/api/3600', self.key, host='example.invalid')[0], 403)
        self.assertEqual(self.request('/api/3600?reveal=2', self.key)[0], 400)
        self.assertEqual(self.request('/api/3600?dest=80', self.key)[0], 400)
        with patch.object(app, 'snapshot', return_value={}) as snap:
            for query, reveal in [('', False), ('?reveal=1', True)]:
                self.assertEqual(self.request('/api/3600' + query, self.key)[0], 200)
                snap.assert_called_with(3600, '', 0, 'all', reveal=reveal)

    def test_token_file(self):
        with TemporaryDirectory() as base:
            path = Path(base) / 'web.token'
            path.write_text(self.key + '\n', encoding='ascii')
            path.chmod(0o640)
            self.assertEqual(app.read_token(path), self.key)
            path.write_text('x' * 64, encoding='ascii')
            with self.assertRaises(ValueError):
                app.read_token(path)
            if app.os.name == 'posix':
                path.chmod(0o644)
                with self.assertRaises(PermissionError):
                    app.read_token(path)
