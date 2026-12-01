import unittest
from backend.server import Handler


class Runtime(unittest.TestCase):
    def test_http_entry_point(self):
        self.assertTrue(callable(Handler.do_GET))
